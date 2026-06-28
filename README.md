# ehealth-evm

A dedicated local EVM node (separate from the DKG chain) that performs **on-chain
verification** of prescription proofs and keeps an **immutable on-chain registry** of the
resulting decisions, behind a thin HTTP API. Two contracts are deployed:

- **`Groth16Verifier`** — the snarkjs-generated Solidity verifier; verifies `(π, pub)` on
  the EVM's BN254 precompiles (paper: on-chain verification).
- **`DecisionRegistry`** — records `(stmtHash, outcome)` once and emits a
  `DecisionRecorded` event (append-only audit trail — paper **R9**); a `stmtHash` cannot be
  recorded twice (**on-chain replay protection**).

Proofs are *generated* off-chain by the prover; the pharmacy submits `(proof,
publicSignals)` here, where they are verified on-chain and the decision is recorded.

Kept on its own chain (default chainId `31338`, RPC `:8546`) so the DKG knowledge layer
(`:8545`) stays uncluttered.

## API

| Method | Path | Body / Param | Result |
|---|---|---|---|
| POST | `/verify-and-record` | `{ proof, publicSignals }` | on-chain `verifyProof`; if valid records the decision. `{ verified, outcome, txHash }`; `409` if already recorded |
| POST | `/record` | `{ stmtHash, outcome }` | records a decision directly; `409` if already recorded |
| GET | `/decision/:stmtHash` | — | `{ recorded: bool }` |
| GET | `/address` | — | `{ registry, verifier, chainId }` |
| GET | `/health` | — | liveness |

`stmtHash` is the BN254 field element (decimal string) at `publicSignals[1]`;
`outcome` is `publicSignals[0]`. `stmtHash` maps to a `bytes32` leaf on-chain.

## Test

```
npm install
npm test    # boots the chain, deploys both contracts, verifies a real proof fixture
```

The fixture `test/fixtures/sample-proof.json` is a real Groth16 proof; regenerate it from
the prover whenever the circuit / `circuit_final.zkey` changes (the embedded verifying key
in `contracts/Verifier.sol` must also be re-exported with
`snarkjs zkey export solidityverifier`).

## Run

```
docker build -t ehealth-evm .
docker run -p 8546:8546 -p 3010:3010 ehealth-evm
```
