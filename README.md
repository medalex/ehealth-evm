# ehealth-evm

A dedicated local EVM node (separate from the DKG chain) that performs **on-chain
verification** of prescription proofs and keeps an **immutable on-chain registry** of the
resulting decisions, behind a thin HTTP API. Four contracts are deployed:

- **`Groth16Verifier`** — the snarkjs-generated Solidity verifier; verifies `(π, pub)` on
  the EVM's BN254 precompiles (paper: on-chain verification).
- **`DecisionRegistry`** — records `(stmtHash, outcome)` once and emits a
  `DecisionRecorded` event (append-only audit trail — paper **R9**); a `stmtHash` cannot be
  recorded twice (**on-chain replay protection**). Writable only by the `AcceptanceGate`.
- **`MinimalGovernance`** — the k-of-n DAO that approves policy commitments and holds
  `governanceVectorHash` and the approved validity-window set.
- **`AcceptanceGate`** — the single on-chain entry point that decides acceptance
  (pairing check + CLASS A + CLASS C) and the **only** address the registry accepts
  writes from.

Proofs are *generated* off-chain by the prover; the pharmacy submits `(proof,
publicSignals)` here, where they are verified on-chain and the decision is recorded.

Kept on its own chain (default chainId `31338`, RPC `:8546`) so the DKG knowledge layer
(`:8545`) stays uncluttered.

## Verification is not just the pairing check

A Groth16 pairing check proves *"the circuit was satisfied **for these public inputs**"*.
It says nothing about those inputs being the governed ones — and the **prover supplies the
roots**. A prover that only had to clear the pairing check could build its own credential
registry containing itself, its own allergy-free patient tree and its own lab tree with a
passing eGFR, and produce a perfectly valid proof of a prescription that no real policy
would allow. The entire security argument rests on the verifier pinning the public inputs
to the committed governance state.

All 23 public signals are therefore checked, in three classes, **after** the pairing check
succeeds and **before** anything is recorded.

**CLASS A and CLASS C are enforced on-chain**, inside `AcceptanceGate.verifyAndRecord`, in
one transaction with the pairing check. They are deliberately *not* mirrored in the node:
a second copy of the same rule drifts, and a node-side copy would make the operator a
trusted party who both judges validity and writes the log. `DecisionRegistry.record` reverts
for every caller except the gate, so there is no path around the checks. Each failure has
its own revert reason (`gate: governance vector mismatch`, `gate: issuanceTime in future`,
`gate: validFor not approved`, `gate: invalid proof`), which the node surfaces verbatim in
the `revert` field alongside a stable `reason` code.

| Class | Signals | Check | Defends against |
|---|---|---|---|
| **A** — governance constants | `4` validCredentialRoot, `7–9` policyDrugIds, `10–12` maxDosages, `13` contraindicationRoot, `15–16` labThreshold, `17–18` labRequiredOp, `19–20` labAppliesToDrug, `21–22` labMetricIdPub | keccak256 over the 16 values (index order) must equal `MinimalGovernance.governanceVectorHash` | a self-issued credential registry, a fabricated contraindication closure, self-chosen dosage limits or lab thresholds |
| **B** — per-patient roots | `5` patientRecordRoot, `14` labRecordRoot | membership in the current DKG-published root sets (O(1)), **in the node** | an allergy-free patient tree or a lab tree with a passing value, built by the prover. Exact equality is impossible here: every patient has different roots and the patient identity is private |
| **C** — per-prescription | `2` issuanceTime, `3` validFor | issuanceTime within `ISSUANCE_FUTURE_SKEW` (5 min) / `ISSUANCE_MAX_AGE` (90 d) of `block.timestamp`; validFor in `MinimalGovernance.isApprovedValidFor` | post-dated prescriptions and self-granted validity windows (a year instead of the governed 7 days) |

`6` nonce needs no separate check: the circuit binds it to `workflowId`, and the registry
already rejects a repeated `stmtHash`.

**Known limitation — CLASS B is off-chain.** An on-chain root set would cost one storage
slot per patient and publish the patient count, so it stays in the node. It is therefore the
one check a dishonest node operator can skip. CLASS A and CLASS C cannot be skipped by
anyone, since the registry only accepts writes from the gate.

**Decisions are bound to a governance version.** `governanceVectorHash` is overwritten on
every governance update, so a decision recording only `(stmtHash, outcome)` could not be
re-verified later — nothing would say which rules it was accepted under. `DecisionRecorded`
therefore carries the hash in force at the time, and `GovernanceVectorUpdated` carries the
full 16-value vector, so the governance history and every past decision are reconstructible
from logs alone.

**Where the committed state comes from.** In the deployed system it is DKG-derived — MFSSIA
builds the registry/closure/patient/lab trees and the DAO approves the policy parameters.
The CLASS A vector is published through the *same* k-of-n path as any other governance
commitment (`propose` → k votes → `setGovernanceVector`; there is no owner-only setter).
The CLASS B root sets are pushed by MFSSIA via `POST /admin/roots`, since this repo has no
DKG read-path yet. `config/governance-state.json` is only a bootstrap seed so a standalone
node and `npm test` start from a coherent state — **it is not a source of authority**.

With no vector committed, every proof is rejected (`governance-vector-unset`). That is the
intended behaviour: a node that does not know the governed state cannot judge a proof.
Set `GOVERNANCE_ENFORCE=false` to fall back to pairing-only verification.

## API

| Method | Path | Body / Param | Result |
|---|---|---|---|
| POST | `/verify-and-record` | `{ proof, publicSignals }` | CLASS B in-node, then relays to `AcceptanceGate.verifyAndRecord` (pairing + CLASS A + CLASS C + record). `{ verified, recorded, outcome, governanceVectorHash, txHash, gasUsed }`; `400 { reason, revert }` on a failed check; `409` if already recorded |
| POST | `/verify` | `{ proof, publicSignals }` | no write: `verified` = pairing check, `accepted` = all checks (via `previewChecks`) |
| POST | `/governance/validfor` | `{ durations: [s, ...] }` | replace the CLASS C approved set through the DAO |
| POST | `/record` | `{ stmtHash, outcome, reason }` | **admin-gated** administrative record; emits `AdministrativeDecisionRecorded` |
| POST | `/governance/vector` | `{ vector[16] }` | publish the CLASS A commitment through the DAO |
| GET | `/governance/vector` | — | `{ hash, enforced, indices }` |
| POST | `/admin/roots` | `{ patientRecordRoots, labRecordRoots, mode }` | **admin-gated**; publish the CLASS B sets (`mode: replace \| add`) |
| GET | `/admin/roots` | — | the current sets |
| GET | `/decision/:stmtHash` | — | `{ recorded: bool }` |
| GET | `/decisions` | — | full log; each entry tagged `kind: proof-verified \| administrative` |
| GET | `/address` | — | `{ registry, verifier, governance, gate, chainId }` |
| GET | `/health` | — | liveness |

`stmtHash` is the BN254 field element (decimal string) at `publicSignals[1]`;
`outcome` is `publicSignals[0]`. `stmtHash` maps to a `bytes32` leaf on-chain.

### Administrative records

`POST /record` writes a decision that **no proof backs**. It requires an `x-admin-token`
header matching `ADMIN_TOKEN` (unset ⇒ the endpoint is disabled) and a mandatory `reason`,
and it writes through `recordAdministrative`, which emits a distinct event. The append-only
log therefore never conflates "the pairing check and the public-input checks passed" with
"an operator asserted it" — `GET /decisions` tags every entry with its `kind`.

`recordAdministrative` is DAO-gated on-chain (`isMember(msg.sender)`), so the HTTP token is
an additional gate rather than the only one.

### Environment

| Variable | Default | Meaning |
|---|---|---|
| `GOVERNANCE_ENFORCE` | `true` | run the CLASS A/B/C public-input checks |
| `GOVERNANCE_STATE` | `config/governance-state.json` | bootstrap seed for the committed state |
| `ADMIN_TOKEN` | *(unset)* | enables `/record` and `/admin/roots` |


The `issuanceTime` bounds are on-chain constants in `AcceptanceGate`
(`ISSUANCE_FUTURE_SKEW` = 5 min, `ISSUANCE_MAX_AGE` = 90 days); changing them is a contract
change, not an env var.

## Test

```
npm install
npm test    # boots the chain, deploys both contracts, verifies a real proof fixture
```

All fixtures in `test/fixtures/` are real Groth16 proofs with `outcome = 1` — the four
`attack-*.json` ones pass the pairing check and are rejected only by a public-input check,
which is what makes them worth testing. Regenerate them from the prover whenever the
circuit / `circuit_final.zkey` changes (the embedded verifying key in
`contracts/Verifier.sol` must also be re-exported with
`snarkjs zkey export solidityverifier`), and update `config/governance-state.json` to the
roots and parameters of the regenerated `sample-proof.json`:

| Fixture | Prover request | Rejected by |
|---|---|---|
| `sample-proof` | baseline; `prescriptionIssuedAt` pinned | — (happy path) |
| `attack-forged-credential-root` | credential tree built around `FORGED-LICENSE`, that hash as `doctorCredentialHash` | A `governance-vector-mismatch` |
| `attack-foreign-patient-root` | `allergies: ['Penicillin']`, `workflowId: 78` (distinct `stmtHash`) | B `patient-record-root-unknown` |
| `attack-future-issuance` | `prescriptionIssuedAt` + 365 d | C `issuance-time-in-future` |
| `attack-unapproved-validfor` | policy with `deltaMax: 12345`, `threshold` left at the default so CLASS A is unchanged | C `valid-for-not-approved` |

Because CLASS C bounds `issuanceTime` against the chain clock, the fixtures age: past
`ISSUANCE_MAX_AGE_SEC` (90 days) the happy path starts failing. Regenerate, or raise the
bound for a long-lived checkout.

## Run

```
docker build -t ehealth-evm .
docker run -p 8546:8546 -p 3010:3010 ehealth-evm
```
