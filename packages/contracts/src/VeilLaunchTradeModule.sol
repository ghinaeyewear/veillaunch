// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from "./utils/Initializable.sol";
import {IOpenFourTradeModule} from "openfour/interfaces/IOpenFourTradeModule.sol";
import {IOpenFourModuleSchema} from "openfour/interfaces/IOpenFourModuleSchema.sol";
import {OpenFourTypes, ParamDescriptor, ModuleEncodeSchema} from "openfour/libraries/OpenFourTypes.sol";
import {VeilLaunchErrors} from "./VeilLaunchErrors.sol";

/// @title IVeilLaunchEligibility
/// @notice Minimal view source injected into VeilLaunchTradeModule at init time
///         (implemented by OpenFourAdapter). It exposes the campaign the module guards
///         and whether a trader's nullifier for that campaign has been spent (verified).
interface IVeilLaunchEligibility {
    /// @notice Campaign id this eligibility source is bound to.
    function campaignId() external view returns (uint256);
    /// @notice True when `trader`'s nullifier for the campaign has been consumed
    ///         (i.e. the trader proved Merkle membership via VeilLaunchVerifier).
    function isVerified(address trader) external view returns (bool);
}

/// @title VeilLaunchTradeModule
/// @notice OpenFour trade module that gates trades behind VeilLaunch ZK whitelist verification.
/// @dev VIEW-ONLY semantics: `evaluate` never writes state. Hard rejection is signalled by
///      `allowed = false` with `revertData = abi.encodeWithSelector(VeilLaunchErrors.NotVerified.selector)`.
///      Nullifier consumption itself happens out-of-band via VeilLaunchVerifier / OpenFourAdapter —
///      the module only reads eligibility (see OpenFour integration limitations in README).
contract VeilLaunchTradeModule is Initializable, IOpenFourTradeModule, IOpenFourModuleSchema {
    address public boundToken;
    address public fourCore;
    IVeilLaunchEligibility public eligibility;
    uint256 public campaignId;
    bytes private _initParams;
    string private _moduleVersion;

    constructor() {
        _disableInitializers();
    }

    /// @param params ABI-encoded `abi.encode(address verifierOrAdapter)` implementing
    ///        IVeilLaunchEligibility.
    function init(address token, address fourCore_, bytes calldata params, string calldata moduleVersion_)
        external
        override
        initializer
    {
        require(fourCore_ != address(0), "VeilTrade: zero fourCore");
        if (params.length != 32) revert VeilLaunchErrors.InvalidCampaign("params must be abi.encode(address)");
        address src = abi.decode(params, (address));
        if (src == address(0)) revert VeilLaunchErrors.ZeroAddress("eligibility");
        boundToken = token;
        fourCore = fourCore_;
        eligibility = IVeilLaunchEligibility(src);
        campaignId = IVeilLaunchEligibility(src).campaignId();
        if (campaignId == 0) revert VeilLaunchErrors.InvalidCampaign("zero campaignId");
        _initParams = params;
        _moduleVersion = moduleVersion_;
    }

    function descriptor() external view override returns (bytes8 tagId, string memory tag, string memory version) {
        tag = "module.trade.veillaunch";
        return (bytes8(keccak256(bytes(tag))), tag, _moduleVersion);
    }

    /// @inheritdoc IOpenFourTradeModule
    function evaluate(OpenFourTypes.TradeContext calldata ctx)
        external
        view
        override
        returns (OpenFourTypes.TradeResult memory result)
    {
        require(fourCore != address(0), "VeilTrade: not initialized");
        require(ctx.token == boundToken, "VeilTrade: wrong token");

        // Campaign id from the injected eligibility source must match the one snapshotted at init.
        bool ok = eligibility.campaignId() == campaignId && eligibility.isVerified(ctx.trader);

        if (!ok) {
            return OpenFourTypes.TradeResult({
                allowed: false,
                minAmount: 0,
                maxAmount: 0,
                fees: new OpenFourTypes.FeeTier[](0),
                revertData: abi.encodeWithSelector(VeilLaunchErrors.NotVerified.selector)
            });
        }

        return OpenFourTypes.TradeResult({
            allowed: true,
            minAmount: 0,
            maxAmount: type(uint256).max,
            fees: new OpenFourTypes.FeeTier[](0),
            revertData: ""
        });
    }

    function moduleEncodeSchema() external pure override returns (ModuleEncodeSchema memory) {
        ParamDescriptor[] memory params = new ParamDescriptor[](1);
        params[0] = ParamDescriptor({
            name: "verifierOrAdapter",
            abiType: "address",
            decimals: 0,
            optional: false,
            title: "VeilLaunch eligibility source",
            defaultValue: "",
            hint: "OpenFourAdapter (or equivalent) exposing campaignId() and isVerified(trader)",
            minValue: "",
            maxValue: ""
        });
        return ModuleEncodeSchema("trade", 1, params);
    }

    function getInitParams() external view returns (bytes memory) {
        return _initParams;
    }
}
