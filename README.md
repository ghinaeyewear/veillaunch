# VeilLaunch

> **Prove Eligibility. Keep Your Wallet Private.**
> Privacy-focused whitelist verification protocol as a module for OpenFour on BNB Chain.
> BNB Chain Privacy Hackathon — OpenFour Challenge MVP.

VeilLaunch lets a participant prove they are on a token-launch whitelist **without revealing their wallet address**, using a Noir zero-knowledge Merkle-membership proof (Poseidon2, depth 20, UltraHonk via Barretenberg) verified on-chain, with nullifiers preventing double participation.

## The proof flow

1. **Create campaign** — campaign owner publishes the Merkle root of Poseidon2 commitments `C = P([VEIL_COMMIT, secret, campaignId, 0])[0]`.
2. **Import credential** — participant receives an encrypted JSON credential `{campaignId, secret, path_elements, path_indices, commitment}` (AES-256-GCM, password-based). Secret never leaves the device; wallet address is never in any public input.
3. **Generate proof locally** — circuit proves the commitment is a leaf of the campaign tree and derives the nullifier `N = P([VEIL_NULL, secret, campaignId, 0])[0]`.
4. **Verify on-chain** — `VeilLaunchVerifier.verifyProof(campaignId, root, nullifier, proof, participant)` validates campaign state + root, runs the generated UltraHonk verifier, and atomically consumes the nullifier.
5. **Replay rejected** — a second proof with the same nullifier reverts (double-participation protection).

## Repository

```
veillaunch/
├── apps/web/            Next.js 14 dashboard (landing, creator, participant, campaign, developers)
├── packages/contracts/  Foundry: Registry, NullifierRegistry, Verifier, TradeModule, CustomData, Adapter + generated UltraHonk verifier
├── packages/circuits/   Noir circuit (depth-20 Poseidon2 membership + nullifier) + unit tests
├── packages/zk-client/  TS proof client (bb CLI primary, bb.js wasm fallback), commitment/nullifier/Poseidon2 helpers
├── packages/shared/     Merkle helpers, CSV parsing, credential schema + AES-GCM encrypt/decrypt
├── packages/openfour/   Vendored OpenFour interfaces/types (four-meme-community/openfour-docs)
└── scripts/ docs/
```

## Verification status (all commands were actually run)

- `nargo test` (packages/circuits): **6/6 pass** — valid member, non-member, wrong campaign, modified path, wrong indices.
- `nargo compile` + `bb prove` / `bb verify` (bb 6.0.0, ultra_honk, `-t evm`): proof verified locally.
- `forge test` (packages/contracts): **27/27 pass**, including `test/E2ERealProof.t.sol`:
  - the **real bb-generated proof verifies on the generated Solidity verifier**,
  - tampered proof is rejected,
  - full flow verify → nullifier consumed → replay reverted.
- `pnpm build` (apps/web): green; all 5 routes return 200.

## Quick start

```bash
pnpm install
pnpm --filter @veillaunch/contracts test    # forge test
cd packages/circuits && nargo test && nargo compile
pnpm --filter web dev                       # http://localhost:3000
```

### Deploy to BNB testnet (chain 97) — DEPLOYED ✅

| Contract | Address (BNB testnet, 97) |
|---|---|
| VeilLaunchRegistry | `0x870c6B1f3668b73D54e3eB3918D23F217B8dEB57` |
| VeilLaunchVerifier | `0xCf8233059a89fDf5af22b2399203f15E50B7c6d5` |
| NullifierRegistry | `0x893e2C38c2deCB0275f16DF87Da6A6D316f474a8` |
| UltraVerifier (real bb UltraHonk) | `0x22dD00F50A50260f13a8EFE93a01941938dB13Cc` |
| OpenFourAdapter | `0x9E3a9e9b64028952A6f997f6A55Fd46287b055B6` |

**Live on-chain proof (real tx hashes, testnet.bscscan.com):**
- Real bb-generated UltraHonk proof verified on-chain via `VeilLaunchVerifier.verifyProof` for campaign 7:
  `0x7d609bac9b87fcc37e389e2f25d3dd272919dfaebd9687736d71435e940d2b6a`
- Replay of the same proof: **rejected on-chain** (nullifier already spent).

**Source verification (Sourcify, `exact_match`):** Registry, Verifier, NullifierRegistry, UltraVerifier, dan OpenFourAdapter — semuanya terverifikasi (https://repo.sourcify.dev, chain 97).

To redeploy:
```bash
cd packages/contracts
export PRIVATE_KEY=<funded BSC testnet key>   # NEVER mainnet, never commit
forge script script/Deploy.s.sol --rpc-url https://bsc-testnet-dataseed.bnbchain.org --broadcast --verify
```

Deploys the real UltraHonk verifier, NullifierRegistry, VeilLaunchRegistry, VeilLaunchVerifier, wires authorization, creates a demo campaign and the OpenFourAdapter. Explorer: https://testnet.bscscan.com

## OpenFour integration (findings & limitations)

VeilLaunch follows the official module architecture (interfaces vendored in `packages/openfour`):

- `VeilLaunchTradeModule` implements `IOpenFourTradeModule` — **view-only** (`evaluate` returns `allowed=false` + encoded `VeilLaunchErrors.NotVerified` for unverified traders). It cannot authorize trades by itself, exactly as the OpenFour dev guide mandates ("the current interface is view-only; do not write state").
- `VeilLaunchCustomData` implements `IOpenFourCustomDataModule` (`init` / `afterHook` / `onMigrate`, onlyCore guards). Writes are restricted to OpenFourCore, so external adapters cannot flip verification state on the per-token instance — the adapter therefore keeps its own verified mapping.
- `OpenFourAdapter` links a VeilLaunch campaign to an OpenFour token: verifies the ZK proof, consumes the nullifier, and records eligibility that the TradeModule reads.
- **Limitation (documented, not hidden):** because TradeModule is view-only and CustomData writes are Core-only, "ZK proof ⇒ trade authorization" requires the participation workflow to consult the Adapter/Registry. This is a functional standalone verification module + clearly identified OpenFour integration prototype — **not** a claim of production-grade OpenFour launch integration.

## Security & privacy notes / trust model

- **Issuer trust:** the campaign owner (issuer) sees the plaintext whitelist and builds the tree. Privacy holds against everyone *except* the issuer, and against linkability between registration and proof publication.
- **Enrollment binding:** the credential issuance flow binds wallet ownership via a signed enrollment challenge at registration time. The ZK membership proof itself proves tree membership, not live wallet ownership — applications should require the credential-holder to be the same party submitting the proof.
- **On-chain linkability:** the verifying transaction reveals `(campaignId, root, nullifier)` and the nullifier is a deterministic tag per (secret, campaign) — repeated participation across campaigns of the same root set is linkable by that pair. Normal claim/trade transactions on BNB Chain remain publicly observable.
- Nullifiers are consumed atomically in the verify tx (no double-spend window). Secrets/witnesses are never sent to any backend and never stored in plaintext localStorage (frontend keeps only encrypted blobs, explicitly opt-in, in memory/sessionStorage).
- Contracts: strict access control, per-failure custom errors, campaign pause/expiry validation, reentrancy-safe state transitions, no sensitive logging.

## Demo script (hackathon)

1. Creator: CSV whitelist → commitments → Merkle root → publish campaign (real tx).
2. Participant: import encrypted credential → generate ZK proof locally.
3. Verify on-chain → `ProofVerified` event, tx hash on testnet.bscscan.
4. Replay same proof → reverted (nullifier already spent).
5. Ineligible participant (proof for foreign root) → reverted.
6. OpenFourAdapter links campaign to an OpenFour launch; TradeModule rejects unverified traders with `NotVerified`.

See `docs/` for architecture details and `packages/*/README.md` per-package docs.
