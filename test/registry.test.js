// Integration tests for the EVM node: boots the in-process ganache chain, deploys the
// Groth16 verifier + DecisionRegistry + MinimalGovernance, and drives the HTTP API
// end-to-end — including on-chain verification of REAL proof fixtures.
//
// The attack fixtures are genuine proofs (outcome = 1, pairing check passes) built by the
// prover against public inputs that are NOT the committed governance state. They are what
// separates "the proof is well-formed" from "the proof is about the governed world", so
// each one must be rejected by a public-input check and not by the pairing.
// Regenerate all fixtures from the prover whenever the circuit / zkey changes (see README).

const { test, before, after } = require('node:test');
const assert = require('node:assert');

// Use non-default ports so tests never clash with a running container.
process.env.RPC_PORT = '8676';
process.env.HTTP_PORT = '3076';
process.env.ADMIN_TOKEN = 'test-admin-token';
const BASE = 'http://127.0.0.1:3076';
const ADMIN = { 'x-admin-token': process.env.ADMIN_TOKEN };

const fixture = require('./fixtures/sample-proof.json');
const forgedCredentialRoot = require('./fixtures/attack-forged-credential-root.json');
const foreignPatientRoot = require('./fixtures/attack-foreign-patient-root.json');
const futureIssuance = require('./fixtures/attack-future-issuance.json');
const unapprovedValidFor = require('./fixtures/attack-unapproved-validfor.json');
const { main } = require('../index.js');

let app;

before(async () => {
  app = await main();
});

after(async () => {
  app.listener.close();
  await app.server.close();
});

const post = (path, body, headers = {}) =>
  fetch(BASE + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

const decisionCount = async () => (await (await fetch(BASE + '/decisions')).json()).count;
const isRecorded = async (stmtHashDecimal) =>
  (await (await fetch(BASE + '/decision/' + stmtHashDecimal)).json()).recorded;

test('health reports both deployed contracts', async () => {
  const r = await (await fetch(BASE + '/health')).json();
  assert.strictEqual(r.ok, true);
  assert.match(r.registry, /^0x[0-9a-fA-F]{40}$/);
  assert.match(r.verifier, /^0x[0-9a-fA-F]{40}$/);
});

test('governance vector is committed on-chain at boot', async () => {
  const r = await (await fetch(BASE + '/governance/vector')).json();
  assert.match(r.hash, /^0x[0-9a-fA-F]{64}$/);
  assert.notStrictEqual(r.hash, '0x' + '0'.repeat(64), 'expected a non-zero committed vector');
  assert.strictEqual(r.enforced, true);
});

test('verify (view): valid proof verifies on-chain without recording', async () => {
  const res = await post('/verify', fixture);
  assert.strictEqual(res.status, 200);
  const j = await res.json();
  assert.strictEqual(j.verified, true);
  // It must NOT have been recorded (no write on the view-only path).
  assert.strictEqual(await isRecorded(fixture.publicSignals[1]), false);
});

test('verify-and-record: valid proof verifies on-chain and is recorded', async () => {
  const res = await post('/verify-and-record', fixture);
  assert.strictEqual(res.status, 200);
  const j = await res.json();
  assert.strictEqual(j.verified, true);
  assert.strictEqual(j.outcome, true); // publicSignals[0] === '1'
  assert.ok(j.txHash, 'expected an on-chain tx hash');

  // The decision is now queryable on-chain, and logged as proof-verified.
  assert.strictEqual(await isRecorded(fixture.publicSignals[1]), true);
  const log = await (await fetch(BASE + '/decisions')).json();
  const entry = log.decisions.find((d) => BigInt(d.stmtHash) === BigInt(fixture.publicSignals[1]));
  assert.strictEqual(entry.kind, 'proof-verified');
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
  // A pairing failure carries no `reason` — it is a different failure mode from a
  // public-input rejection, and the two must stay distinguishable.
  assert.strictEqual(j.reason, undefined);
});

// ── Public-input checks: CLASS A / B / C ──────────────────────────────────────
// Every fixture below is a VALID proof. Rejection therefore has to come from the
// public-input checks, and the response must say which class failed.

test('CLASS A: a self-issued credential registry root is a governance mismatch, not a pairing failure', async () => {
  const before = await decisionCount();

  // The proof itself is sound: the prover built its own registry tree containing itself.
  const view = await (await post('/verify', forgedCredentialRoot)).json();
  assert.strictEqual(view.verified, true, 'the pairing check passes — that is the whole point');

  const res = await post('/verify-and-record', forgedCredentialRoot);
  assert.strictEqual(res.status, 400);
  const j = await res.json();
  assert.strictEqual(j.verified, true);      // distinguishable from the pairing failure above
  assert.strictEqual(j.recorded, false);
  assert.strictEqual(j.reason, 'governance-vector-mismatch');
  assert.match(j.error, /governance state/i);
  assert.notStrictEqual(j.suppliedHash, j.committedHash);

  assert.strictEqual(await isRecorded(forgedCredentialRoot.publicSignals[1]), false);
  assert.strictEqual(await decisionCount(), before, 'a rejected proof must leave the registry untouched');
});

test('CLASS B: a patientRecordRoot outside the DKG-published set is rejected', async () => {
  const before = await decisionCount();
  const res = await post('/verify-and-record', foreignPatientRoot);
  assert.strictEqual(res.status, 400);
  const j = await res.json();
  assert.strictEqual(j.verified, true);
  assert.strictEqual(j.reason, 'patient-record-root-unknown');

  assert.strictEqual(await isRecorded(foreignPatientRoot.publicSignals[1]), false);
  assert.strictEqual(await decisionCount(), before);
});

test('CLASS B: publishing the root makes the same proof acceptable', async () => {
  // Shows the check is a real membership test against published state, not a constant.
  const root = foreignPatientRoot.publicSignals[5];
  const pub = await post('/admin/roots', { patientRecordRoots: [root], mode: 'add' }, ADMIN);
  assert.strictEqual(pub.status, 200);

  const res = await post('/verify-and-record', foreignPatientRoot);
  assert.strictEqual(res.status, 200);
  assert.strictEqual((await res.json()).verified, true);

  // Restore the committed set so later tests see the original state.
  await post('/admin/roots', { patientRecordRoots: [fixture.publicSignals[5]] }, ADMIN);
});

test('CLASS C: an issuanceTime far in the future is rejected', async () => {
  const before = await decisionCount();
  const res = await post('/verify-and-record', futureIssuance);
  assert.strictEqual(res.status, 400);
  const j = await res.json();
  assert.strictEqual(j.verified, true);
  assert.strictEqual(j.reason, 'issuance-time-in-future');

  assert.strictEqual(await isRecorded(futureIssuance.publicSignals[1]), false);
  assert.strictEqual(await decisionCount(), before);
});

test('CLASS C: a validFor outside the approved windows is rejected', async () => {
  const before = await decisionCount();
  const res = await post('/verify-and-record', unapprovedValidFor);
  assert.strictEqual(res.status, 400);
  const j = await res.json();
  assert.strictEqual(j.verified, true);
  assert.strictEqual(j.reason, 'valid-for-not-approved');
  assert.strictEqual(j.validFor, '12345');

  assert.strictEqual(await isRecorded(unapprovedValidFor.publicSignals[1]), false);
  assert.strictEqual(await decisionCount(), before);
});

// ── Administrative records ────────────────────────────────────────────────────

test('record: administrative path requires the admin token and a reason', async () => {
  const stmt = '999000111';
  assert.strictEqual((await post('/record', { stmtHash: stmt, outcome: true })).status, 403);
  assert.strictEqual(
    (await post('/record', { stmtHash: stmt, outcome: true }, { 'x-admin-token': 'wrong' })).status, 403);
  assert.strictEqual((await post('/record', { stmtHash: stmt, outcome: true }, ADMIN)).status, 400);
});

test('record + decision: administrative records are tagged distinctly in the audit trail', async () => {
  const stmt = '999000111';
  const rec = await (await post('/record',
    { stmtHash: stmt, outcome: true, reason: 'manual override — pharmacy incident 42' }, ADMIN)).json();
  assert.strictEqual(rec.recorded, true);
  assert.strictEqual(rec.administrative, true);

  assert.strictEqual(await isRecorded(stmt), true);

  const log = await (await fetch(BASE + '/decisions')).json();
  const entry = log.decisions.find((d) => BigInt(d.stmtHash) === BigInt(stmt));
  assert.strictEqual(entry.kind, 'administrative');
  assert.match(entry.reason, /incident 42/);

  // Replaying the same stmtHash is rejected.
  assert.strictEqual((await post('/record', { stmtHash: stmt, outcome: true, reason: 'again' }, ADMIN)).status, 409);
});

test('decisions: on-chain log lists every recorded decision', async () => {
  const r = await (await fetch(BASE + '/decisions')).json();
  // The verified proofs + the administrative record above are all logged.
  assert.ok(r.count >= 3, `expected >= 3 decisions, got ${r.count}`);
  assert.ok(
    r.decisions.every(
      (d) => d.stmtHash.startsWith('0x') && typeof d.blockNumber === 'number'),
    'each decision carries a bytes32 stmtHash and a block number');
  assert.ok(
    r.decisions.every((d) => d.kind === 'proof-verified' || d.kind === 'administrative'),
    'every decision states how it got there');
});
