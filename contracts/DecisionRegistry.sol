// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title DecisionRegistry
/// @notice Immutable on-chain registry of prescription acceptance decisions.
///         Each prescription proof carries a unique stmtHash; the registry records the
///         (stmtHash, outcome) pair exactly once and emits an event, giving an
///         append-only, tamper-evident audit trail (paper R9) and on-chain replay
///         protection (a stmtHash cannot be recorded twice).
///
///         The registry does not judge proofs — it only stores what the AcceptanceGate has
///         already accepted, and it accepts writes from no one else. Splitting the two means
///         no single actor both decides validity and controls the log.
contract DecisionRegistry {
    struct Decision {
        bool exists;
        bool outcome;
        uint256 timestamp;
        address verifier;
        bytes32 governanceVectorHash;
    }

    mapping(bytes32 => Decision) public decisions;

    /// @notice The only address permitted to call record(). Set once at construction.
    address public immutable gate;

    /// @dev governanceVectorHash is the governance state in force when the decision was
    ///      recorded. Without it a past decision cannot be re-verified: the DAO overwrites
    ///      governanceVectorHash on every update, so "which rules was this accepted under?"
    ///      would be unanswerable. An auditor reads the event, recovers the version from the
    ///      matching GovernanceVectorUpdated log, and re-checks the public vector against it.
    event DecisionRecorded(
        bytes32 indexed stmtHash,
        bool outcome,
        bytes32 governanceVectorHash
    );

    constructor(address _gate) {
        require(_gate != address(0), "DecisionRegistry: zero address");
        gate = _gate;
    }

    /// @notice Record a proof-backed decision. Callable ONLY by the AcceptanceGate, so the
    ///         public-input checks cannot be bypassed by writing here directly.
    ///         Reverts if the stmtHash was already recorded — preventing replay.
    function record(bytes32 stmtHash, bool outcome, bytes32 governanceVectorHash) external {
        require(msg.sender == gate, "DecisionRegistry: caller is not the acceptance gate");
        require(!decisions[stmtHash].exists, "DecisionRegistry: stmtHash already recorded");
        decisions[stmtHash] = Decision(true, outcome, block.timestamp, msg.sender, governanceVectorHash);
        emit DecisionRecorded(stmtHash, outcome, governanceVectorHash);
    }

    /// @notice Whether a decision for this stmtHash has been recorded.
    function isRecorded(bytes32 stmtHash) external view returns (bool) {
        return decisions[stmtHash].exists;
    }
}
