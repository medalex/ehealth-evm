// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

/**
 * @title MinimalGovernance
 * @notice Minimal k-of-n DAO gate for governance-approved clinical policies (theory T).
 * @dev A fixed member allowlist proposes and votes on policy commitments. When a proposal
 *      reaches `threshold` unique member votes, its policy hash is marked approved and stored
 *      (see `isApproved`). Off-chain services (mfssia rx-governance) read `isApproved` before
 *      anchoring a policy in the DKG — realising the paper's "threshold voting, re-anchored on
 *      DKG" (§ governance) without tokens, delegation, or timelocks.
 *
 *      `policyHash` is an off-chain commitment to the canonical policy tuple, e.g.
 *      keccak256(abi.encodePacked(code, medicationCode, clinicalCondition, op, threshold)).
 */
contract MinimalGovernance {
    // ---- membership (fixed allowlist, k-of-n) ----
    mapping(address => bool) public isMember;
    uint256 public memberCount;
    uint256 public threshold; // votes required for approval (k)

    // ---- proposals ----
    struct Proposal {
        bytes32 policyHash;
        uint256 voteCount;
        bool approved;
        address proposer;
    }

    Proposal[] public proposals;
    mapping(uint256 => mapping(address => bool)) public hasVoted;

    // ---- stored result services read ----
    mapping(bytes32 => bool) public isApproved;

    // ---- committed governance vector (CLASS A public inputs) ----
    // The verifier pins every proof's governance-constant public inputs to this commitment.
    // Groth16 proves "the circuit was satisfied FOR THESE public inputs" — it says nothing
    // about the inputs being the governed ones, so without this a prover could supply its
    // own registry root and policy parameters and still produce a valid proof.
    uint256 public constant GOV_VECTOR_LEN = 16;
    bytes32 public governanceVectorHash;

    // ---- approved prescription validity windows (CLASS C) ----
    // The set of deltaMax values the DAO permits. Anything else lets a prover grant itself
    // an arbitrary window. Kept as mapping + list: O(1) for the gate, enumerable for audit.
    mapping(uint256 => bool) public isApprovedValidFor;
    uint256[] private approvedValidFor;

    event Proposed(uint256 indexed id, bytes32 indexed policyHash, address indexed proposer);
    event Voted(uint256 indexed id, address indexed voter, uint256 voteCount);
    event Approved(uint256 indexed id, bytes32 indexed policyHash);
    // The full vector travels in the event, not just its hash: a decision's
    // DecisionRecorded carries the hash in force at the time, and an auditor must be able to
    // recover the actual governance state it commits to from the logs alone.
    event GovernanceVectorUpdated(bytes32 indexed hash, uint256[GOV_VECTOR_LEN] vector);
    event ApprovedValidForUpdated(bytes32 indexed hash, uint256[] durations);

    modifier onlyMember() {
        require(isMember[msg.sender], "not a DAO member");
        _;
    }

    /**
     * @param members Governance-approved voter addresses (co-authors / institutions).
     * @param _threshold Votes required to approve a policy (1 <= k <= n).
     */
    constructor(address[] memory members, uint256 _threshold) {
        require(members.length > 0, "no members");
        require(_threshold > 0 && _threshold <= members.length, "bad threshold");
        for (uint256 i = 0; i < members.length; i++) {
            address m = members[i];
            require(m != address(0), "zero member");
            require(!isMember[m], "duplicate member");
            isMember[m] = true;
        }
        memberCount = members.length;
        threshold = _threshold;
    }

    /// @notice Propose a policy commitment for approval. Returns the proposal id.
    function propose(bytes32 policyHash) external onlyMember returns (uint256 id) {
        require(policyHash != bytes32(0), "empty hash");
        require(!isApproved[policyHash], "already approved");
        id = proposals.length;
        proposals.push(Proposal({
            policyHash: policyHash,
            voteCount: 0,
            approved: false,
            proposer: msg.sender
        }));
        emit Proposed(id, policyHash, msg.sender);
    }

    /// @notice Cast one vote for a proposal. On reaching `threshold`, the policy is approved.
    function vote(uint256 id) external onlyMember {
        require(id < proposals.length, "no such proposal");
        Proposal storage p = proposals[id];
        require(!p.approved, "already approved");
        require(!hasVoted[id][msg.sender], "already voted");

        hasVoted[id][msg.sender] = true;
        p.voteCount += 1;
        emit Voted(id, msg.sender, p.voteCount);

        if (p.voteCount >= threshold) {
            p.approved = true;
            isApproved[p.policyHash] = true;
            emit Approved(id, p.policyHash);
        }
    }

    function proposalCount() external view returns (uint256) {
        return proposals.length;
    }

    // ---- governance vector ----

    /**
     * @notice Canonical commitment to the governance-constant public inputs, in circuit
     *         public-signal index order:
     *         [4] validCredentialRoot, [7..9] policyDrugIds, [10..12] maxDosages,
     *         [13] contraindicationRoot, [15..16] labThreshold, [17..18] labRequiredOp,
     *         [19..20] labAppliesToDrug, [21..22] labMetricIdPub.
     */
    function hashGovernanceVector(uint256[GOV_VECTOR_LEN] calldata v) public pure returns (bytes32) {
        return keccak256(abi.encode(v));
    }

    /**
     * @notice Activate a governance vector. Deliberately NOT owner-only: the vector must
     *         first clear the same k-of-n proposal/vote path as any other governance
     *         commitment, so this only publishes what the DAO has already approved.
     */
    function setGovernanceVector(uint256[GOV_VECTOR_LEN] calldata v) external onlyMember {
        bytes32 h = hashGovernanceVector(v);
        require(isApproved[h], "governance vector not DAO-approved");
        require(h != governanceVectorHash, "already active");
        governanceVectorHash = h;
        emit GovernanceVectorUpdated(h, v);
    }

    // ---- approved validity windows ----

    function hashValidForSet(uint256[] calldata durations) public pure returns (bytes32) {
        return keccak256(abi.encode(durations));
    }

    /// @notice Replace the approved validity-window set. Same k-of-n path as the governance
    ///         vector: the set must already be approved as a commitment before it can be
    ///         published here.
    function setApprovedValidFor(uint256[] calldata durations) external onlyMember {
        bytes32 h = hashValidForSet(durations);
        require(isApproved[h], "validFor set not DAO-approved");

        // Replace, don't merge: a window the DAO retired must stop being accepted.
        for (uint256 i = 0; i < approvedValidFor.length; i++) {
            isApprovedValidFor[approvedValidFor[i]] = false;
        }
        delete approvedValidFor;
        for (uint256 i = 0; i < durations.length; i++) {
            isApprovedValidFor[durations[i]] = true;
            approvedValidFor.push(durations[i]);
        }
        emit ApprovedValidForUpdated(h, durations);
    }

    function approvedValidForList() external view returns (uint256[] memory) {
        return approvedValidFor;
    }
}
