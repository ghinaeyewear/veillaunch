// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {VeilLaunchErrors} from "./VeilLaunchErrors.sol";
import {VeilLaunchRegistry} from "./VeilLaunchRegistry.sol";
import {VeilLaunchVerifier} from "./VeilLaunchVerifier.sol";
import {NullifierRegistry} from "./NullifierRegistry.sol";
import {VeilLaunchCustomData} from "./VeilLaunchCustomData.sol";
import {IVeilLaunchEligibility} from "./VeilLaunchTradeModule.sol";

/// @title OpenFourAdapter
/// @notice Links a VeilLaunch campaign to an OpenFour token and performs ZK whitelist
///         verification on behalf of participants. On success it:
///           1. relies on VeilLaunchVerifier to consume the nullifier atomically,
///           2. marks the participant verified in its own standalone registry, and
///           3. if it is authorized, mirrors the flag into the token's VeilLaunchCustomData
///              instance (whose per-token trade state is otherwise written only by OpenFourCore).
/// @dev Also implements IVeilLaunchEligibility so it can be injected into VeilLaunchTradeModule
///      as a view-only eligibility source.
contract OpenFourAdapter is IVeilLaunchEligibility {
    VeilLaunchRegistry public immutable registry;
    VeilLaunchVerifier public immutable verifier;
    NullifierRegistry public immutable nullifierRegistry;

    /// @notice deployer/admin of this adapter.
    address public admin;

    /// @notice The single campaign this adapter serves (eligibility source for TradeModule).
    uint256 public immutable _campaignId;

    /// @notice campaignId => OpenFour token address it is bound to.
    mapping(uint256 => address) public campaignToken;

    /// @notice Standalone verified registry: trader => verified for the adapter's campaign.
    mapping(address => bool) public verified;

    /// @notice trader => nullifier consumed for their verification.
    mapping(address => bytes32) public traderNullifier;

    /// @notice Optional per-token CustomData instance to mirror verification into.
    address public customData;

    event CampaignLinked(uint256 indexed campaignId, address indexed openfourToken);
    event ParticipantVerified(uint256 indexed campaignId, address indexed trader, bytes32 nullifier);
    event AdminTransferred(address indexed oldAdmin, address indexed newAdmin);
    event CustomDataSet(address indexed oldCustomData, address indexed newCustomData);

    modifier onlyAdmin() {
        if (msg.sender != admin) revert VeilLaunchErrors.NotAuthorized(msg.sender);
        _;
    }

    constructor(address registry_, address verifier_, address nullifierRegistry_, uint256 campaignId_) {
        if (registry_ == address(0)) revert VeilLaunchErrors.ZeroAddress("registry");
        if (verifier_ == address(0)) revert VeilLaunchErrors.ZeroAddress("verifier");
        if (nullifierRegistry_ == address(0)) revert VeilLaunchErrors.ZeroAddress("nullifierRegistry");
        if (campaignId_ == 0) revert VeilLaunchErrors.InvalidCampaign("zero campaignId");
        registry = VeilLaunchRegistry(registry_);
        verifier = VeilLaunchVerifier(verifier_);
        nullifierRegistry = NullifierRegistry(nullifierRegistry_);
        _campaignId = campaignId_;
        admin = msg.sender;
        emit AdminTransferred(address(0), msg.sender);
    }

    function transferAdmin(address newAdmin) external onlyAdmin {
        if (newAdmin == address(0)) revert VeilLaunchErrors.ZeroAddress("admin");
        address old = admin;
        admin = newAdmin;
        emit AdminTransferred(old, newAdmin);
    }

    /// @notice Admin binds the campaign to an OpenFour token.
    function linkCampaign(uint256 campaignId, address openfourToken) external onlyAdmin {
        registry.getCampaign(campaignId); // reverts CampaignNotFound if invalid
        if (openfourToken == address(0)) revert VeilLaunchErrors.ZeroAddress("openfourToken");
        campaignToken[campaignId] = openfourToken;
        emit CampaignLinked(campaignId, openfourToken);
    }

    /// @notice Admin points this adapter at a VeilLaunchCustomData instance to mirror into.
    function setCustomData(address customData_) external onlyAdmin {
        address old = customData;
        customData = customData_;
        emit CustomDataSet(old, customData_);
    }

    /// @notice Verify a participant's ZK proof for the linked campaign.
    /// @dev The nullifier is consumed atomically by VeilLaunchVerifier (reverts on replay).
    ///      Duplicate participation by the same trader reverts with AlreadyVerified.
    function verifyProof(uint256 campaignId, bytes32 root, bytes32 nullifier, bytes calldata proof, address participant)
        external
    {
        if (campaignId != _campaignId) revert VeilLaunchErrors.InvalidCampaign("campaign mismatch");
        address token_ = campaignToken[campaignId];
        if (token_ == address(0)) revert VeilLaunchErrors.InvalidCampaign("campaign not linked");
        if (verified[participant]) revert VeilLaunchErrors.AlreadyVerified(participant, campaignId);

        // Reverts InvalidProof / CampaignPaused / window / RootMismatch / NullifierAlreadySpent.
        verifier.verifyProof(campaignId, root, nullifier, proof, participant);

        verified[participant] = true;
        traderNullifier[participant] = nullifier;
        emit ParticipantVerified(campaignId, participant, nullifier);

        // Mirror into the per-token CustomData instance when we are authorized to write there.
        if (customData != address(0)) {
            VeilLaunchCustomData cd = VeilLaunchCustomData(customData);
            if (cd.authorizedAdapter() == address(this)) {
                cd.setVerified(participant, true);
            }
        }
    }

    // ─── IVeilLaunchEligibility (view-only source for VeilLaunchTradeModule) ──

    function campaignId() external view returns (uint256) {
        return _campaignId;
    }

    function isVerified(address trader) external view returns (bool) {
        if (!verified[trader]) return false;
        // Defensive: the recorded nullifier must still be bound to the campaign (replay safety).
        return nullifierRegistry.campaignOf(traderNullifier[trader]) == _campaignId;
    }
}
