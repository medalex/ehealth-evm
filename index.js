// Decision Registry node: a dedicated local EVM (separate from the DKG chain) running an
// immutable on-chain registry of prescription decisions, with a thin HTTP API so the
// pharmacy can record/query decisions on-chain.
//
//   POST /record           { stmtHash, outcome }  → writes (stmtHash, outcome) on-chain
//   GET  /decision/:hash                            → { recorded: bool }
//   GET  /address                                   → { address, chainId }
//   GET  /health
//
// stmtHash is a BN254 field element (decimal string from the proof); it is mapped to a
// bytes32 leaf for on-chain storage.

const fs = require('fs');
const path = require('path');
const solc = require('solc');
const ganache = require('ganache');
const { ethers } = require('ethers');
const express = require('express');

const RPC_PORT = Number(process.env.RPC_PORT || 8546);
const HTTP_PORT = Number(process.env.HTTP_PORT || 3010);
const CHAIN_ID = Number(process.env.CHAIN_ID || 31338); // distinct from the DKG chain
// Deterministic dev mnemonic (local-only chain) — gives a stable deployer + address.
const MNEMONIC = process.env.MNEMONIC || 'test test test test test test test test test test test junk';

function compileContract() {
  const source = fs.readFileSync(path.join(__dirname, 'contracts', 'DecisionRegistry.sol'), 'utf8');
  const input = {
    language: 'Solidity',
    sources: { 'DecisionRegistry.sol': { content: source } },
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
  const c = out.contracts['DecisionRegistry.sol']['DecisionRegistry'];
  return { abi: c.abi, bytecode: '0x' + c.evm.bytecode.object };
}

async function main() {
  const { abi, bytecode } = compileContract();

  // 1. Start the dedicated EVM node.
  const server = ganache.server({
    wallet: { mnemonic: MNEMONIC },
    chain: { chainId: CHAIN_ID },
    logging: { quiet: true },
  });
  await server.listen(RPC_PORT, '0.0.0.0');
  console.log(`[decision-registry] EVM node listening on :${RPC_PORT} (chainId ${CHAIN_ID})`);

  // 2. Deploy the registry contract.
  const provider = new ethers.JsonRpcProvider(`http://127.0.0.1:${RPC_PORT}`);
  const wallet = ethers.Wallet.fromPhrase(MNEMONIC).connect(provider);
  const factory = new ethers.ContractFactory(abi, bytecode, wallet);
  const contract = await factory.deploy();
  await contract.waitForDeployment();
  const address = await contract.getAddress();
  console.log(`[decision-registry] DecisionRegistry deployed at ${address}`);

  const toBytes32 = (dec) => ethers.toBeHex(BigInt(dec), 32);

  // 3. HTTP API.
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => res.json({ ok: true, address, chainId: CHAIN_ID, rpcPort: RPC_PORT }));
  app.get('/address', (_req, res) => res.json({ address, chainId: CHAIN_ID }));

  app.post('/record', async (req, res) => {
    try {
      const { stmtHash, outcome } = req.body || {};
      if (stmtHash === undefined || stmtHash === null) {
        return res.status(400).json({ error: 'stmtHash is required' });
      }
      const h = toBytes32(stmtHash);
      if (await contract.isRecorded(h)) {
        return res.status(409).json({ error: 'stmtHash already recorded (replay)', stmtHash: h });
      }
      const tx = await contract.record(h, !!outcome);
      const receipt = await tx.wait();
      res.json({
        recorded: true,
        stmtHash: h,
        outcome: !!outcome,
        txHash: receipt.hash,
        blockNumber: receipt.blockNumber,
      });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.get('/decision/:stmtHash', async (req, res) => {
    try {
      const h = toBytes32(req.params.stmtHash);
      res.json({ stmtHash: h, recorded: await contract.isRecorded(h) });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.listen(HTTP_PORT, () =>
    console.log(`[decision-registry] HTTP API listening on :${HTTP_PORT}`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
