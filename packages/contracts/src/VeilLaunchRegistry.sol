// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {VeilLaunchErrors} from "./VeilLaunchErrors.sol";

/// @title VeilLaunchRegistry
/// @notice Registry of VeilLaunch campaigns (privacy whitelist campaigns for OpenFour tokens on BNB Chain).
///         Each campaign binds a Merkle root (of the whitelisted participant set), a time window and
///         an owner who exclusively controls pausing and root updates.
contract VeilLaunchRegistry {
    struct Campaign {
        address owner;       // campaign owner (can pause / update root)
        bytes32 merkleRoot;  // root of the whitelist Merkle tree
        uint64 start;        // campaign start timestamp
        uint64 end;          // campaign end timestamp
        string name;         // human readable campaign name
        bool paused;
    }

    uint256 public campaignCounter;

    /// @notice campaignId => Campaign (ids start at 1).
    mapping(uint256 => Campaign) public campaigns;

    event CampaignCreated(uint256 indexed campaignId, address indexed owner, bytes32 merkleRoot, uint64 start, uint64 end, string name);
    event CampaignRootUpdated(uint256 indexed campaignId, bytes32 oldRoot, bytes32 newRoot);
    event CampaignPaused(uint256 indexed campaignId);
    event CampaignUnpaused(uint256 indexed campaignId);

    modifier campaignExists(uint256 campaignId) {
        if (campaignId == 0 || campaignId > campaignCounter) {
            revert VeilLaunchErrors.CampaignNotFound(campaignId);
        }
        _;
    }

    modifier onlyCampaignOwner(uint256 campaignId) {
        if (campaigns[campaignId].owner != msg.sender) {
            revert VeilLaunchErrors.NotCampaignOwner(campaignId, msg.sender);
        }
        _;
    }

    /// @notice Creates a new campaign and returns its id (1-based counter).
    /// @param owner The campaign owner (exclusively controls pause and root updates).
    /// @param merkleRoot Root of the whitelist Merkle tree for this campaign.
    /// @param start Campaign start timestamp (must be before `end`).
    /// @param end Campaign end timestamp.
    /// @param name Human-readable campaign name.
    function createCampaign(address owner, bytes32 merkleRoot, uint64 start, uint64 end, string calldata name)
        external
        returns (uint256 campaignId)
    {
        if (owner == address(0)) revert VeilLaunchErrors.ZeroAddress("owner");
        if (end <= start) revert VeilLaunchErrors.InvalidCampaign("end before start");
        campaignId = ++campaignCounter;
        campaigns[campaignId] = Campaign({owner: owner, merkleRoot: merkleRoot, start: start, end: end, name: name, paused: false});
        emit CampaignCreated(campaignId, owner, merkleRoot, start, end, name);
    }

    /// @notice Updates the Merkle root of a campaign. Only the campaign owner.
    function updateRoot(uint256 campaignId, bytes32 newRoot)
        external
        campaignExists(campaignId)
        onlyCampaignOwner(campaignId)
    {
        bytes32 oldRoot = campaigns[campaignId].merkleRoot;
        campaigns[campaignId].merkleRoot = newRoot;
        emit CampaignRootUpdated(campaignId, oldRoot, newRoot);
    }

    /// @notice Pauses a campaign. Only the campaign owner.
    function pause(uint256 campaignId) external campaignExists(campaignId) onlyCampaignOwner(campaignId) {
        campaigns[campaignId].paused = true;
        emit CampaignPaused(campaignId);
    }

    /// @notice Unpauses a campaign. Only the campaign owner.
    function unpause(uint256 campaignId) external campaignExists(campaignId) onlyCampaignOwner(campaignId) {
        campaigns[campaignId].paused = false;
        emit CampaignUnpaused(campaignId);
    }

    // ─── View helpers ─────────────────────────────────────────────────────────

    function getCampaign(uint256 campaignId)
        external
        view
        campaignExists(campaignId)
        returns (Campaign memory)
    {
        return campaigns[campaignId];
    }

    function campaignOwner(uint256 campaignId) external view campaignExists(campaignId) returns (address) {
        return campaigns[campaignId].owner;
    }

    function campaignRoot(uint256 campaignId) external view campaignExists(campaignId) returns (bytes32) {
        return campaigns[campaignId].merkleRoot;
    }

    function isPaused(uint256 campaignId) external view campaignExists(campaignId) returns (bool) {
        return campaigns[campaignId].paused;
    }

    function isWithinWindow(uint256 campaignId, uint256 timestamp)
        external
        view
        campaignExists(campaignId)
        returns (bool)
    {
        Campaign memory c = campaigns[campaignId];
        return timestamp >= c.start && timestamp <= c.end;
    }
}
