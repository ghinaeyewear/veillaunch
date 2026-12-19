// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title IVerifier
/// @notice Interface for a Noir/Barretenberg UltraHonk (UltraPlonk-compatible) on-chain verifier.
/// @dev The production verifier contract will live at src/zk/UltraVerifier.sol and be swapped
///      into VeilLaunchVerifier / OpenFourAdapter via their constructor / admin setters.
interface IVerifier {
    /// @notice Verify a ZK proof against a list of public inputs.
    /// @param proof The serialized proof bytes.
    /// @param publicInputs Public inputs (flattened, most-significant-first per Noir convention).
    /// @return valid True if the proof is valid for the given public inputs.
    function verify(bytes calldata proof, bytes32[] calldata publicInputs) external returns (bool);
}
