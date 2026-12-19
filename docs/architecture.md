# Architecture

```
                  ┌──────────────────────────────┐
                  │ Campaign creator (issuer)    │
                  │ CSV whitelist → commitments  │
                  │ C = P2(VEIL_COMMIT, s, cId)  │
                  │ → Merkle root → publish      │
                  └──────────────┬───────────────┘
                                 │ createCampaign(root,...)
                                 ▼
┌─────────────────┐    ┌─────────────────────────┐    ┌──────────────────┐
│ Participant     │    │ VeilLaunchRegistry      │◄───│ NullifierRegistry│
│ credential      │───►│ (roots, owners, window, │    │ (only Verifier   │
│ (AES-GCM file)  │    │  pause)                 │    │  may consume)    │
└───────┬─────────┘    └────────────▲────────────┘    └────────▲─────────┘
        │ local Noir proof          │                          │
        ▼                           │ verifyProof()            │ consume
┌─────────────────┐                 │                          │
│ zk-client (bb)  │──proof──────────┴──► VeilLaunchVerifier ───┘
└─────────────────┘    pub: [campaignId, root, nullifier]
                                 │
                                 ▼
                     ┌─────────────────────────┐
                     │ OpenFourAdapter         │
                     │ verified[participant]   │
                     └───────────┬─────────────┘
                                 │ reads
                     ┌───────────▼─────────────┐
                     │ VeilLaunchTradeModule   │  view-only, IOpenFourTradeModule
                     │ evaluate(): NotVerified │
                     └───────────┬─────────────┘
                     ┌───────────▼─────────────┐
                     │ VeilLaunchCustomData    │  IOpenFourCustomDataModule
                     │ onlyCore writes         │
                     └─────────────────────────┘
```

## Circuit
- Private: `secret`, `path_elements[20]`, `path_indices[20]`
- Public: `campaign_id`, `root`, `nullifier`
- `C = poseidon2_permutation([VEIL_COMMIT, secret, campaignId, 0])[0]`
- `N = poseidon2_permutation([VEIL_NULL, secret, campaignId, 0])[0]`
- Distinct domain separators; depth-20 binary walk; no wallet address in public inputs.
- Noir 1.0 note: `std::hashes::poseidon2` permutation requires state size 4; TS side (`@aztec/foundation` Poseidon2, state-size-4, output[0]) matches bit-for-bit.

## Proof system
- Backend: Barretenberg 6.0.0, scheme `ultra_honk`, EVM-target VK.
- `packages/contracts/src/zk/UltraVerifier.sol` is the bb-generated verifier exposing `verify(bytes proof, bytes32[] publicInputs) returns (bool)`.
- **bb 6.0.0 finding:** bb-CLI (`-t evm`) proofs and bb.js-wasm proofs have identical VKs but the two verifier implementations do not cross-accept. zk-client therefore uses the local bb binary as primary and bb.js as documented fallback, tagging proofs with the producing backend.

## Modules
- `VeilLaunchVerifier` injects `IVerifier` via constructor (`setVerifier`, admin-gated) so the stub ↔ real verifier swap is one call.
- `VeilLaunchTradeModule` implements `IOpenFourTradeModule.evaluate` (view-only), eligibility via `IVeilLaunchEligibility {campaignId(), isVerified(trader)}` injected at init; rejections are ABI-encoded `VeilLaunchErrors.NotVerified` in `revertData` per the OpenFour `revertIfDisallowed` convention.
- `VeilLaunchCustomData` implements `IOpenFourCustomDataModule`; onlyCore writes; adapters keep their own verified mapping because Core-only writes cannot be delegated.
