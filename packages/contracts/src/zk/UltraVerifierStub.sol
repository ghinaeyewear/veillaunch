// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IVerifier} from "./IVerifier.sol";

/// @title UltraVerifierStub
/// @notice ⚠️ NOT PRODUCTION ⚠️ Development placeholder for the Noir/Barretenberg UltraHonk
///         verifier. It accepts any proof whose first 32 bytes equal keccak256("veillaunch-dev"),
///         ignoring public inputs entirely. Used ONLY for deterministic local tests.
/// @dev A real UltraHonk verifier contract will replace this at src/zk/UltraVerifier.sol and be
///      wired in through VeilLaunchVerifier's constructor / OpenFourAdapter's admin setter.
contract UltraVerifierStub is IVerifier {
    bytes32 public constant DEV_MAGIC = keccak256("veillaunch-dev");

    function verify(bytes calldata proof, bytes32[] calldata /*publicInputs*/) external pure override returns (bool) {
        if (proof.length < 32) return false;
        return bytes32(proof[:32]) == DEV_MAGIC;
    }
}
