// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {VeilLaunchErrors} from "./VeilLaunchErrors.sol";
import {VeilLaunchRegistry} from "./VeilLaunchRegistry.sol";
import {NullifierRegistry} from "./NullifierRegistry.sol";
import {IVerifier} from "./zk/IVerifier.sol";

/// @title VeilLaunchVerifier
/// @notice Entry point for ZK whitelist proofs. Validates a proof's public inputs
///         (campaignId, merkleRoot, nullifier) against campaign state, delegates to the
///         UltraHonk verifier, then atomically consumes the nullifier.
/// @dev The UltraVerifier address is injected in the constructor so it can be swapped when the
///      real UltraHonk verifier lands at src/zk/UltraVerifier.sol.
contract VeilLaunchVerifier {
    VeilLaunchRegistry public immutable registry;
    NullifierRegistry public immutable nullifierRegistry;
    IVerifier public verifier;

    event ProofVerified(uint256 indexed campaignId, address indexed participant, bytes32 indexed nullifier, address caller);

    /// @param registry_ The campaign registry.
    /// @param nullifierRegistry_ The global nullifier registry (this contract becomes its authorized caller).
    /// @param verifier_ UltraHonk verifier (may be a stub in dev; swappable via setVerifier).
    constructor(address registry_, address nullifierRegistry_, address verifier_) {
        if (registry_ == address(0)) revert VeilLaunchErrors.ZeroAddress("registry");
        if (nullifierRegistry_ == address(0)) revert VeilLaunchErrors.ZeroAddress("nullifierRegistry");
        if (verifier_ == address(0)) revert VeilLaunchErrors.InvalidVerifier(verifier_);
        registry = VeilLaunchRegistry(registry_);
        nullifierRegistry = NullifierRegistry(nullifierRegistry_);
        verifier = IVerifier(verifier_);
    }

    /// @notice Replace the underlying UltraHonk verifier (deployer/admin only).
    function setVerifier(address newVerifier) external {
        if (msg.sender != address(this)) revert VeilLaunchErrors.NotAuthorized(msg.sender);
        if (newVerifier == address(0)) revert VeilLaunchErrors.InvalidVerifier(newVerifier);
        verifier = IVerifier(newVerifier);
    }

    /// @notice Verify a whitelist proof and consume its nullifier.
    /// @dev Public inputs (Noir order): [campaignId, merkle_root, nullifier].
    /// @param campaignId Target campaign.
    /// @param root Merkle root used in the proof (must equal the stored campaign root).
    /// @param nullifier Nullifier revealed in the proof.
    /// @param proof Serialized UltraHonk proof bytes.
    /// @param participant Address the proof attests to (recorded in the event; downstream
    ///        modules/adapters key their `verified` maps on it).
    function verifyProof(
        uint256 campaignId,
        bytes32 root,
        bytes32 nullifier,
        bytes calldata proof,
        address participant
    ) external {
        VeilLaunchRegistry.Campaign memory c = registry.getCampaign(campaignId); // reverts CampaignNotFound

        if (c.paused) revert VeilLaunchErrors.CampaignPaused(campaignId);
        if (block.timestamp < c.start) revert VeilLaunchErrors.CampaignNotStarted(campaignId, c.start);
        if (block.timestamp > c.end) revert VeilLaunchErrors.CampaignEnded(campaignId, c.end);
        if (root != c.merkleRoot) revert VeilLaunchErrors.RootMismatch(campaignId);

        bytes32[] memory publicInputs = new bytes32[](3);
        publicInputs[0] = bytes32(campaignId);
        publicInputs[1] = root;
        publicInputs[2] = nullifier;

        if (!verifier.verify(proof, publicInputs)) {
            revert VeilLaunchErrors.InvalidProof(campaignId);
        }

        // Atomic nullifier consumption: reverts NullifierAlreadySpent on replay.
        nullifierRegistry.consume(nullifier, campaignId);

        emit ProofVerified(campaignId, participant, nullifier, msg.sender);
    }
}
