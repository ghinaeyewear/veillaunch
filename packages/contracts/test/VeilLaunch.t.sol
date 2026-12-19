// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {VeilLaunchErrors} from "../src/VeilLaunchErrors.sol";
import {VeilLaunchRegistry} from "../src/VeilLaunchRegistry.sol";
import {NullifierRegistry} from "../src/NullifierRegistry.sol";
import {VeilLaunchVerifier} from "../src/VeilLaunchVerifier.sol";
import {VeilLaunchTradeModule, IVeilLaunchEligibility} from "../src/VeilLaunchTradeModule.sol";
import {VeilLaunchCustomData} from "../src/VeilLaunchCustomData.sol";
import {OpenFourAdapter} from "../src/OpenFourAdapter.sol";
import {IVerifier} from "../src/zk/IVerifier.sol";
import {UltraVerifierStub} from "../src/zk/UltraVerifierStub.sol";
import {Initializable} from "../src/utils/Initializable.sol";
import {OpenFourTypes} from "openfour/libraries/OpenFourTypes.sol";

contract MinimalProxy {
    address internal immutable _impl;

    constructor(address impl, bytes memory initCalldata) {
        _impl = impl;
        if (initCalldata.length > 0) {
            (bool ok,) = impl.delegatecall(initCalldata);
            require(ok, "proxy init failed");
        }
    }

    fallback() external payable {
        address target = _impl;
        assembly ("memory-safe") {
            calldatacopy(0, 0, calldatasize())
            let result := delegatecall(gas(), target, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            switch result
            case 0 { revert(0, returndatasize()) }
            default { return(0, returndatasize()) }
        }
    }

    receive() external payable {}
}

contract Reverter {
    function bubble(bytes memory revertData) external pure {
        OpenFourTypes.TradeResult memory t =
            OpenFourTypes.TradeResult(false, 0, 0, new OpenFourTypes.FeeTier[](0), revertData);
        OpenFourTypes.revertIfDisallowed(t);
    }
}

contract MockVerifier is IVerifier {
    bool public valid = true;
    uint256 public calls;

    function setValid(bool v) external {
        valid = v;
    }

    function verify(bytes calldata, bytes32[] calldata) external returns (bool) {
        calls++;
        return valid;
    }
}

contract VeilLaunchTest is Test {
    VeilLaunchRegistry internal registry;
    NullifierRegistry internal nullifiers;
    VeilLaunchVerifier internal verifier;
    MockVerifier internal mockVerifier;
    OpenFourAdapter internal adapter;
    VeilLaunchTradeModule internal tradeModule;
    VeilLaunchCustomData internal customData;

    address internal owner = makeAddr("campaignOwner");
    address internal trader = makeAddr("trader");
    address internal other = makeAddr("other");
    address internal deployer = makeAddr("deployer");

    bytes32 internal constant ROOT = keccak256("merkle-root");
    bytes32 internal constant NULLIFIER = keccak256("nullifier-1");
    bytes internal constant PROOF = hex"1234";

    uint256 internal campaignId;
    uint64 internal start;
    uint64 internal end;

    function setUp() public {
        vm.warp(1_000_000);
    }

    /// Full happy-path wiring: nullifier registry authorized to verifier, campaign created.
    function _verifierDeployed() internal {
        registry = new VeilLaunchRegistry();
        mockVerifier = new MockVerifier();
        // Authorized caller starts as this test contract so it can re-point the registry.
        nullifiers = new NullifierRegistry(address(this));
        verifier = new VeilLaunchVerifier(address(registry), address(nullifiers), address(mockVerifier));
        nullifiers.setAuthorizedCaller(address(verifier));
        start = uint64(block.timestamp);
        end = start + 10 days;
        campaignId = registry.createCampaign(owner, ROOT, start, end, "Test Campaign");
        adapter = new OpenFourAdapter(address(registry), address(verifier), address(nullifiers), campaignId);
        adapter.linkCampaign(campaignId, address(0xA11CE));
    }

    // ─── Verifier ─────────────────────────────────────────────────────────────

    function test_valid_proof_path() public {
        _verifierDeployed();
        vm.prank(other);
        vm.expectEmit(true, true, true, true, address(verifier));
        emit VeilLaunchVerifier.ProofVerified(campaignId, trader, NULLIFIER, other);
        verifier.verifyProof(campaignId, ROOT, NULLIFIER, PROOF, trader);
        assertTrue(nullifiers.isSpent(NULLIFIER));
        assertEq(nullifiers.campaignOf(NULLIFIER), campaignId);
    }

    function test_adapter_marks_verified_and_rejects_unknown_campaign() public {
        _verifierDeployed();
        vm.prank(other);
        adapter.verifyProof(campaignId, ROOT, NULLIFIER, PROOF, trader);
        assertTrue(adapter.isVerified(trader));
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.InvalidCampaign.selector, "campaign mismatch"));
        adapter.verifyProof(campaignId + 1, ROOT, keccak256("nf3"), PROOF, other);
    }

    function test_invalid_proof_reverts() public {
        _verifierDeployed();
        mockVerifier.setValid(false);
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.InvalidProof.selector, campaignId));
        verifier.verifyProof(campaignId, ROOT, NULLIFIER, PROOF, trader);
    }

    function test_replayed_nullifier_reverts() public {
        _verifierDeployed();
        vm.prank(other);
        verifier.verifyProof(campaignId, ROOT, NULLIFIER, PROOF, trader);
        // Same nullifier, different participant — replay must revert.
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.NullifierAlreadySpent.selector, NULLIFIER));
        verifier.verifyProof(campaignId, ROOT, NULLIFIER, PROOF, other);
    }

    function test_duplicate_participation_reverts() public {
        _verifierDeployed();
        vm.prank(other);
        adapter.verifyProof(campaignId, ROOT, NULLIFIER, PROOF, trader);
        bytes32 nf2 = keccak256("nullifier-2");
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.AlreadyVerified.selector, trader, campaignId));
        adapter.verifyProof(campaignId, ROOT, nf2, PROOF, trader);
    }

    function test_expired_campaign_reverts() public {
        _verifierDeployed();
        vm.warp(end + 1);
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.CampaignEnded.selector, campaignId, end));
        verifier.verifyProof(campaignId, ROOT, NULLIFIER, PROOF, trader);
    }

    function test_not_started_campaign_reverts() public {
        _verifierDeployed();
        vm.warp(start - 1);
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.CampaignNotStarted.selector, campaignId, start));
        verifier.verifyProof(campaignId, ROOT, NULLIFIER, PROOF, trader);
    }

    function test_paused_campaign_reverts() public {
        _verifierDeployed();
        vm.prank(owner);
        registry.pause(campaignId);
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.CampaignPaused.selector, campaignId));
        verifier.verifyProof(campaignId, ROOT, NULLIFIER, PROOF, trader);
    }

    function test_wrong_root_reverts() public {
        _verifierDeployed();
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.RootMismatch.selector, campaignId));
        verifier.verifyProof(campaignId, keccak256("bad-root"), NULLIFIER, PROOF, trader);
    }

    function test_invalid_verifier_address_reverts() public {
        registry = new VeilLaunchRegistry();
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.InvalidVerifier.selector, address(0)));
        new VeilLaunchVerifier(address(registry), address(1), address(0));
    }

    // ─── Registry access control ──────────────────────────────────────────────

    function test_registry_update_root_only_owner() public {
        _verifierDeployed();
        vm.prank(other);
        vm.expectRevert(
            abi.encodeWithSelector(VeilLaunchErrors.NotCampaignOwner.selector, campaignId, other)
        );
        registry.updateRoot(campaignId, keccak256("x"));
        vm.prank(owner);
        registry.updateRoot(campaignId, keccak256("new-root"));
        assertEq(registry.campaignRoot(campaignId), keccak256("new-root"));
    }

    function test_registry_pause_only_owner() public {
        _verifierDeployed();
        vm.prank(other);
        vm.expectRevert(
            abi.encodeWithSelector(VeilLaunchErrors.NotCampaignOwner.selector, campaignId, other)
        );
        registry.pause(campaignId);
        vm.prank(owner);
        registry.pause(campaignId);
        assertTrue(registry.isPaused(campaignId));
        vm.prank(owner);
        registry.unpause(campaignId);
        assertFalse(registry.isPaused(campaignId));
    }

    function test_registry_unknown_campaign_reverts() public {
        _verifierDeployed();
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.CampaignNotFound.selector, 999));
        registry.getCampaign(999);
    }

    function test_registry_create_rejects_bad_params() public {
        VeilLaunchRegistry r = new VeilLaunchRegistry();
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.ZeroAddress.selector, "owner"));
        r.createCampaign(address(0), ROOT, 1, 2, "x");
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.InvalidCampaign.selector, "end before start"));
        r.createCampaign(owner, ROOT, 10, 10, "x");
    }

    // ─── NullifierRegistry access control ─────────────────────────────────────

    function test_nullifier_consume_only_authorized() public {
        _verifierDeployed();
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.NotAuthorized.selector, other));
        nullifiers.consume(NULLIFIER, campaignId);
        assertTrue(!nullifiers.isSpent(NULLIFIER));
    }

    // ─── TradeModule ──────────────────────────────────────────────────────────

    function test_trade_module_allows_verified_trader() public {
        _verifierDeployed();
        tradeModule = VeilLaunchTradeModule(
            address(new MinimalProxy(
                address(new VeilLaunchTradeModule()),
                abi.encodeCall(VeilLaunchTradeModule.init, (address(0xA11CE), makeAddr("core"), abi.encode(address(adapter)), "1.0.0"))
            ))
        );
        vm.prank(other);
        adapter.verifyProof(campaignId, ROOT, NULLIFIER, PROOF, trader);

        OpenFourTypes.TradeContext memory ctx = _tradeCtx(trader);
        OpenFourTypes.TradeResult memory res = tradeModule.evaluate(ctx);
        assertTrue(res.allowed);
    }

    function test_trade_module_rejects_unverified_trader() public {
        _verifierDeployed();
        tradeModule = VeilLaunchTradeModule(
            address(new MinimalProxy(
                address(new VeilLaunchTradeModule()),
                abi.encodeCall(VeilLaunchTradeModule.init, (address(0xA11CE), makeAddr("core"), abi.encode(address(adapter)), "1.0.0"))
            ))
        );
        OpenFourTypes.TradeContext memory ctx = _tradeCtx(trader);
        OpenFourTypes.TradeResult memory res = tradeModule.evaluate(ctx);
        assertFalse(res.allowed);
        assertEq(
            res.revertData,
            abi.encodeWithSelector(VeilLaunchErrors.NotVerified.selector)
        );
        // The payload bubbles up verbatim via OpenFourTypes.revertIfDisallowed (external subcall).
        Reverter rv = new Reverter();
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.NotVerified.selector));
        rv.bubble(res.revertData);
    }

    function test_trade_module_init_twice_reverts() public {
        _verifierDeployed();
        tradeModule = VeilLaunchTradeModule(
            address(new MinimalProxy(
                address(new VeilLaunchTradeModule()),
                abi.encodeCall(VeilLaunchTradeModule.init, (makeAddr("t"), makeAddr("core"), abi.encode(address(adapter)), "1.0.0"))
            ))
        );
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        tradeModule.init(makeAddr("t2"), makeAddr("core"), abi.encode(address(adapter)), "1.0.0");
    }

    function test_trade_module_view_only_semantics() public {
        _verifierDeployed();
        tradeModule = VeilLaunchTradeModule(
            address(new MinimalProxy(
                address(new VeilLaunchTradeModule()),
                abi.encodeCall(VeilLaunchTradeModule.init, (address(0xA11CE), makeAddr("core"), abi.encode(address(adapter)), "1.0.0"))
            ))
        );
        // evaluate is declared `view`, so Solidity enforces no state writes at compile time;
        // calling it from a non-pranked context must succeed without any authorization state.
        OpenFourTypes.TradeContext memory ctx = _tradeCtx(makeAddr("randomTrader"));
        OpenFourTypes.TradeResult memory res = tradeModule.evaluate(ctx);
        assertFalse(res.allowed);
        assertEq(res.revertData, abi.encodeWithSelector(VeilLaunchErrors.NotVerified.selector));
    }

    // ─── CustomData ───────────────────────────────────────────────────────────

    function test_custom_data_after_hook_only_core() public {
        _verifierDeployed();
        address core = makeAddr("core");
        customData = VeilLaunchCustomData(
            address(new MinimalProxy(
                address(new VeilLaunchCustomData()),
                abi.encodeCall(VeilLaunchCustomData.init, (address(0xA11CE), core, abi.encode(address(adapter)), "1.0.0"))
            ))
        );

        OpenFourTypes.TradeHookContext memory ctx;
        ctx.trader = trader;
        ctx.executedAmount = 100;
        ctx.isBuy = true;
        // Non-core call reverts.
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.NotAuthorized.selector, other));
        customData.afterHook(ctx);
        // Core call records stats.
        vm.prank(core);
        customData.afterHook(ctx);
        assertEq(customData.bought(trader), 100);
        assertEq(customData.buyCount(trader), 1);
    }

    function test_custom_data_on_migrate_only_core() public {
        _verifierDeployed();
        address core = makeAddr("core");
        customData = VeilLaunchCustomData(
            address(new MinimalProxy(
                address(new VeilLaunchCustomData()),
                abi.encodeCall(VeilLaunchCustomData.init, (address(0xA11CE), core, "", "1.0.0"))
            ))
        );
        OpenFourTypes.MigrateHookContext memory ctx;
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.NotAuthorized.selector, other));
        customData.onMigrate(ctx);
        vm.prank(core);
        customData.onMigrate(ctx); // no-op success
    }

    function test_custom_data_verified_only_by_authorized_adapter() public {
        _verifierDeployed();
        address core = makeAddr("core");
        customData = VeilLaunchCustomData(
            address(new MinimalProxy(
                address(new VeilLaunchCustomData()),
                abi.encodeCall(VeilLaunchCustomData.init, (address(0xA11CE), core, abi.encode(address(adapter)), "1.0.0"))
            ))
        );

        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.NotAuthorized.selector, other));
        customData.setVerified(trader, true);

        // Authorized adapter can write.
        adapter.setCustomData(address(customData));
        vm.prank(other);
        adapter.verifyProof(campaignId, ROOT, NULLIFIER, PROOF, trader);
        assertTrue(customData.verified(trader));
    }

    // ─── Adapter admin ────────────────────────────────────────────────────────

    function test_adapter_admin_guarded() public {
        _verifierDeployed();
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.NotAuthorized.selector, other));
        adapter.linkCampaign(campaignId, makeAddr("tok"));
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(VeilLaunchErrors.NotAuthorized.selector, other));
        adapter.setCustomData(address(customData));
    }

    function test_stub_verifier_magic() public {
        UltraVerifierStub stub = new UltraVerifierStub();
        assertEq(stub.DEV_MAGIC(), keccak256(bytes("veillaunch-dev")));
        bytes32[] memory noInputs = new bytes32[](0);
        assertTrue(stub.verify(bytes.concat(bytes32(keccak256(bytes("veillaunch-dev"))), hex"00"), noInputs));
        assertFalse(stub.verify(hex"deadbeef", noInputs));
    }

    address internal constant OF_TOKEN = address(0xA11CE);

    function _tradeCtx(address trader_) internal view returns (OpenFourTypes.TradeContext memory ctx) {
        ctx.token = OF_TOKEN;
        ctx.trader = trader_;
        ctx.amount = 10 ether;
        ctx.isBuy = true;
        ctx.timestamp = block.timestamp;
        ctx.blockNumber = block.number;
    }
}
