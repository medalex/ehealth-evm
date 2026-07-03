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

  // Is a policy DAO-approved? mfssia calls this before anchoring a policy in the DKG.
  // Body: the clinical-policy fields { code, medicationCode, clinicalCondition, comparisonOperator, threshold }.
  app.post('/governance/approved', async (req, res) => {
    try {
      const h = policyHash(req.body || {});
      res.json({ approved: await governance.isApproved(h), policyHash: h });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  // A DAO member proposes a policy for approval. Body: policy fields + { member: idx }.
  app.post('/governance/propose', async (req, res) => {
    try {
      const i = memberIdx(req.body?.member);
      const h = policyHash(req.body || {});
      const tx = await governance.connect(memberWallets[i]).propose(h);
      const receipt = await tx.wait();
      const id = Number(await governance.proposalCount()) - 1;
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
      const tx = await governance.connect(memberWallets[i]).vote(id);
      const receipt = await tx.wait();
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
        proposals.push({ id: i, policyHash: p.policyHash, voteCount: Number(p.voteCount), approved: p.approved, proposer: p.proposer });
      }
      res.json({ count: n, threshold: Number(await governance.threshold()), quorumPercent: DAO_PERCENT, members: memberAddrs, proposals });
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
      const tx = await registry.record(h, outcome);
      const receipt = await tx.wait();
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
      const tx = await registry.record(h, !!outcome);
      const receipt = await tx.wait();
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
