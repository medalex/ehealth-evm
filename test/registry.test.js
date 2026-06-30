// Integration tests for the EVM node: boots the in-process ganache chain, deploys the
// Groth16 verifier + DecisionRegistry, and drives the HTTP API end-to-end — including
// on-chain verification of a REAL proof fixture (test/fixtures/sample-proof.json,
// regenerate from the prover whenever the circuit/zkey changes).

const { test, before, after } = require('node:test');
const assert = require('node:assert');

// Use non-default ports so tests never clash with a running container.
process.env.RPC_PORT = '8676';
process.env.HTTP_PORT = '3076';
const BASE = 'http://127.0.0.1:3076';

const fixture = require('./fixtures/sample-proof.json');
const { main } = require('../index.js');

let app;

before(async () => {
  app = await main();
});

after(async () => {
  app.listener.close();
  await app.server.close();
});

const post = (path, body) =>
  fetch(BASE + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

test('health reports both deployed contracts', async () => {
  const r = await (await fetch(BASE + '/health')).json();
  assert.strictEqual(r.ok, true);
  assert.match(r.registry, /^0x[0-9a-fA-F]{40}$/);
  assert.match(r.verifier, /^0x[0-9a-fA-F]{40}$/);
});

test('verify (view): valid proof verifies on-chain without recording', async () => {
  const res = await post('/verify', fixture);
  assert.strictEqual(res.status, 200);
  const j = await res.json();
  assert.strictEqual(j.verified, true);
  // It must NOT have been recorded (no write on the view-only path).
  const d = await (await fetch(BASE + '/decision/' + fixture.publicSignals[1])).json();
  assert.strictEqual(d.recorded, false);
});

test('verify-and-record: valid proof verifies on-chain and is recorded', async () => {
  const res = await post('/verify-and-record', fixture);
  assert.strictEqual(res.status, 200);
  const j = await res.json();
  assert.strictEqual(j.verified, true);
  assert.strictEqual(j.outcome, true); // publicSignals[0] === '1'
  assert.ok(j.txHash, 'expected an on-chain tx hash');

  // The decision is now queryable on-chain.
  const d = await (await fetch(BASE + '/decision/' + fixture.publicSignals[1])).json();
  assert.strictEqual(d.recorded, true);
});

test('verify-and-record: replaying the same proof is rejected (409)', async () => {
  const res = await post('/verify-and-record', fixture);
  assert.strictEqual(res.status, 409);
});

test('verify-and-record: tampered public signal fails on-chain verification', async () => {
  const bad = { proof: fixture.proof, publicSignals: [...fixture.publicSignals] };
  // Flip a public input so the proof no longer matches the verifying key.
  bad.publicSignals[2] = (BigInt(bad.publicSignals[2]) + 1n).toString();
  const res = await post('/verify-and-record', bad);
  const j = await res.json();
  assert.strictEqual(j.verified, false);
});

test('record + decision: direct on-chain registry path', async () => {
  const stmt = '999000111';
  const rec = await (await post('/record', { stmtHash: stmt, outcome: true })).json();
  assert.strictEqual(rec.recorded, true);

  const d = await (await fetch(BASE + '/decision/' + stmt)).json();
  assert.strictEqual(d.recorded, true);

  // Replaying the same stmtHash is rejected.
  const again = await post('/record', { stmtHash: stmt, outcome: true });
  assert.strictEqual(again.status, 409);
});

test('decisions: on-chain log lists every recorded decision', async () => {
  const r = await (await fetch(BASE + '/decisions')).json();
  // The verified proof + the direct record above are both logged.
  assert.ok(r.count >= 2, `expected >= 2 decisions, got ${r.count}`);
  assert.ok(
    r.decisions.every(
      (d) => d.stmtHash.startsWith('0x') && typeof d.blockNumber === 'number'),
    'each decision carries a bytes32 stmtHash and a block number');
});
