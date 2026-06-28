// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title DecisionRegistry
/// @notice Immutable on-chain registry of prescription acceptance decisions.
///         Each prescription proof carries a unique stmtHash; the registry records the
///         (stmtHash, outcome) pair exactly once and emits an event, giving an
///         append-only, tamper-evident audit trail (paper R9) and on-chain replay
///         protection (a stmtHash cannot be recorded twice).
contract DecisionRegistry {
    struct Decision {
        bool exists;
        bool outcome;
        uint256 timestamp;
        address verifier;
    }

    mapping(bytes32 => Decision) public decisions;

    event DecisionRecorded(
        bytes32 indexed stmtHash,
        bool outcome,
        address indexed verifier,
        uint256 timestamp
    );

    /// @notice Record a prescription decision. Reverts if the stmtHash was already
    ///         recorded — preventing replay of the same proof.
    function record(bytes32 stmtHash, bool outcome) external {
        require(!decisions[stmtHash].exists, "DecisionRegistry: stmtHash already recorded");
        decisions[stmtHash] = Decision(true, outcome, block.timestamp, msg.sender);
        emit DecisionRecorded(stmtHash, outcome, msg.sender, block.timestamp);
    }

    /// @notice Whether a decision for this stmtHash has been recorded.
    function isRecorded(bytes32 stmtHash) external view returns (bool) {
        return decisions[stmtHash].exists;
    }
}
