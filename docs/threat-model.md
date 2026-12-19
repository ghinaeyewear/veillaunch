# Trust model & threat model — VeilLaunch MVP

## Actors
- **Campaign creator (issuer):** builds the whitelist, holds plaintext addresses, computes Poseidon2 commitments and the Merkle root, publishes the root on VeilLaunchRegistry.
- **Participant:** holds an encrypted credential `{campaignId, secret, path_elements, path_indices, commitment}`. Generates proofs locally.
- **Contracts:** VeilLaunchRegistry (campaign state), VeilLaunchVerifier (proof verification + nullifier consumption), NullifierRegistry (replay prevention), OpenFourAdapter/TradeModule/CustomData (OpenFour integration).
- **Observers:** anyone reading BNB Chain public state.

## Threats & mitigations
| Threat | Mitigation |
|---|---|
| Double participation | Nullifier consumed atomically in verify tx; second consume reverts. |
| Forged membership proof | UltraHonk verification against campaign-published root; circuit guarantees commitment is a tree leaf. |
| Wallet deanonymization | Wallet address is never a public input; only (campaignId, root, nullifier) are public. |
| Root tampering | Root updates restricted to campaign owner; owner recorded at creation. |
| Unauthorized verification | Only VeilLaunchVerifier may consume nullifiers; verifier address swappable only by its admin. |
| Credential theft | Credentials stored/transferred only as AES-256-GCM encrypted JSON (PBKDF2, 310k iters); never plaintext localStorage. |
| Secret leakage to backend | No backend receives secret or witness; proof generation is fully client-side. |
| Campaign expiry abuse | Verifier enforces start/end window and paused flag per verification. |

## Remaining limitations (MVP scope)
- **Issuer is trusted for membership correctness:** a malicious issuer can include anyone or publish the wrong tree. Privacy protects participants from third parties, not from the issuer.
- **Enrollment binding:** the ZK proof proves tree membership, not live possession of the originally registered wallet. Binding happens at enrollment (signed challenge); the protocol cannot distinguish credential sharing after issuance.
- **Nullifier linkability:** the same secret + campaign always yields the same nullifier, so replays *of the same credential* are linkable across observers watching the mempool/chain. Cross-campaign linkability depends on secret reuse by the user.
- **Trade authorization is consultative:** OpenFour TradeModule is view-only by protocol design; VeilLaunch can reject unverified traders but cannot itself authorize trades. Nullifier consumption happens through VeilLaunchVerifier/Adapter, not the TradeModule.
- **On-chain actions remain public:** verifying a proof, claiming, and trading are visible transactions; VeilLaunch hides *membership*, not *participation activity*.
