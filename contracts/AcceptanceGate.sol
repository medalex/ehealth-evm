// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

interface IGroth16Verifier {
    function verifyProof(
        uint256[2] calldata a,
        uint256[2][2] calldata b,
        uint256[2] calldata c,
        uint256[23] calldata input
    ) external view returns (bool);
}

interface IGovernanceView {
    function governanceVectorHash() external view returns (bytes32);
    function isApprovedValidFor(uint256 duration) external view returns (bool);
}

interface IDecisionRegistry {
    function record(bytes32 stmtHash, bool outcome, bytes32 governanceVectorHash) external;
}

/**
 * @title AcceptanceGate
 * @notice The single on-chain entry point that decides whether a prescription proof is
 *         accepted, and the only address allowed to write to the DecisionRegistry.
 *
 * @dev A Groth16 pairing check proves "the circuit was satisfied FOR THESE public inputs".
 *      It says nothing about those inputs being the governed ones, and the prover supplies
 *      the roots. Enforcing that binding off-chain would make the node operator a trusted
 *      party — they would decide what counts as valid AND write the audit log, and anyone
 *      could bypass them by calling the registry directly. Both checks therefore live here:
 *
 *        CLASS A  the 16 governance-constant public inputs must hash to the DAO-committed
 *                 governanceVectorHash
 *        CLASS C  issuanceTime must sit within a bounded window of block.timestamp, and
 *                 validFor must be one of the DAO-approved durations
 *
 *      CLASS B (patientRecordRoot / labRecordRoot set membership) is deliberately NOT here:
 *      an on-chain root set costs a storage slot per patient and leaks the patient count.
 *      It stays in the node — a documented limitation of this design, not an oversight.
 *
 *      Each failure has its own revert reason, so a governance mismatch is distinguishable
 *      on-chain from a pairing failure.
 */
contract AcceptanceGate {
    // Public-signal indices (circuit declaration order, nPublic = 23).
    uint256 public constant N_PUBLIC = 23;
    uint256 private constant IDX_OUTCOME = 0;
    uint256 private constant IDX_STMT_HASH = 1;
    uint256 private constant IDX_ISSUANCE_TIME = 2;
    uint256 private constant IDX_VALID_FOR = 3;

    /// @notice Forward tolerance on issuanceTime: clock skew between the prescribing site
    ///         and this chain. Beyond it, the prescription is post-dated.
    uint256 public constant ISSUANCE_FUTURE_SKEW = 5 minutes;
    /// @notice Backward bound on issuanceTime. The pharmacy still enforces the real freshness
    ///         rule (now <= issuanceTime + validFor); this only refuses absurdly stale dates.
    uint256 public constant ISSUANCE_MAX_AGE = 90 days;

    IGroth16Verifier public immutable verifier;
    IGovernanceView public immutable governance;
    IDecisionRegistry public immutable registry;

    constructor(address _verifier, address _governance, address _registry) {
        require(_verifier != address(0) && _governance != address(0) && _registry != address(0), "gate: zero address");
        verifier = IGroth16Verifier(_verifier);
        governance = IGovernanceView(_governance);
        registry = IDecisionRegistry(_registry);
    }

    /// @notice The 16 governance-constant public inputs, in the committed index order:
    ///         [4] validCredentialRoot, [7..9] policyDrugIds, [10..12] maxDosages,
    ///         [13] contraindicationRoot, [15..16] labThreshold, [17..18] labRequiredOp,
    ///         [19..20] labAppliesToDrug, [21..22] labMetricIdPub.
    function governanceVectorOf(uint256[N_PUBLIC] calldata input)
        public pure returns (uint256[16] memory v)
    {
        v[0] = input[4];
        v[1] = input[7];  v[2] = input[8];   v[3] = input[9];
        v[4] = input[10]; v[5] = input[11];  v[6] = input[12];
        v[7] = input[13];
        v[8] = input[15]; v[9] = input[16];
        v[10] = input[17]; v[11] = input[18];
        v[12] = input[19]; v[13] = input[20];
        v[14] = input[21]; v[15] = input[22];
    }

    /// @dev CLASS A + CLASS C. Returns the governance hash in force, so the caller binds the
    ///      decision to the exact state it was accepted under.
    function _checkPublicInputs(uint256[N_PUBLIC] calldata input) internal view returns (bytes32 govHash) {
        // CLASS A — governance constants.
        govHash = governance.governanceVectorHash();
        require(govHash != bytes32(0), "gate: governance vector unset");
        require(keccak256(abi.encode(governanceVectorOf(input))) == govHash, "gate: governance vector mismatch");

        // CLASS C — per-prescription sanity.
        uint256 issuanceTime = input[IDX_ISSUANCE_TIME];
        require(issuanceTime <= block.timestamp + ISSUANCE_FUTURE_SKEW, "gate: issuanceTime in future");
        require(issuanceTime + ISSUANCE_MAX_AGE >= block.timestamp, "gate: issuanceTime too old");
        require(governance.isApprovedValidFor(input[IDX_VALID_FOR]), "gate: validFor not approved");
    }

    /// @notice Pre-flight the public-input checks without spending a transaction. Reverts
    ///         with the same reason the write path would.
    function previewChecks(uint256[N_PUBLIC] calldata input) external view returns (bytes32 govHash) {
        return _checkPublicInputs(input);
    }

    /// @notice Verify a prescription proof and record the decision. The only path that can
    ///         write to the registry.
    function verifyAndRecord(
        uint256[2] calldata a,
        uint256[2][2] calldata b,
        uint256[2] calldata c,
        uint256[N_PUBLIC] calldata input
    ) external returns (bytes32 stmtHash, bool outcome) {
        require(verifier.verifyProof(a, b, c, input), "gate: invalid proof");
        bytes32 govHash = _checkPublicInputs(input);

        stmtHash = bytes32(input[IDX_STMT_HASH]);
        outcome = input[IDX_OUTCOME] == 1;
        registry.record(stmtHash, outcome, govHash);
    }
}
