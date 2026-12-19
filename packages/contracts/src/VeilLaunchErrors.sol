// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title VeilLaunchErrors
/// @notice Central custom-error library for the VeilLaunch protocol.
library VeilLaunchErrors {
    /// TradeModule: trader has no spent nullifier for the campaign.
    error NotVerified();
    /// Campaign does not exist.
    error CampaignNotFound(uint256 campaignId);
    /// Campaign is paused.
    error CampaignPaused(uint256 campaignId);
    /// Campaign has not started yet.
    error CampaignNotStarted(uint256 campaignId, uint64 start);
    /// Campaign has ended.
    error CampaignEnded(uint256 campaignId, uint64 end);
    /// Merkle root does not match the stored campaign root.
    error RootMismatch(uint256 campaignId);
    /// ZK proof failed verification.
    error InvalidProof(uint256 campaignId);
    /// Nullifier was already consumed (double spend / replay).
    error NullifierAlreadySpent(bytes32 nullifier);
    /// Caller is not the campaign owner.
    error NotCampaignOwner(uint256 campaignId, address caller);
    /// Caller is not authorized for the operation.
    error NotAuthorized(address caller);
    /// Module was already initialized.
    error AlreadyInitialized();
    /// Invalid campaign parameters.
    error InvalidCampaign(string reason);
    /// Verifier address is zero or unusable.
    error InvalidVerifier(address verifier);
    /// Trader already participated in the campaign.
    error AlreadyVerified(address trader, uint256 campaignId);
    /// Zero address argument.
    error ZeroAddress(string what);
    /// NullifierRegistry was never authorized to consume.
    error NullifierRegistryNotAuthorized();
}
