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
  };
}

async function deploy(artifact, wallet) {
  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, wallet);
  const contract = await factory.deploy();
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
  console.log(`[decision-registry] EVM node listening on :${RPC_PORT} (chainId ${CHAIN_ID})`);

  // 2. Deploy the verifier + registry contracts.
  const provider = new ethers.JsonRpcProvider(`http://127.0.0.1:${RPC_PORT}`);
  // NonceManager tracks the nonce locally so sequential deploys/txs don't collide when
  // ganache's pending-nonce lags behind (which otherwise lands both contracts on one address).
  const wallet = new ethers.NonceManager(ethers.Wallet.fromPhrase(MNEMONIC).connect(provider));
  const verifier = await deploy(artifacts.verifier, wallet);
  const registry = await deploy(artifacts.registry, wallet);
  const verifierAddr = await verifier.getAddress();
  const registryAddr = await registry.getAddress();
  console.log(`[decision-registry] Groth16Verifier deployed at ${verifierAddr}`);
  console.log(`[decision-registry] DecisionRegistry deployed at ${registryAddr}`);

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
    res.json({ ok: true, registry: registryAddr, verifier: verifierAddr, chainId: CHAIN_ID }));
  app.get('/address', (_req, res) =>
    res.json({ registry: registryAddr, verifier: verifierAddr, chainId: CHAIN_ID }));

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
    console.log(`[decision-registry] HTTP API listening on :${HTTP_PORT}`));

  // Allow tests / callers to shut down cleanly.
  return { server, listener, verifierAddr, registryAddr };
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = { main };
