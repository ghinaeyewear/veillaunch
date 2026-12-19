// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from "./utils/Initializable.sol";
import {IOpenFourCustomDataModule} from "openfour/interfaces/IOpenFourCustomDataModule.sol";
import {IOpenFourModuleSchema} from "openfour/interfaces/IOpenFourModuleSchema.sol";
import {OpenFourTypes, ParamDescriptor, ModuleEncodeSchema} from "openfour/libraries/OpenFourTypes.sol";
import {VeilLaunchErrors} from "./VeilLaunchErrors.sol";

/// @title VeilLaunchCustomData
/// @notice Per-token shared state module (BeaconProxy instance) for OpenFour tokens participating
///         in a VeilLaunch campaign. Records cumulative buys/sells per trader and keeps a
///         `verified` map marking traders who have proven Merkle membership via a ZK nullifier.
/// @dev WRITE ACCESS RESTRICTIONS:
///      - `afterHook` / `onMigrate` (buys/sells accumulation): ONLY `core` (OpenFourCore) may write.
///        So external adapters cannot write to the per-token instance.
///      - `setVerified`: ONLY the `authorizedAdapter` (an OpenFourAdapter that successfully
///        verified a proof) may write — this is not a write path available to arbitrary external
///        contracts.
///      Because OpenFourCore is the only writer of per-token instance state, external adapters
///      cannot write to it; therefore the standalone OpenFourAdapter keeps its OWN `verified`
///      mapping, and (when it is authorized) additionally mirrors the flag into this instance
///      via `setVerified`. OpenFourCore remains the only writer for trade-hook state.
contract VeilLaunchCustomData is Initializable, IOpenFourCustomDataModule, IOpenFourModuleSchema {
    address public token;
    address public core;
    string private _moduleVersion;

    /// @notice Adapter address allowed to write `verified` (set by the deployer).
    address public authorizedAdapter;

    /// @notice Cumulative executed token amount bought / sold per trader (written by core only).
    mapping(address => uint256) public bought;
    mapping(address => uint256) public sold;

    /// @notice Number of executed trades per trader (written by core only).
    mapping(address => uint256) public buyCount;
    mapping(address => uint256) public sellCount;

    /// @notice trader => verified via VeilLaunch ZK proof. Writable only by `authorizedAdapter`.
    mapping(address => bool) public verified;

    event VerifiedSet(address indexed trader, bool status, address indexed writer);
    event AuthorizedAdapterSet(address indexed oldAdapter, address indexed newAdapter);

    modifier onlyCore() {
        if (core == address(0) || msg.sender != core) revert VeilLaunchErrors.NotAuthorized(msg.sender);
        _;
    }

    modifier onlyAuthorizedAdapter() {
        if (msg.sender != authorizedAdapter) revert VeilLaunchErrors.NotAuthorized(msg.sender);
        _;
    }

    constructor() {
        _disableInitializers();
    }

    function init(address token_, address core_, bytes calldata params, string calldata moduleVersion_)
        external
        override
        initializer
    {
        require(token_ != address(0) && core_ != address(0), "VeilCustomData: zero address");
        token = token_;
        core = core_;
        _moduleVersion = moduleVersion_;
        // params: abi.encode(address authorizedAdapter) or empty for none.
        if (params.length > 0) {
            require(params.length == 32, "VeilCustomData: bad params");
            authorizedAdapter = abi.decode(params, (address));
            emit AuthorizedAdapterSet(address(0), authorizedAdapter);
        }
    }

    /// @notice Deployer/admin sets the adapter allowed to write `verified`.
    function setAuthorizedAdapter(address adapter) external {
        if (msg.sender != address(this)) revert VeilLaunchErrors.NotAuthorized(msg.sender);
        address old = authorizedAdapter;
        authorizedAdapter = adapter;
        emit AuthorizedAdapterSet(old, adapter);
    }

    // ─── IOpenFourCustomDataModule ────────────────────────────────────────────

    function descriptor() external view override returns (bytes8 tagId, string memory tag, string memory version) {
        tag = "module.data.veillaunch";
        return (bytes8(keccak256(bytes(tag))), tag, _moduleVersion);
    }

    /// @inheritdoc IOpenFourCustomDataModule
    /// @dev onlyCore: OpenFourCore is the sole writer of trade statistics.
    function afterHook(OpenFourTypes.TradeHookContext calldata ctx) external override onlyCore {
        if (ctx.isBuy) {
            bought[ctx.trader] += ctx.executedAmount;
            buyCount[ctx.trader] += 1;
        } else {
            sold[ctx.trader] += ctx.executedAmount;
            sellCount[ctx.trader] += 1;
        }
    }

    /// @inheritdoc IOpenFourCustomDataModule
    /// @dev onlyCore: OpenFourCore is the sole writer of migration state. No-op.
    function onMigrate(OpenFourTypes.MigrateHookContext calldata /*ctx*/) external override onlyCore {
        // no-op
    }

    /// @notice Marks a trader as VeilLaunch-verified. Only the authorized adapter.
    function setVerified(address trader, bool status) external onlyAuthorizedAdapter {
        verified[trader] = status;
        emit VerifiedSet(trader, status, msg.sender);
    }

    // ─── IOpenFourModuleSchema ────────────────────────────────────────────────

    function moduleEncodeSchema() external pure override returns (ModuleEncodeSchema memory) {
        ParamDescriptor[] memory params = new ParamDescriptor[](1);
        params[0] = ParamDescriptor({
            name: "authorizedAdapter",
            abiType: "address",
            decimals: 0,
            optional: true,
            title: "Authorized VeilLaunch adapter",
            defaultValue: "",
            hint: "Address allowed to write verified(trader); empty = none",
            minValue: "",
            maxValue: ""
        });
        return ModuleEncodeSchema("customData", 1, params);
    }
}
