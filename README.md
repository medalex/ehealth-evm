# ehealth-evm

A dedicated local EVM node (separate from the DKG chain) that runs an **immutable
on-chain registry of prescription decisions** and exposes a thin HTTP API.

Each prescription proof carries a unique `stmtHash`. After the pharmacy verifies a
proof, it records `(stmtHash, outcome)` here. The contract:

- stores the decision on-chain and emits a `DecisionRecorded` event (append-only audit
  trail — paper **R9, immutable auditability**);
- rejects a `stmtHash` that was already recorded (**on-chain replay protection**).

Kept on its own chain (default chainId `31338`, RPC `:8546`) so the DKG knowledge layer
(`:8545`) stays uncluttered.

## API

| Method | Path | Body / Param | Result |
|---|---|---|---|
| POST | `/record` | `{ stmtHash, outcome }` | records on-chain; `409` if already recorded |
| GET | `/decision/:stmtHash` | — | `{ recorded: bool }` |
| GET | `/address` | — | `{ address, chainId }` |
| GET | `/health` | — | liveness |

`stmtHash` is the BN254 field element (decimal string) from the proof; it is mapped to a
`bytes32` leaf for on-chain storage.

## Run

```
docker build -t ehealth-evm .
docker run -p 8546:8546 -p 3010:3010 ehealth-evm
```
