# ehealth-evm

A dedicated local EVM node (separate from the DKG chain) that performs **on-chain
verification** of prescription proofs and keeps an **immutable on-chain registry** of the
resulting decisions, behind a thin HTTP API. Two contracts are deployed:

- **`Groth16Verifier`** — the snarkjs-generated Solidity verifier; verifies `(π, pub)` on
  the EVM's BN254 precompiles (paper: on-chain verification).
- **`DecisionRegistry`** — records `(stmtHash, outcome)` once and emits a
  `DecisionRecorded` event (append-only audit trail — paper **R9**); a `stmtHash` cannot be
  recorded twice (**on-chain replay protection**).

- **`MinimalGovernance`** — the k-of-n DAO that approves policy commitments and holds
  `governanceVectorHash`, the commitment every proof's governance-constant public inputs
  must match.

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
succeeds and **before** anything is recorded. A failure records nothing and returns `400`
with a `reason` code — deliberately distinguishable from a pairing failure, which returns
`200 { verified: false }`.

| Class | Signals | Check | Defends against |
|---|---|---|---|
| **A** — governance constants | `4` validCredentialRoot, `7–9` policyDrugIds, `10–12` maxDosages, `13` contraindicationRoot, `15–16` labThreshold, `17–18` labRequiredOp, `19–20` labAppliesToDrug, `21–22` labMetricIdPub | keccak256 over the 16 values (index order) must equal `MinimalGovernance.governanceVectorHash` | a self-issued credential registry, a fabricated contraindication closure, self-chosen dosage limits or lab thresholds |
| **B** — per-patient roots | `5` patientRecordRoot, `14` labRecordRoot | membership in the current DKG-published root sets (O(1)) | an allergy-free patient tree or a lab tree with a passing value, built by the prover. Exact equality is impossible here: every patient has different roots and the patient identity is private |
| **C** — per-prescription | `2` issuanceTime, `3` validFor | issuanceTime within `ISSUANCE_FUTURE_SKEW_SEC` / `ISSUANCE_MAX_AGE_SEC` of the block timestamp; validFor among the governance-approved windows | post-dated prescriptions and self-granted validity windows (a year instead of the governed 7 days) |

`6` nonce needs no separate check: the circuit binds it to `workflowId`, and the registry
already rejects a repeated `stmtHash`.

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
| POST | `/verify-and-record` | `{ proof, publicSignals }` | on-chain `verifyProof`, then the CLASS A/B/C checks; if all pass records the decision. `{ verified, outcome, txHash }`; `400 { reason }` on a failed check; `409` if already recorded |
| POST | `/verify` | `{ proof, publicSignals }` | pairing check only, no write |
| POST | `/record` | `{ stmtHash, outcome, reason }` | **admin-gated** administrative record; emits `AdministrativeDecisionRecorded` |
| POST | `/governance/vector` | `{ vector[16] }` | publish the CLASS A commitment through the DAO |
| GET | `/governance/vector` | — | `{ hash, enforced, indices }` |
| POST | `/admin/roots` | `{ patientRecordRoots, labRecordRoots, mode }` | **admin-gated**; publish the CLASS B sets (`mode: replace \| add`) |
| GET | `/admin/roots` | — | the current sets |
| GET | `/decision/:stmtHash` | — | `{ recorded: bool }` |
| GET | `/decisions` | — | full log; each entry tagged `kind: proof-verified \| administrative` |
| GET | `/address` | — | `{ registry, verifier, chainId }` |
| GET | `/health` | — | liveness |

`stmtHash` is the BN254 field element (decimal string) at `publicSignals[1]`;
`outcome` is `publicSignals[0]`. `stmtHash` maps to a `bytes32` leaf on-chain.

### Administrative records

`POST /record` writes a decision that **no proof backs**. It requires an `x-admin-token`
header matching `ADMIN_TOKEN` (unset ⇒ the endpoint is disabled) and a mandatory `reason`,
and it writes through `recordAdministrative`, which emits a distinct event. The append-only
log therefore never conflates "the pairing check and the public-input checks passed" with
"an operator asserted it" — `GET /decisions` tags every entry with its `kind`.

Note the contract itself stays permissionless: `DecisionRegistry.record` can be called
directly on-chain by anyone (the gas benchmark does exactly that). The gate is on the HTTP
surface; the on-chain guarantee is that the two provenances are *distinguishable*, not that
direct calls are impossible.

### Environment

| Variable | Default | Meaning |
|---|---|---|
| `GOVERNANCE_ENFORCE` | `true` | run the CLASS A/B/C public-input checks |
| `GOVERNANCE_STATE` | `config/governance-state.json` | bootstrap seed for the committed state |
| `ADMIN_TOKEN` | *(unset)* | enables `/record` and `/admin/roots` |
| `ISSUANCE_FUTURE_SKEW_SEC` | `300` | forward tolerance on `issuanceTime` |
| `ISSUANCE_MAX_AGE_SEC` | `7776000` (90 d) | backward bound on `issuanceTime` |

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
