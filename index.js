// Decision Registry node: a dedicated local EVM (separate from the DKG chain) that runs
//   1. a Groth16 verifier contract (proof verification on-chain), and
//   2. an immutable DecisionRegistry contract (append-only decision log + replay guard),
// behind a thin HTTP API so the pharmacy can verify+record decisions on-chain.
//
//   POST /verify-and-record { proof, publicSignals } → on-chain verifyProof; if valid,
//                                                       records (stmtHash, outcome). 409 = replay.
//   POST /record            { stmtHash, outcome }     → records a decision directly
//   GET  /decision/:hash                               → { recorded: bool }
//   GET  /address                                      → { registry, verifier, chainId }
//   GET  /health
//
// Public-signal layout (nPublic = 20): index 0 = outcome, index 1 = stmtHash.
// stmtHash is a BN254 field element (decimal string); it maps to a bytes32 leaf on-chain.

const fs = require('fs');
const path = require('path');
const solc = require('solc');
const ganache = require('ganache');
const { ethers } = require('ethers');
const express = require('express');
const snarkjs = require('snarkjs');

const RPC_PORT = Number(process.env.RPC_PORT || 8546);
const HTTP_PORT = Number(process.env.HTTP_PORT || 3010);
const CHAIN_ID = Number(process.env.CHAIN_ID || 31338); // distinct from the DKG chain
// Deterministic dev mnemonic (local-only chain) — gives a stable deployer + addresses.
const MNEMONIC = process.env.MNEMONIC || 'test test test test test test test test test test test junk';

const IDX_OUTCOME = 0;
const IDX_STMT_HASH = 1;

// Compiles DecisionRegistry.sol + Verifier.sol together and returns each artifact.
function compileContracts() {
  const read = (f) => fs.readFileSync(path.join(__dirname, 'contracts', f), 'utf8');
  const input = {
    language: 'Solidity',
    sources: {
      'DecisionRegistry.sol': { content: read('DecisionRegistry.sol') },
      'Verifier.sol': { content: read('Verifier.sol') },
      'MinimalGovernance.sol': { content: read('MinimalGovernance.sol') },
    },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } },
    },
  };
  const out = JSON.parse(solc.compile(JSON.stringify(input)));
  const errors = (out.errors || []).filter((e) => e.severity === 'error');
  if (errors.length) {
    errors.forEach((e) => console.error(e.formattedMessage));
    throw new Error('Solidity compilation failed');
  }
  const pick = (file, name) => ({
    abi: out.contracts[file][name].abi,
    bytecode: '0x' + out.contracts[file][name].evm.bytecode.object,
  });
  return {
    registry: pick('DecisionRegistry.sol', 'DecisionRegistry'),
    verifier: pick('Verifier.sol', 'Groth16Verifier'),
    governance: pick('MinimalGovernance.sol', 'MinimalGovernance'),
  };
}

async function deploy(artifact, wallet, args = []) {
  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, wallet);
  const contract = await factory.deploy(...args);
  await contract.waitForDeployment();
  return contract;
}

async function main() {
  const artifacts = compileContracts();

  // 1. Start the dedicated EVM node.
  const server = ganache.server({
    wallet: { mnemonic: MNEMONIC },
    chain: { chainId: CHAIN_ID },
    logging: { quiet: true },
  });
  await server.listen(RPC_PORT, '0.0.0.0');
  console.log(`[evm] EVM node listening on :${RPC_PORT} (chainId ${CHAIN_ID})`);

  // 2. Deploy the verifier + registry contracts.
  const provider = new ethers.JsonRpcProvider(`http://127.0.0.1:${RPC_PORT}`);
  // NonceManager tracks the nonce locally so sequential deploys/txs don't collide when
  // ganache's pending-nonce lags behind (which otherwise lands both contracts on one address).
  const wallet = new ethers.NonceManager(ethers.Wallet.fromPhrase(MNEMONIC).connect(provider));
  const verifier = await deploy(artifacts.verifier, wallet);
  const registry = await deploy(artifacts.registry, wallet);
  const verifierAddr = await verifier.getAddress();
  const registryAddr = await registry.getAddress();
  console.log(`[evm] Groth16Verifier deployed at ${verifierAddr}`);
  console.log(`[evm] DecisionRegistry deployed at ${registryAddr}`);

  // Minimal governance DAO (k-of-n) over clinical policies (theory T).
  // Members are the first DAO_MEMBERS accounts of the dev mnemonic; DAO_THRESHOLD votes approve.
  const DAO_MEMBERS = Number(process.env.DAO_MEMBERS || 3);
  // Quorum as a PERCENTAGE of members — the single knob to change (default 60%).
  // threshold = ceil(members * percent / 100). DAO_THRESHOLD, if set, overrides with an absolute k.
  const DAO_PERCENT = Number(process.env.DAO_PERCENT || 60);
  const DAO_THRESHOLD = process.env.DAO_THRESHOLD
    ? Number(process.env.DAO_THRESHOLD)
    : Math.max(1, Math.ceil((DAO_MEMBERS * DAO_PERCENT) / 100));
  const memberWallets = Array.from({ length: DAO_MEMBERS }, (_, i) =>
    new ethers.NonceManager(
      ethers.HDNodeWallet.fromPhrase(MNEMONIC, undefined, `m/44'/60'/0'/0/${i}`).connect(provider),
    ),
  );
  const memberAddrs = await Promise.all(memberWallets.map((w) => w.getAddress()));
  const governance = await deploy(artifacts.governance, wallet, [memberAddrs, DAO_THRESHOLD]);
  const governanceAddr = await governance.getAddress();
  console.log(`[evm] MinimalGovernance deployed at ${governanceAddr} (${DAO_THRESHOLD}-of-${DAO_MEMBERS}, quorum ${DAO_PERCENT}%)`);

  // Canonical policy commitment (single source of truth; mfssia posts the same fields).
  const policyHash = (p) =>
    ethers.id([p.code, p.medicationCode, p.clinicalCondition, String(p.comparisonOperator), String(p.threshold)].join('|'));

  const toBytes32 = (dec) => ethers.toBeHex(BigInt(dec), 32);

  // On-chain Groth16 verification of (proof, publicSignals) via the verifier contract.
  async function verifyOnChain(proof, publicSignals) {
    const calldata = await snarkjs.groth16.exportSolidityCallData(proof, publicSignals);
    const [a, b, c, input] = JSON.parse('[' + calldata + ']');
    return verifier.verifyProof(a, b, c, input);
  }

  // 3. HTTP API.
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  // Allow the browser-based monitor (served from another origin) to read status/log.
  app.use((_req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Content-Type');
    next();
  });

  app.get('/health', (_req, res) =>
    res.json({ ok: true, registry: registryAddr, verifier: verifierAddr, governance: governanceAddr, chainId: CHAIN_ID }));
  app.get('/address', (_req, res) =>
    res.json({ registry: registryAddr, verifier: verifierAddr, governance: governanceAddr, chainId: CHAIN_ID }));

  // ── Governance (minimal DAO over clinical policies) ─────────────────────────
  const memberIdx = (v) => {
    const i = Number(v ?? 0);
    if (!Number.isInteger(i) || i < 0 || i >= memberWallets.length) throw new Error(`member must be 0..${memberWallets.length - 1}`);
    return i;
  };

  // Off-chain, display-only metadata for a proposal hash (human label + kind),
  // supplied by the proposer. Not committed on-chain; used by the DAO monitor.
  const proposalMeta = new Map();

  // Is a policy DAO-approved? mfssia calls this before anchoring a policy in the DKG.
  // Body: the clinical-policy fields { code, medicationCode, clinicalCondition, comparisonOperator, threshold }.
  app.post('/governance/approved', async (req, res) => {
    try {
      // Accept either a raw commitment hash (bridges, computed by the caller) or
      // the clinical-policy fields (hashed here).
      const h = req.body?.hash || policyHash(req.body || {});
      res.json({ approved: await governance.isApproved(h), policyHash: h });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  // A DAO member proposes a policy for approval. Body: policy fields + { member: idx }.
  // Sends a state-changing tx resilient to nonce drift. Account 0 signs both DAO governance
  // txs (memberWallets[0]) and DecisionRegistry writes (wallet) via SEPARATE NonceManagers on
  // the same account, so their cached nonces can diverge ("nonce too low/incorrect"). reset()
  // refetches the pending nonce from the node; retry once on a nonce error.
  async function sendTx(manager, buildTx) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        manager.reset();
        const tx = await buildTx();
        return await tx.wait();
      } catch (e) {
        if (attempt === 0 && /nonce/i.test(e.message || '')) continue;
        throw e;
      }
    }
  }

  app.post('/governance/propose', async (req, res) => {
    try {
      const i = memberIdx(req.body?.member);
      const h = req.body?.hash || policyHash(req.body || {});
      const receipt = await sendTx(memberWallets[i], () => governance.connect(memberWallets[i]).propose(h));
      const id = Number(await governance.proposalCount()) - 1;
      if (req.body?.label || req.body?.kind || req.body?.fields) {
        proposalMeta.set(h, { label: req.body.label ?? null, kind: req.body.kind ?? null, fields: req.body.fields ?? null });
      }
      res.json({ proposalId: id, policyHash: h, member: memberAddrs[i], txHash: receipt.hash });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  // A DAO member votes on a proposal; on reaching the threshold the policy is approved.
  // Body: { id, member: idx }.
  app.post('/governance/vote', async (req, res) => {
    try {
      const i = memberIdx(req.body?.member);
      const id = Number(req.body?.id);
      if (!Number.isInteger(id)) return res.status(400).json({ error: 'id is required' });
      const receipt = await sendTx(memberWallets[i], () => governance.connect(memberWallets[i]).vote(id));
      const p = await governance.proposals(id);
      res.json({ proposalId: id, voter: memberAddrs[i], voteCount: Number(p.voteCount), approved: p.approved, policyHash: p.policyHash, txHash: receipt.hash });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  // List proposals + DAO config.
  app.get('/governance/proposals', async (_req, res) => {
    try {
      const n = Number(await governance.proposalCount());
      const proposals = [];
      for (let i = 0; i < n; i++) {
        const p = await governance.proposals(i);
        const meta = proposalMeta.get(p.policyHash) || {};
        proposals.push({
          id: i, policyHash: p.policyHash, voteCount: Number(p.voteCount),
          approved: p.approved, proposer: p.proposer,
          label: meta.label ?? null, kind: meta.kind ?? null, fields: meta.fields ?? null,
        });
      }
      res.json({ count: n, threshold: Number(await governance.threshold()), quorumPercent: DAO_PERCENT, members: memberAddrs, proposals });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Chronological governance log reconstructed from on-chain events:
  // who proposed, who voted (and the running count), and what got approved.
  app.get('/governance/log', async (_req, res) => {
    try {
      const [proposed, voted, approved] = await Promise.all([
        governance.queryFilter(governance.filters.Proposed()),
        governance.queryFilter(governance.filters.Voted()),
        governance.queryFilter(governance.filters.Approved()),
      ]);
      const events = [];
      const label = (h) => proposalMeta.get(h)?.label ?? null;
      for (const l of proposed)
        events.push({ type: 'proposed', id: Number(l.args.id), hash: l.args.policyHash, label: label(l.args.policyHash), actor: l.args.proposer, block: l.blockNumber, txHash: l.transactionHash });
      for (const l of voted)
        events.push({ type: 'voted', id: Number(l.args.id), voter: l.args.voter, voteCount: Number(l.args.voteCount), block: l.blockNumber, txHash: l.transactionHash });
      for (const l of approved)
        events.push({ type: 'approved', id: Number(l.args.id), hash: l.args.policyHash, label: label(l.args.policyHash), block: l.blockNumber, txHash: l.transactionHash });
      events.sort((a, b) => a.block - b.block || (a.type === 'proposed' ? -1 : 1));
      res.json({ members: memberAddrs, threshold: Number(await governance.threshold()), quorumPercent: DAO_PERCENT, events });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Verify a proof on-chain WITHOUT recording (view only). Used before consent is checked,
  // so the registry receives only decisions that are actually acted on (dispensed).
  app.post('/verify', async (req, res) => {
    try {
      const { proof, publicSignals } = req.body || {};
      if (!proof || !Array.isArray(publicSignals)) {
        return res.status(400).json({ error: 'proof and publicSignals[] are required' });
      }
      res.json({ verified: await verifyOnChain(proof, publicSignals) });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Verify a proof on-chain and, if valid, record the decision.
  app.post('/verify-and-record', async (req, res) => {
    try {
      const { proof, publicSignals } = req.body || {};
      if (!proof || !Array.isArray(publicSignals)) {
        return res.status(400).json({ error: 'proof and publicSignals[] are required' });
      }
      const valid = await verifyOnChain(proof, publicSignals);
      if (!valid) return res.json({ verified: false });

      const outcome = String(publicSignals[IDX_OUTCOME]) === '1';
      const h = toBytes32(publicSignals[IDX_STMT_HASH]);
      if (await registry.isRecorded(h)) {
        return res.status(409).json({ error: 'stmtHash already recorded (replay)', stmtHash: h });
      }
      const receipt = await sendTx(wallet, () => registry.record(h, outcome));
      res.json({
        verified: true,
        outcome,
        stmtHash: h,
        txHash: receipt.hash,
        blockNumber: receipt.blockNumber,
      });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Record a decision directly (without on-chain proof verification).
  app.post('/record', async (req, res) => {
    try {
      const { stmtHash, outcome } = req.body || {};
      if (stmtHash === undefined || stmtHash === null) {
        return res.status(400).json({ error: 'stmtHash is required' });
      }
      const h = toBytes32(stmtHash);
      if (await registry.isRecorded(h)) {
        return res.status(409).json({ error: 'stmtHash already recorded (replay)', stmtHash: h });
      }
      const receipt = await sendTx(wallet, () => registry.record(h, !!outcome));
      res.json({ recorded: true, stmtHash: h, outcome: !!outcome, txHash: receipt.hash, blockNumber: receipt.blockNumber });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.get('/decision/:stmtHash', async (req, res) => {
    try {
      const h = toBytes32(req.params.stmtHash);
      res.json({ stmtHash: h, recorded: await registry.isRecorded(h) });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Full on-chain decision log: every DecisionRecorded event in the registry.
  app.get('/decisions', async (_req, res) => {
    try {
      const logs = await registry.queryFilter(registry.filters.DecisionRecorded());
      const decisions = logs.map((l) => ({
        stmtHash: l.args.stmtHash,
        outcome: l.args.outcome,
        verifier: l.args.verifier,
        timestamp: Number(l.args.timestamp),
        blockNumber: l.blockNumber,
        txHash: l.transactionHash,
      }));
      res.json({ count: decisions.length, registry: registryAddr, decisions });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // ── DAO monitor page ────────────────────────────────────────────────────────
  app.get('/dao', (_req, res) => {
    res.type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DAO Governance Monitor</title>
<link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
<style>
 body{background:#0f1620;color:#e6edf3;font-size:.9rem}
 .wrap{max-width:1100px;margin:0 auto;padding:1.2rem}
 h1{font-size:1.1rem;font-weight:600}
 .panel{background:#161f2c;border:1px solid #26313f;border-radius:8px;margin-bottom:1.1rem;overflow:hidden}
 .panel-head{background:#1b2735;padding:.5rem .9rem;font-weight:600;font-size:.82rem;color:#9db4d0;border-bottom:1px solid #26313f}
 table{font-size:.8rem;color:#e6edf3}
 .table>:not(caption)>*>*{background:transparent;color:#e6edf3;border-color:#26313f}
 .mono{font-family:monospace;font-size:.74rem;color:#8fb0d9}
 .ok{color:#3fb950;font-weight:700}.no{color:#8b98a5}
 .badge-a{background:#12331d;color:#3fb950}.badge-p{background:#33290f;color:#d6a015}
 .chip{font-size:.7rem;padding:.15em .5em;border-radius:3px}
 .ev-proposed{color:#58a6ff}.ev-voted{color:#d6a015}.ev-approved{color:#3fb950}
</style></head><body><div class="wrap">
 <h1>🏛 DAO Governance Console <small class="text-muted" id="cfg"></small></h1>

 <div class="panel"><div class="panel-head">Governance actions</div>
  <div class="p-2 row g-3">
   <div class="col-md-4">
     <div class="mono mb-1">① Normalize / test conflict</div>
     <input id="nm" class="form-control form-control-sm mb-1" value="eGFR" placeholder="metric">
     <div class="d-flex gap-1 mb-1">
       <input id="nv" class="form-control form-control-sm" value="57" placeholder="value">
       <input id="nu" class="form-control form-control-sm" value="mL/min" placeholder="unit">
     </div>
     <button class="btn btn-sm btn-primary w-100" onclick="doNormalize()">Normalize</button>
     <div id="nmsg" class="small mt-1"></div>
   </div>
   <div class="col-md-4">
     <div class="mono mb-1">② Propose bridge → DAO</div>
     <select class="form-select form-select-sm mb-1" onchange="if(this.value){presetBridge(this.value);this.selectedIndex=0;}">
       <option value="">— quick preset —</option>
       <option value="egfr-canonical">eGFR — canonical scale (identity ×1)</option>
       <option value="egfr-cg">eGFR — Cockcroft-Gault mL/min → CKD-EPI (×0.91)</option>
     </select>
     <input id="bm" class="form-control form-control-sm mb-1" value="eGFR" placeholder="metric">
     <div class="d-flex gap-1 mb-1">
       <input id="bf" class="form-control form-control-sm" value="mL/min" placeholder="from">
       <input id="bt" class="form-control form-control-sm" value="mL/min/1.73m²" placeholder="to">
       <input id="bx" class="form-control form-control-sm" value="0.91" placeholder="factor">
     </div>
     <button class="btn btn-sm btn-warning w-100" onclick="proposeBridge()">Propose bridge</button>
     <div id="bmsg" class="small mt-1"></div>
   </div>
   <div class="col-md-4">
     <div class="mono mb-1">③ Propose policy → DAO</div>
     <select class="form-select form-select-sm mb-1" onchange="if(this.value){presetPolicy(this.value);this.selectedIndex=0;}">
       <option value="">— quick preset (same as Governance UI) —</option>
       <option value="metformin-egfr">Metformin — block if eGFR &lt; 30</option>
       <option value="metformin-adult-dose">Metformin — block if adult dose &gt; 2000 mg</option>
       <option value="metformin-child-dose">Metformin — block if child dose &gt; 500 mg</option>
       <option value="penicillin-adult-dose">Penicillin — block if adult dose &gt; 500 mg</option>
       <option value="penicillin-child-dose">Penicillin — block if child dose &gt; 250 mg</option>
     </select>
     <input id="pc" class="form-control form-control-sm mb-1" value="pol:metformin-egfr" placeholder="code (pol:...)">
     <div class="d-flex gap-1 mb-1">
       <input id="pmed" class="form-control form-control-sm" value="metformin" placeholder="medication">
       <input id="pcond" class="form-control form-control-sm" value="eGFR" placeholder="condition">
     </div>
     <div class="d-flex gap-1 mb-1">
       <input id="pop" class="form-control form-control-sm" value=">=" placeholder="op" style="max-width:64px">
       <input id="pth" class="form-control form-control-sm" value="30" placeholder="threshold">
     </div>
     <div class="mono mb-1" style="opacity:.75;font-size:.72rem">⏱ Rx validity window · validFor (seconds) → ZKP freshness check</div>
     <div class="d-flex gap-1 mb-1">
       <input id="pdelta" class="form-control form-control-sm" value="7776000" placeholder="seconds" title="deltaMax — prescription validity window in seconds; becomes the ZKP validFor. The pharmacy rejects the proof once now > issuanceTime + validFor.">
       <button type="button" class="btn btn-sm btn-outline-warning" style="white-space:nowrap" onclick="document.getElementById('pdelta').value='60'">60 s (demo)</button>
       <button type="button" class="btn btn-sm btn-outline-secondary" style="white-space:nowrap" onclick="document.getElementById('pdelta').value='7776000'">90 d</button>
     </div>
     <button class="btn btn-sm btn-warning w-100" onclick="proposePolicy()">Propose policy</button>
     <div id="pmsg" class="small mt-1"></div>
   </div>
   <div class="col-md-4">
     <div class="mono mb-1">④ Align term / test terminology conflict</div>
     <div class="d-flex gap-1 mb-1">
       <input id="ts" class="form-control form-control-sm" value="AllergyDB-Local" placeholder="system">
       <input id="tc" class="form-control form-control-sm" value="PCN-001" placeholder="code">
     </div>
     <input id="ta" class="form-control form-control-sm mb-1" value="rx:Penicillin" placeholder="alignsTo (governed concept)">
     <div class="d-flex gap-1">
       <button class="btn btn-sm btn-primary w-50" onclick="doAlign()">Align</button>
       <button class="btn btn-sm btn-warning w-50" onclick="proposeAlignment()">Propose</button>
     </div>
     <div id="tmsg" class="small mt-1"></div>
   </div>
  </div>
 </div>

 <div class="panel"><div class="panel-head">Proposals — vote, then Publish approved to DKG</div>
   <table class="table table-sm mb-0"><thead><tr>
     <th>#</th><th>Item</th><th>Votes</th><th>Status</th><th>Action</th><th>Proposer</th><th>Hash</th></tr></thead>
   <tbody id="props"></tbody></table></div>

 <div class="panel"><div class="panel-head">Voting log — who voted for what (on-chain events)</div>
   <table class="table table-sm mb-0"><thead><tr>
     <th>Block</th><th>Event</th><th>Proposal</th><th>Actor</th><th>Count</th></tr></thead>
   <tbody id="log"></tbody></table></div>
</div>
<script>
 const MF='http://localhost:4000/api/rx-governance';
 const short=a=>a?a.slice(0,6)+'…'+a.slice(-4):'';
 const mi={};
 const pending={};   // proposalId -> {kind, fields}  (remembered so Publish knows the artifact)
 function post(url,body){ return fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
   .then(function(r){ return r.json().catch(function(){return {};}).then(function(b){ return {ok:r.ok,status:r.status,b:b}; }); }); }
 function val(id){ return document.getElementById(id).value.trim(); }

 async function doNormalize(){
   const body={metric:val('nm'),value:parseFloat(val('nv')),unit:val('nu')};
   const res=await post(MF+'/bridges/normalize',body);
   const m=document.getElementById('nmsg');
   if(res.ok){ const d=res.b.data||res.b; m.innerHTML='<span class="ok">'+body.value+' '+body.unit+' → '+d.normalized+' '+(d.governedUnit||'')+'</span>'; }
   else { const info=res.b.message||res.b; const e=(info&&info.escalation)||{};
     m.innerHTML='<span class="chip badge-p">⚠ conflict</span> → auto-proposed to DAO #'+e.proposalId+' (factor '+((e.bridge||{}).factor)+')';
     if(e.proposalId!=null&&e.bridge) pending[e.proposalId]={kind:'bridge',fields:{metric:e.bridge.metric,fromUnit:e.bridge.fromUnit,toUnit:e.bridge.toUnit,factor:e.bridge.factor}}; }
   load();
 }
 async function proposeBridge(){
   const fields={metric:val('bm'),fromUnit:val('bf'),toUnit:val('bt'),factor:parseFloat(val('bx'))};
   const res=await post(MF+'/bridges/propose',fields);
   const id=(res.b.data||res.b).proposalId;
   document.getElementById('bmsg').innerHTML=res.ok?('<span class="ok">proposed #'+id+'</span>'):('<span class="no">err: '+(res.b.error||res.status)+'</span>');
   if(res.ok&&id!=null) pending[id]={kind:'bridge',fields:fields};
   load();
 }
 function presetBridge(k){
   const B={
     'egfr-canonical':['eGFR','mL/min/1.73m²','mL/min/1.73m²','1'],
     'egfr-cg':['eGFR','mL/min','mL/min/1.73m²','0.91'],
   }[k];
   if(!B) return;
   const set=(id,v)=>{const e=document.getElementById(id);if(e)e.value=v;};
   set('bm',B[0]);set('bf',B[1]);set('bt',B[2]);set('bx',B[3]);
 }
 function presetPolicy(k){
   // Identical fields to the Governance UI presets so propose (here) and publish (there)
   // hash to the same commitment.
   const P={
     'metformin-egfr':['pol:metformin-egfr','metformin','eGFR','>=','30'],
     'metformin-adult-dose':['pol:metformin-adult-dose','metformin','dosage','<=','2000'],
     'metformin-child-dose':['pol:metformin-child-dose','metformin','pediatric dosage','<=','500'],
     'penicillin-adult-dose':['pol:penicillin-adult-dose','penicillin','dosage','<=','500'],
     'penicillin-child-dose':['pol:penicillin-child-dose','penicillin','pediatric dosage','<=','250'],
   }[k];
   if(!P) return;
   const set=(id,v)=>{const e=document.getElementById(id);if(e)e.value=v;};
   set('pc',P[0]);set('pmed',P[1]);set('pcond',P[2]);set('pop',P[3]);set('pth',P[4]);
 }
 async function proposePolicy(){
   const fields={code:val('pc'),name:'Policy '+val('pc'),medicationCode:val('pmed'),clinicalCondition:val('pcond'),comparisonOperator:val('pop'),threshold:parseFloat(val('pth')),deltaMax:parseInt(val('pdelta'))||7776000};
   const res=await post(MF+'/policies/propose',fields);
   const id=(res.b.data||res.b).proposalId;
   document.getElementById('pmsg').innerHTML=res.ok?('<span class="ok">proposed #'+id+'</span>'):('<span class="no">err: '+((res.b.errors&&JSON.stringify(res.b.errors))||res.b.error||res.status)+'</span>');
   if(res.ok&&id!=null) pending[id]={kind:'policy',fields:fields};
   load();
 }
 async function doAlign(){
   const body={system:val('ts'),code:val('tc'),term:val('tc')};
   const res=await post(MF+'/terminology/align',body);
   const m=document.getElementById('tmsg');
   if(res.ok){ const d=res.b.data||res.b; m.innerHTML='<span class="ok">'+body.system+':'+body.code+' → '+d.alignsTo+'</span>'; }
   else { const info=res.b.message||res.b; const e=(info&&info.escalation)||{};
     m.innerHTML='<span class="chip badge-p">⚠ conflict</span> → auto-proposed to DAO #'+e.proposalId+' ('+(((e.bridge||{}).alignsTo)||'needs expert')+')';
     if(e.proposalId!=null&&e.bridge) pending[e.proposalId]={kind:'terminology',fields:{system:e.bridge.system,code:e.bridge.code,term:e.bridge.term,alignsTo:e.bridge.alignsTo}}; }
   load();
 }
 async function proposeAlignment(){
   const fields={system:val('ts'),code:val('tc'),term:val('tc'),alignsTo:val('ta')};
   const res=await post(MF+'/terminology/propose',fields);
   const id=(res.b.data||res.b).proposalId;
   document.getElementById('tmsg').innerHTML=res.ok?('<span class="ok">proposed #'+id+'</span>'):('<span class="no">err: '+(res.b.error||res.status)+'</span>');
   if(res.ok&&id!=null) pending[id]={kind:'terminology',fields:fields};
   load();
 }
 async function publish(id){
   const p=pending[id];
   if(!p){ alert('No local fields for #'+id+' — propose it from this page first.'); return; }
   const url=p.kind==='policy'?(MF+'/policies'):(p.kind==='terminology'?(MF+'/terminology'):(MF+'/bridges'));
   const res=await post(url,p.fields);
   if(!res.ok){ const b=res.b.message||res.b; alert('Publish failed: '+((b&&b.error)||res.b.error||res.status)); }
   else alert('Published to DKG ✓ (UAL '+((res.b.data||res.b).UAL||'')+')');
   load();
 }
 async function vote(id,member){
   const res=await post('/governance/vote',{id:id,member:member});
   if(!res.ok) alert('Vote failed: '+(res.b.error||('HTTP '+res.status)));
   load();
 }

 async function load(){
   const [p,l]=await Promise.all([
     fetch('/governance/proposals').then(r=>r.json()),
     fetch('/governance/log').then(r=>r.json())]);
   (p.members||[]).forEach((a,i)=>mi[a.toLowerCase()]='M'+i);
   document.getElementById('cfg').textContent=
     '· '+(p.members||[]).length+' members · quorum '+p.quorumPercent+'% ('+p.threshold+' votes)';
   const nMembers=(p.members||[]).length;
   // Backfill the field cache from server-stored proposal fields, so Publish works for
   // approved proposals not proposed in this session (auto-escalated, or after a refresh).
   (p.proposals||[]).forEach(x=>{ if(x.fields && !pending[x.id]) pending[x.id]={kind:x.kind||'bridge',fields:x.fields}; });
   document.getElementById('props').innerHTML=(p.proposals||[]).map(x=>{
     const st=x.approved?'<span class="chip badge-a">✓ approved</span>':'<span class="chip badge-p">voting</span>';
     const item=x.label?x.label:'<span class="mono">'+x.policyHash.slice(0,14)+'…</span>'+(x.kind?' <span class="text-muted">('+x.kind+')</span>':'');
     let action;
     if(x.approved) action = pending[x.id]
       ? '<button class="btn btn-sm btn-success py-0 px-1" onclick="publish('+x.id+')">Publish → DKG</button>'
       : '<span class="no">—</span>';
     else action = Array.from({length:nMembers},(_,i)=>
       '<button class="btn btn-sm btn-outline-warning me-1 py-0 px-1" onclick="vote('+x.id+','+i+')">M'+i+'</button>').join('');
     return '<tr><td>'+x.id+'</td><td>'+item+'</td><td>'+x.voteCount+'/'+p.threshold+'</td><td>'+st+
       '</td><td>'+action+'</td><td class="mono">'+(mi[x.proposer.toLowerCase()]||short(x.proposer))+'</td><td class="mono">'+x.policyHash.slice(0,10)+'…</td></tr>';
   }).join('')||'<tr><td colspan="7" class="text-muted text-center py-3">No proposals yet</td></tr>';
   document.getElementById('log').innerHTML=(l.events||[]).slice().reverse().map(e=>{
     const who=e.voter?(mi[e.voter.toLowerCase()]||short(e.voter)):(e.actor?(mi[e.actor.toLowerCase()]||short(e.actor)):'');
     const label=e.label?(' — '+e.label):'';
     return '<tr><td>'+e.block+'</td><td class="ev-'+e.type+'">'+e.type+'</td><td>#'+e.id+label+
       '</td><td class="mono">'+who+'</td><td>'+(e.voteCount??'')+'</td></tr>';
   }).join('')||'<tr><td colspan="5" class="text-muted text-center py-3">No governance activity yet</td></tr>';
 }
 load(); setInterval(load,5000);
</script></body></html>`);
  });

  const listener = app.listen(HTTP_PORT, () =>
    console.log(`[evm] HTTP API listening on :${HTTP_PORT}`));

  // Allow tests / callers to shut down cleanly.
  return { server, listener, verifierAddr, registryAddr, governanceAddr };
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = { main };
