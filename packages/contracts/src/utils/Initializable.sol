// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title Initializable
/// @notice Minimal local Initializable (same semantics as OpenZeppelin's) so the contracts
///         package has no external dependency.
abstract contract Initializable {
    /// @dev Storage position of the implementation (keccak256("eip1967.proxy.implementation") - 1).
    uint256 private constant _IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    uint8 private _initialized;
    bool private _initializing;

    event Initialized(uint8 version);

    error InvalidInitialization();

    modifier initializer() {
        bool isTopLevel = !_initializing;
        if (!isTopLevel || _initialized != 0) revert InvalidInitialization();
        _initialized = 1;
        _initializing = true;
        _;
        _initializing = false;
        emit Initialized(1);
    }

    /// @dev Prevents initializers on implementation (non-proxy) contracts.
    function _disableInitializers() internal {
        if (_initializing) revert InvalidInitialization();
        if (_initialized != 0) revert InvalidInitialization();
        _initialized = type(uint8).max;
        emit Initialized(type(uint8).max);
    }
}
