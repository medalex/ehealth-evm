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

    event Proposed(uint256 indexed id, bytes32 indexed policyHash, address indexed proposer);
    event Voted(uint256 indexed id, address indexed voter, uint256 voteCount);
    event Approved(uint256 indexed id, bytes32 indexed policyHash);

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
}
