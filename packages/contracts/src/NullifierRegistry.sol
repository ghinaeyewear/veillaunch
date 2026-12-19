// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {VeilLaunchErrors} from "./VeilLaunchErrors.sol";

/// @title NullifierRegistry
/// @notice Global registry of consumed ZK nullifiers. Prevents double-spending of the
///         same whitelist membership across all campaigns and OpenFour tokens.
/// @dev Only the authorized caller (the VeilLaunchVerifier contract) may consume nullifiers.
contract NullifierRegistry {
    /// @notice nullifier => campaignId it was consumed for (0 = unspent).
    mapping(bytes32 => uint256) public nullifierCampaign;

    address public authorizedCaller;

    event AuthorizedCallerSet(address indexed oldCaller, address indexed newCaller);
    event NullifierSpent(uint256 indexed campaignId, bytes32 indexed nullifier, address indexed caller);

    error NotAuthorizedCaller(address caller);

    modifier onlyAuthorized() {
        if (msg.sender != authorizedCaller) {
            revert VeilLaunchErrors.NotAuthorized(msg.sender);
        }
        _;
    }

    constructor(address authorizedCaller_) {
        if (authorizedCaller_ == address(0)) revert VeilLaunchErrors.ZeroAddress("authorizedCaller");
        authorizedCaller = authorizedCaller_;
        emit AuthorizedCallerSet(address(0), authorizedCaller_);
    }

    /// @notice Update the only address allowed to consume nullifiers (deployer/admin).
    function setAuthorizedCaller(address newCaller) external {
        if (msg.sender != authorizedCaller) revert VeilLaunchErrors.NotAuthorized(msg.sender);
        if (newCaller == address(0)) revert VeilLaunchErrors.ZeroAddress("authorizedCaller");
        address old = authorizedCaller;
        authorizedCaller = newCaller;
        emit AuthorizedCallerSet(old, newCaller);
    }

    /// @notice Atomically consume a nullifier. Reverts on double spend.
    function consume(bytes32 nullifier, uint256 campaignId) external onlyAuthorized {
        if (nullifierCampaign[nullifier] != 0) {
            revert VeilLaunchErrors.NullifierAlreadySpent(nullifier);
        }
        nullifierCampaign[nullifier] = campaignId;
        emit NullifierSpent(campaignId, nullifier, msg.sender);
    }

    // ─── Views ────────────────────────────────────────────────────────────────

    function isSpent(bytes32 nullifier) external view returns (bool) {
        return nullifierCampaign[nullifier] != 0;
    }

    function campaignOf(bytes32 nullifier) external view returns (uint256) {
        return nullifierCampaign[nullifier];
    }
}
