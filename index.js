// Decision Registry node: a dedicated local EVM (separate from the DKG chain) that runs
//   1. a Groth16 verifier contract (proof verification on-chain), and
//   2. an immutable DecisionRegistry contract (append-only decision log + replay guard),
// behind a thin HTTP API so the pharmacy can verify+record decisions on-chain.
//
//   POST /verify-and-record { proof, publicSignals } → on-chain verifyProof, then the
//                                                       public-input checks below; if all
//                                                       pass, records (stmtHash, outcome).
//                                                       409 = replay, 400 = check failed.
//   POST /record            { stmtHash, outcome, reason }  → administrative record (admin-gated)
//   POST /governance/vector { vector[16] }             → publish the CLASS A commitment (DAO)
//   POST /admin/roots       { patientRecordRoots, labRecordRoots }  → publish CLASS B sets
//   GET  /decision/:hash                               → { recorded: bool }
//   GET  /address                                      → { registry, verifier, chainId }
//   GET  /health
//
// A Groth16 pairing check proves only "the circuit was satisfied FOR THESE public inputs";
// it says nothing about those inputs being the governed ones. Since the prover supplies the
// roots, accepting a proof on the pairing alone would accept a self-built credential
// registry, an allergy-free patient tree and a passing lab tree. Every public signal is
// therefore pinned before anything is recorded, in three classes:
//   A  governance constants  — exact match against the DAO-committed governance vector
//   B  per-patient roots     — membership in the current DKG-published root sets
//   C  per-prescription      — issuanceTime within a bounded window of the chain clock,
//                              validFor among the governance-approved windows
// Public-signal layout (nPublic = 23): index 0 = outcome, index 1 = stmtHash.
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

// Public-signal layout of the circuit (nPublic = 23), in declaration order.
const IDX_OUTCOME = 0;
const IDX_STMT_HASH = 1;
// issuanceTime (2) and validFor (3) are read only by AcceptanceGate.
const IDX_PATIENT_RECORD_ROOT = 5;
const IDX_LAB_RECORD_ROOT = 14;
const N_PUBLIC = 23;

// CLASS A — governance constants, pinned by exact match against the DAO-committed vector:
// validCredentialRoot, policyDrugIds[3], maxDosages[3], contraindicationRoot,
// labThreshold[2], labRequiredOp[2], labAppliesToDrug[2], labMetricIdPub[2].
const GOV_VECTOR_IDX = [4, 7, 8, 9, 10, 11, 12, 13, 15, 16, 17, 18, 19, 20, 21, 22];

// Governance state seed (see config/governance-state.json — DKG-derived in production).
const GOV_STATE_PATH = process.env.GOVERNANCE_STATE
  || path.join(__dirname, 'config', 'governance-state.json');
// Enforcement of the public-input checks. On by default: a proof that is not pinned to the
// committed governance state is exactly the attack these checks exist to stop.
const GOVERNANCE_ENFORCE = String(process.env.GOVERNANCE_ENFORCE ?? 'true') !== 'false';
// Shared secret for the state-publication and administrative-record endpoints.
// Unset (the default) disables those endpoints entirely.
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';

// CLASS A and CLASS C are enforced on-chain by AcceptanceGate — the issuance window and the
// approved validity set live there, deliberately not mirrored here.

// The governance vector in circuit index order, from the config layout.
function govVectorFromConfig(g) {
  return [
    g.validCredentialRoot,
    ...g.policyDrugIds,
    ...g.maxDosages,
    g.contraindicationRoot,
    ...g.labThreshold,
    ...g.labRequiredOp,
    ...g.labAppliesToDrug,
    ...g.labMetricIdPub,
  ].map((v) => BigInt(v));
}

// Compiles DecisionRegistry.sol + Verifier.sol together and returns each artifact.
function compileContracts() {
  const read = (f) => fs.readFileSync(path.join(__dirname, 'contracts', f), 'utf8');
  const input = {
    language: 'Solidity',
    sources: {
      'DecisionRegistry.sol': { content: read('DecisionRegistry.sol') },
      'Verifier.sol': { content: read('Verifier.sol') },
      'MinimalGovernance.sol': { content: read('MinimalGovernance.sol') },
      'AcceptanceGate.sol': { content: read('AcceptanceGate.sol') },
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
    gate: pick('AcceptanceGate.sol', 'AcceptanceGate'),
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
  // cacheTimeout: -1 disables ethers' result cache. With the default 250 ms, "latest" can
  // still resolve to the previous block right after a tx is mined, so /decisions could omit
  // a decision that was already recorded — an audit log must never read stale.
  const provider = new ethers.JsonRpcProvider(`http://127.0.0.1:${RPC_PORT}`, undefined, { cacheTimeout: -1 });
  // NonceManager tracks the nonce locally so sequential deploys/txs don't collide when
  // ganache's pending-nonce lags behind (which otherwise lands both contracts on one address).
  const wallet = new ethers.NonceManager(ethers.Wallet.fromPhrase(MNEMONIC).connect(provider));
  const verifier = await deploy(artifacts.verifier, wallet);
  const verifierAddr = await verifier.getAddress();
  console.log(`[evm] Groth16Verifier deployed at ${verifierAddr}`);

  // Minimal governance DAO (k-of-n) over clinical policies (theory T).
  // Members are the first DAO_MEMBERS accounts of the dev mnemonic; DAO_THRESHOLD votes approve.
  const DAO_MEMBERS = Number(process.env.DAO_MEMBERS || 3);
  // Quorum as a PERCENTAGE of members — the single knob to change (default 60%).
  // threshold = ceil(members * percent / 100). DAO_THRESHOLD, if set, overrides with an absolute k.
  const DAO_PERCENT = Number(process.env.DAO_PERCENT || 60);
  const DAO_THRESHOLD = process.env.DAO_THRESHOLD
    ? Number(process.env.DAO_THRESHOLD)
    : Math.max(1, Math.ceil((DAO_MEMBERS * DAO_PERCENT) / 100));
  // Plain signers, not NonceManagers: every send below pins an explicit nonce read from the
  // MINED count (see sendFrom). Account 0 is both the deployer and a DAO member, so a
  // locally cached nonce inevitably diverges from the chain — and ganache's *pending* count
  // lags right after a tx is mined, which is why NonceManager.reset() could not recover.
  const memberWallets = Array.from({ length: DAO_MEMBERS }, (_, i) =>
    ethers.HDNodeWallet.fromPhrase(MNEMONIC, undefined, `m/44'/60'/0'/0/${i}`).connect(provider));
  const memberAddrs = await Promise.all(memberWallets.map((w) => w.getAddress()));
  const governance = await deploy(artifacts.governance, wallet, [memberAddrs, DAO_THRESHOLD]);
  const governanceAddr = await governance.getAddress();
  console.log(`[evm] MinimalGovernance deployed at ${governanceAddr} (${DAO_THRESHOLD}-of-${DAO_MEMBERS}, quorum ${DAO_PERCENT}%)`);

  // The registry accepts writes only from the gate, and the gate needs the registry: a
  // circular dependency. Resolved without a post-deploy setter by predicting the gate's
  // CREATE address, so BOTH pointers stay immutable and nobody can re-point them later.
  const deployerAddr = await wallet.getAddress();
  const registryNonce = await provider.getTransactionCount(deployerAddr, 'latest');
  const predictedGate = ethers.getCreateAddress({ from: deployerAddr, nonce: registryNonce + 1 });

  const registry = await deploy(artifacts.registry, wallet, [predictedGate, governanceAddr]);
  const registryAddr = await registry.getAddress();
  const gate = await deploy(artifacts.gate, wallet, [verifierAddr, governanceAddr, registryAddr]);
  const gateAddr = await gate.getAddress();
  if (gateAddr.toLowerCase() !== predictedGate.toLowerCase()) {
    throw new Error(`gate address prediction failed: expected ${predictedGate}, got ${gateAddr}`);
  }
  console.log(`[evm] DecisionRegistry deployed at ${registryAddr} (writable only by the gate)`);
  console.log(`[evm] AcceptanceGate deployed at ${gateAddr}`);

  // Canonical policy commitment (single source of truth; mfssia posts the same fields).
  const policyHash = (p) =>
    ethers.id([p.code, p.medicationCode, p.clinicalCondition, String(p.comparisonOperator), String(p.threshold)].join('|'));

  const toBytes32 = (dec) => ethers.toBeHex(BigInt(dec), 32);

  // ── Committed governance state (what proofs are pinned to) ──────────────────
  const govState = fs.existsSync(GOV_STATE_PATH)
    ? JSON.parse(fs.readFileSync(GOV_STATE_PATH, 'utf8'))
    : {};

  const abiCoder = ethers.AbiCoder.defaultAbiCoder();
  const hashGovVector = (v) =>
    ethers.keccak256(abiCoder.encode(['uint256[16]'], [v.map((x) => BigInt(x))]));

  // CLASS B — per-patient roots. Exact equality is impossible (every patient has different
  // roots and the patient identity is private), so these are checked by membership in the
  // set of roots currently committed in the DKG. O(1) lookup, keyed by the canonical
  // decimal form of the field element. Published by MFSSIA via POST /admin/roots; the
  // config file is only the bootstrap seed.
  const fieldKey = (v) => BigInt(v).toString();
  const patientRecordRoots = new Set((govState.patientRecordRoots ?? []).map(fieldKey));
  const labRecordRoots = new Set((govState.labRecordRoots ?? []).map(fieldKey));

  // Submits gate transactions and pays their gas. It holds NO authority: the gate accepts a
  // call from anyone and enforces the checks itself, and the registry accepts writes only
  // from the gate. Kept off the DAO/deployer accounts purely to avoid nonce contention.
  if (DAO_MEMBERS > 9) throw new Error('DAO_MEMBERS must be <= 9: account 9 is reserved for the relayer');
  const relayer = ethers.HDNodeWallet.fromPhrase(MNEMONIC, undefined, "m/44'/60'/0'/0/9").connect(provider);

  // Single write path for every state-changing call. The nonce is taken from the MINED
  // transaction count and passed explicitly, so nothing is cached between calls and an
  // account shared by several roles stays consistent. Retries only on a nonce race.
  async function sendFrom(signer, build) {
    for (let attempt = 0; ; attempt++) {
      try {
        const nonce = await provider.getTransactionCount(await signer.getAddress(), 'latest');
        return await (await build(signer, { nonce })).wait();
      } catch (e) {
        if (attempt >= 3 || !/nonce/i.test(e.message || '')) throw e;
        await new Promise((r) => setTimeout(r, 50));
      }
    }
  }

  const daoSend = (i, build) => sendFrom(memberWallets[i], build);

  // Push a governance vector through the DAO: propose → k votes → activate. The same
  // k-of-n path as any other governance commitment; there is no owner-only setter.
  async function approveAndActivateGovVector(vector) {
    const h = hashGovVector(vector);
    if ((await governance.governanceVectorHash()) === h) return h;
    if (!(await governance.isApproved(h))) {
      await daoSend(0, (s, o) => governance.connect(s).propose(h, o));
      const id = Number(await governance.proposalCount()) - 1;
      proposalMeta.set(h, { label: 'Governance vector (public inputs)', kind: 'governance-vector', fields: null });
      for (let i = 0; i < DAO_THRESHOLD; i++) {
        await daoSend(i, (s, o) => governance.connect(s).vote(id, o));
      }
    }
    await daoSend(0, (s, o) => governance.connect(s).setGovernanceVector(vector, o));
    return h;
  }

  // Same k-of-n path for the CLASS C approved validity windows.
  async function approveAndActivateValidFor(durations) {
    const values = durations.map((d) => BigInt(d));
    const h = ethers.keccak256(abiCoder.encode(['uint256[]'], [values]));
    if (!(await governance.isApproved(h))) {
      await daoSend(0, (s, o) => governance.connect(s).propose(h, o));
      const id = Number(await governance.proposalCount()) - 1;
      proposalMeta.set(h, { label: 'Approved prescription validity windows', kind: 'validfor-set', fields: null });
      for (let i = 0; i < DAO_THRESHOLD; i++) {
        await daoSend(i, (s, o) => governance.connect(s).vote(id, o));
      }
    }
    await daoSend(0, (s, o) => governance.connect(s).setApprovedValidFor(values, o));
    return h;
  }

  // CLASS B only. CLASS A and CLASS C are enforced on-chain by AcceptanceGate and are
  // deliberately NOT mirrored here: two copies of the same rule drift apart silently, and a
  // node-side copy would make the operator a trusted party.
  //
  // CLASS B stays off-chain because an on-chain root set costs a storage slot per patient and
  // publishes the patient count. This is the one check a dishonest node could skip — a known
  // limitation, recorded in the README, not something this layer pretends to solve.
  function checkPatientRoots(publicSignals) {
    if (publicSignals.length !== N_PUBLIC) {
      return { reason: 'bad-public-signals', error: `expected ${N_PUBLIC} public signals, got ${publicSignals.length}` };
    }
    if (!GOVERNANCE_ENFORCE) return null;

    const patientRoot = fieldKey(publicSignals[IDX_PATIENT_RECORD_ROOT]);
    if (!patientRecordRoots.has(patientRoot)) {
      return {
        reason: 'patient-record-root-unknown',
        error: 'patientRecordRoot is not among the roots currently committed in the DKG — the allergy record this proof was built against is not the committed one',
        root: patientRoot,
      };
    }
    const labRoot = fieldKey(publicSignals[IDX_LAB_RECORD_ROOT]);
    if (!labRecordRoots.has(labRoot)) {
      return {
        reason: 'lab-record-root-unknown',
        error: 'labRecordRoot is not among the roots currently committed in the DKG — the lab record this proof was built against is not the committed one',
        root: labRoot,
      };
    }
    return null;
  }

  // On-chain revert reasons → stable API reason codes. The raw string is surfaced too, so a
  // caller can tell a governance mismatch from a pairing failure without parsing prose.
  const REVERT_REASON_CODE = {
    'gate: invalid proof': 'invalid-proof',
    'gate: governance vector unset': 'governance-vector-unset',
    'gate: governance vector mismatch': 'governance-vector-mismatch',
    'gate: issuanceTime in future': 'issuance-time-in-future',
    'gate: issuanceTime too old': 'issuance-time-too-old',
    'gate: validFor not approved': 'valid-for-not-approved',
    'DecisionRegistry: stmtHash already recorded': 'replay',
    'DecisionRegistry: caller is not the acceptance gate': 'not-the-gate',
  };

  const revertReason = (e) =>
    e?.revert?.args?.[0] ?? e?.reason ?? e?.shortMessage ?? e?.message ?? '';

  // snarkjs proof/publicSignals → the calldata shape both the verifier and the gate take.
  async function solidityCallData(proof, publicSignals) {
    return JSON.parse('[' + (await snarkjs.groth16.exportSolidityCallData(proof, publicSignals)) + ']');
  }

  // Pairing check alone, as a view call (no state, no gas).
  async function verifyOnChain(proof, publicSignals) {
    const [a, b, c, input] = await solidityCallData(proof, publicSignals);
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
    res.json({ ok: true, registry: registryAddr, verifier: verifierAddr, governance: governanceAddr, gate: gateAddr, chainId: CHAIN_ID }));
  app.get('/address', (_req, res) =>
    res.json({ registry: registryAddr, verifier: verifierAddr, governance: governanceAddr, gate: gateAddr, chainId: CHAIN_ID }));

  // Admin gate for the state-publication and administrative-record endpoints. Disabled
  // outright when ADMIN_TOKEN is unset, so a default deployment exposes neither.
  function requireAdmin(req, res, next) {
    if (!ADMIN_TOKEN) {
      return res.status(503).json({ error: 'admin endpoints are disabled — set ADMIN_TOKEN to enable them' });
    }
    if (req.get('x-admin-token') !== ADMIN_TOKEN) {
      return res.status(403).json({ error: 'x-admin-token header missing or incorrect' });
    }
    return next();
  }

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
  // All state-changing txs go through sendFrom (explicit mined-count nonce).

  app.post('/governance/propose', async (req, res) => {
    try {
      const i = memberIdx(req.body?.member);
      const h = req.body?.hash || policyHash(req.body || {});
      const receipt = await daoSend(i, (s, o) => governance.connect(s).propose(h, o));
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
      const receipt = await daoSend(i, (s, o) => governance.connect(s).vote(id, o));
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

  // ── Governance vector (CLASS A public inputs) ───────────────────────────────
  // Publication channel for the DKG-derived governance constants. Proposing goes through
  // the DAO like any other commitment; activating requires that approval to exist.
  app.get('/governance/vector', async (_req, res) => {
    try {
      res.json({
        hash: await governance.governanceVectorHash(),
        enforced: GOVERNANCE_ENFORCE,
        indices: GOV_VECTOR_IDX,
      });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Body: { vector: [16 decimal strings] } or the config layout under { governanceVector }.
  app.post('/governance/vector', async (req, res) => {
    try {
      const raw = req.body?.vector ?? (req.body?.governanceVector && govVectorFromConfig(req.body.governanceVector));
      if (!Array.isArray(raw) || raw.length !== 16) {
        return res.status(400).json({ error: 'vector[16] (or governanceVector{}) is required' });
      }
      const vector = raw.map((v) => BigInt(v));
      const hash = await approveAndActivateGovVector(vector);
      res.json({ hash, active: await governance.governanceVectorHash() });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  // ── DKG-published root sets (CLASS B) ───────────────────────────────────────
  // MFSSIA owns the patient-record and lab-record trees; this is the channel through which
  // it publishes their current roots. There is no DKG read-path in this repo yet, so the
  // publication is a push guarded by ADMIN_TOKEN rather than a pull.
  app.get('/admin/roots', (_req, res) =>
    res.json({
      patientRecordRoots: [...patientRecordRoots],
      labRecordRoots: [...labRecordRoots],
      enforced: GOVERNANCE_ENFORCE,
    }));

  // Body: { patientRecordRoots: [...], labRecordRoots: [...], mode: 'replace' | 'add' }.
  // 'replace' (default) retires roots that are no longer current — a superseded patient
  // record must stop being provable, otherwise a stale allergy-free tree stays valid.
  app.post('/admin/roots', requireAdmin, (req, res) => {
    try {
      const mode = req.body?.mode === 'add' ? 'add' : 'replace';
      const apply = (set, values) => {
        if (!Array.isArray(values)) return;
        if (mode === 'replace') set.clear();
        for (const v of values) set.add(fieldKey(v));
      };
      apply(patientRecordRoots, req.body?.patientRecordRoots);
      apply(labRecordRoots, req.body?.labRecordRoots);
      res.json({
        mode,
        patientRecordRoots: [...patientRecordRoots],
        labRecordRoots: [...labRecordRoots],
      });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  // Body: { durations: [seconds, ...] } — replaces the approved set through the DAO.
  app.post('/governance/validfor', async (req, res) => {
    try {
      const durations = req.body?.durations;
      if (!Array.isArray(durations) || durations.length === 0) {
        return res.status(400).json({ error: 'durations[] is required' });
      }
      const hash = await approveAndActivateValidFor(durations);
      res.json({ hash, approved: (await governance.approvedValidForList()).map(String) });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  app.get('/governance/validfor', async (_req, res) => {
    try {
      res.json({ approved: (await governance.approvedValidForList()).map(String) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Verify a proof on-chain WITHOUT recording (view only). Used before consent is checked,
  // so the registry receives only decisions that are actually acted on (dispensed).
  // `verified` is the pairing check alone (unchanged for existing callers); `accepted` also
  // runs the gate's CLASS A/C checks and the node's CLASS B check, without writing.
  app.post('/verify', async (req, res) => {
    try {
      const { proof, publicSignals } = req.body || {};
      if (!proof || !Array.isArray(publicSignals)) {
        return res.status(400).json({ error: 'proof and publicSignals[] are required' });
      }
      const verified = await verifyOnChain(proof, publicSignals);
      if (!verified) return res.json({ verified: false, accepted: false, reason: 'invalid-proof' });

      const patientRoots = checkPatientRoots(publicSignals);
      if (patientRoots) return res.json({ verified: true, accepted: false, ...patientRoots });

      try {
        const [, , , input] = await solidityCallData(proof, publicSignals);
        await gate.previewChecks.staticCall(input);
        res.json({ verified: true, accepted: true });
      } catch (e) {
        const revert = revertReason(e);
        res.json({ verified: true, accepted: false, reason: REVERT_REASON_CODE[revert] ?? 'gate-rejected', revert });
      }
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Verify a proof and record the decision — a thin relay onto AcceptanceGate.verifyAndRecord.
  // The node no longer decides anything about CLASS A or CLASS C: the chain does, in one
  // transaction, and the registry accepts writes from nowhere else. All this handler does is
  // apply the CLASS B check it still owns, forward the call, and surface the revert reason.
  app.post('/verify-and-record', async (req, res) => {
    try {
      const { proof, publicSignals } = req.body || {};
      if (!proof || !Array.isArray(publicSignals)) {
        return res.status(400).json({ error: 'proof and publicSignals[] are required' });
      }

      const rejection = checkPatientRoots(publicSignals);
      if (rejection) return res.status(400).json({ verified: true, recorded: false, ...rejection });

      const [a, b, c, input] = await solidityCallData(proof, publicSignals);
      let receipt;
      try {
        // staticCall first: ganache's eth_estimateGas drops the revert data, so a failing
        // send surfaces as "missing revert data". The eth_call carries Error(string) intact,
        // which is what lets a caller tell a governance mismatch from a pairing failure.
        await gate.verifyAndRecord.staticCall(a, b, c, input);
        receipt = await sendFrom(relayer, (s, o) => gate.connect(s).verifyAndRecord(a, b, c, input, o));
      } catch (e) {
        const revert = revertReason(e);
        const reason = REVERT_REASON_CODE[revert];
        // A pairing failure keeps its historical shape: 200 { verified: false }.
        if (reason === 'invalid-proof') return res.json({ verified: false, recorded: false, reason, revert });
        if (reason === 'replay') {
          return res.status(409).json({
            error: 'stmtHash already recorded (replay)', reason, revert,
            stmtHash: toBytes32(publicSignals[IDX_STMT_HASH]),
          });
        }
        return res.status(400).json({ verified: true, recorded: false, reason: reason ?? 'gate-rejected', revert });
      }

      res.json({
        verified: true,
        recorded: true,
        outcome: String(publicSignals[IDX_OUTCOME]) === '1',
        stmtHash: toBytes32(publicSignals[IDX_STMT_HASH]),
        governanceVectorHash: await governance.governanceVectorHash(),
        txHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        gasUsed: Number(receipt.gasUsed),
      });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Record a decision NOT backed by a proof. Admin-gated (ADMIN_TOKEN) and written through
  // recordAdministrative, which emits a distinct event carrying a mandatory reason — an
  // ungated version of this endpoint would let anyone assert any decision into the
  // append-only log the registry exists to make trustworthy.
  app.post('/record', requireAdmin, async (req, res) => {
    try {
      const { stmtHash, outcome, reason } = req.body || {};
      if (stmtHash === undefined || stmtHash === null) {
        return res.status(400).json({ error: 'stmtHash is required' });
      }
      if (!reason || !String(reason).trim()) {
        return res.status(400).json({ error: 'reason is required — administrative records must state why no proof was verified' });
      }
      const h = toBytes32(stmtHash);
      if (await registry.isRecorded(h)) {
        return res.status(409).json({ error: 'stmtHash already recorded (replay)', stmtHash: h });
      }
      // The registry requires DAO membership for this path, so it is signed by a member.
      const receipt = await daoSend(0, (s, o) => registry.connect(s).recordAdministrative(h, !!outcome, String(reason), o));
      res.json({
        recorded: true, administrative: true, stmtHash: h, outcome: !!outcome,
        reason: String(reason), txHash: receipt.hash, blockNumber: receipt.blockNumber,
      });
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

  // Full on-chain decision log. Proof-verified entries carry the governance vector hash in
  // force when they were recorded, so a past decision stays independently re-verifiable even
  // after the DAO has moved the governance state on.
  app.get('/decisions', async (_req, res) => {
    try {
      const [verified, administrative] = await Promise.all([
        registry.queryFilter(registry.filters.DecisionRecorded()),
        registry.queryFilter(registry.filters.AdministrativeDecisionRecorded()),
      ]);
      const rows = [
        ...verified.map((l) => ({
          kind: 'proof-verified', reason: null,
          governanceVectorHash: l.args.governanceVectorHash, recorder: null, log: l,
        })),
        ...administrative.map((l) => ({
          kind: 'administrative', reason: l.args.reason,
          governanceVectorHash: null, recorder: l.args.recorder, log: l,
        })),
      ].sort((a, b) => a.log.blockNumber - b.log.blockNumber);

      // timestamp/recorder for proof-verified entries live in storage, not in the slimmed
      // event — the event carries what an auditor cannot reconstruct any other way.
      const decisions = await Promise.all(rows.map(async ({ kind, reason, governanceVectorHash, recorder, log: l }) => {
        const stored = await registry.decisions(l.args.stmtHash);
        return {
          kind,
          stmtHash: l.args.stmtHash,
          outcome: l.args.outcome,
          verifier: recorder ?? stored.verifier,
          reason,
          governanceVectorHash,
          timestamp: Number(stored.timestamp),
          blockNumber: l.blockNumber,
          txHash: l.transactionHash,
        };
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

  // Seed the committed governance state from the bootstrap config (DKG-derived in
  // production; see config/governance-state.json). Without it every proof is rejected —
  // which is the intended behaviour, not a failure mode to paper over.
  if (govState.governanceVector) {
    const h = await approveAndActivateGovVector(govVectorFromConfig(govState.governanceVector));
    console.log(`[evm] governance vector committed ${h} (DAO ${DAO_THRESHOLD}-of-${DAO_MEMBERS})`);
  } else {
    console.warn('[evm] no governance vector seeded — /verify-and-record will reject every proof until one is published');
  }
  if (Array.isArray(govState.approvedValidFor) && govState.approvedValidFor.length) {
    await approveAndActivateValidFor(govState.approvedValidFor);
    console.log(`[evm] approved validity windows: ${govState.approvedValidFor.join(', ')}s`);
  } else {
    console.warn('[evm] no approved validity windows seeded — every proof will be rejected by CLASS C');
  }
  console.log(`[evm] public-input enforcement: CLASS A + C on-chain (AcceptanceGate ${gateAddr}), CLASS B in-node${GOVERNANCE_ENFORCE ? '' : ' — DISABLED (GOVERNANCE_ENFORCE=false)'}`);

  const listener = app.listen(HTTP_PORT, () =>
    console.log(`[evm] HTTP API listening on :${HTTP_PORT}`));

  // Allow tests / callers to shut down cleanly.
  return { server, listener, verifierAddr, registryAddr, governanceAddr, gateAddr };
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = { main };
