# VeilLaunch Contracts (Foundry)

Solidity package for the VeilLaunch MVP — a privacy whitelist-verification protocol for
OpenFour tokens on BNB Chain. Participants prove Merkle membership of a campaign whitelist
with a Noir ZK proof (UltraHonk); the proof's public inputs are
`(campaign_id, merkle_root, nullifier)`.

## Architecture

```
VeilLaunchRegistry ──── campaigns (owner, merkleRoot, start/end, name, paused)
        ▲
        │ campaign state
VeilLaunchVerifier ──── validates (campaignId, root, nullifier) + calls IVerifier
        │                        then atomically consumes the nullifier
        ▼
NullifierRegistry ───── global anti-replay: nullifier => campaignId (only Verifier may consume)

OpenFourAdapter ─────── links campaign ⇄ OpenFour token; calls VeilLaunchVerifier.verifyProof;
                        keeps its own verified map; implements IVeilLaunchEligibility
        │ (view source)
        ▼
VeilLaunchTradeModule ─ OpenFour trade module: `evaluate` is VIEW-ONLY, rejects unverified
                        traders with revertData = NotVerified selector
VeilLaunchCustomData ── per-token OpenFour shared-state module: cumulative buys/sells
                        (only OpenFourCore writes) + `verified` map (only authorized adapter)
```

Source files: `src/` (core), `src/zk/` (verifier interface + stub), `test/`, `script/`.
OpenFour types/interfaces are imported via the `openfour/=lib/openfour/` remapping
(`lib/openfour` is a symlink to `packages/openfour`).

## Swapping in the real UltraHonk verifier

The proof verifier is injected, not hard-coded:

- `src/zk/IVerifier.sol` defines `verify(bytes proof, bytes32[] publicInputs) returns (bool)`.
- `src/zk/UltraVerifierStub.sol` is a **NOT-PRODUCTION** dev placeholder: it returns true only
  for proofs whose first 32 bytes equal `keccak256("veillaunch-dev")`. It is used for tests.
- `VeilLaunchVerifier` takes the verifier address in its constructor and exposes
  `setVerifier(address)` (self-admin gated) to swap it.
- When the real UltraHonk verifier contract lands at `src/zk/UltraVerifier.sol`, deploy it and
  call `VeilLaunchVerifier.setVerifier(realVerifier)`. `script/Deploy.s.sol` deploys the stub
  into the "UltraVerifierSlot" today.

## OpenFour integration limitations

- **TradeModule is view-only.** `evaluate` must not write state (OpenFourCore calls it during
  simulation). Therefore it cannot consume nullifiers itself — it only *reads* eligibility from
  the injected `IVeilLaunchEligibility` source (`campaignId()` + `isVerified(trader)`),
  which is implemented by `OpenFourAdapter`. Nullifier consumption happens out-of-band via
  `VeilLaunchVerifier` / `OpenFourAdapter.verifyProof`. Consequence: a trader must call
  `OpenFourAdapter.verifyProof` (revealing their nullifier on-chain) *before* trading; trades
  are then gated by the adapter's `verified` map. Hard rejection payload:
  `abi.encodeWithSelector(VeilLaunchErrors.NotVerified.selector)` in `TradeResult.revertData`,
  bubbled up verbatim by `OpenFourTypes.revertIfDisallowed`.
- **Nullifier consumption** is centralized: only the `NullifierRegistry.authorizedCaller`
  (the `VeilLaunchVerifier`) may call `consume`. The verifier's own deployer re-points the
  authorization after wiring. This prevents any other contract from burning nullifiers.
- **CustomData write restrictions.** `VeilLaunchCustomData` is deployed as a per-token
  BeaconProxy instance. Per its interface contract, **OpenFourCore is the only writer** of
  trade-hook state (`afterHook` / `onMigrate` are `onlyCore`), so external adapters cannot
  write per-token statistics. The `verified` map is writable ONLY by `authorizedAdapter`
  (set by the deployer). Because of the onlyCore rule, the standalone `OpenFourAdapter`
  keeps its **own** `verified` mapping (the source of truth for the TradeModule) and —
  when authorized — mirrors the flag into the CustomData instance via `setVerified`.

## Trust assumptions

- **Campaign owner** controls `pause/unpause` and `updateRoot` per campaign; a malicious owner
  can swap the whitelist root mid-campaign. There is no global admin on `VeilLaunchRegistry`.
- **Deployer** of `VeilLaunchVerifier` / `OpenFourAdapter` / `VeilLaunchCustomData` can swap the
  underlying `IVerifier` (`setVerifier`, self-admin), re-point the nullifier registry's authorized
  caller, transfer adapter admin, and change the CustomData `authorizedAdapter`. In the MVP these
  are single EOA/admin keys — consider multisgs/timelocks for production.
- **The verifier implementation is trusted**: a broken or malicious UltraHonk contract would let
  invalid proofs pass. That trust is contained in one swappable address.
- **Privacy**: nullifiers are revealed on-chain at verification time (required to prevent replay
  across campaigns/tokens); the Merkle leaf/preimage stays private to the prover. The on-chain
  linkage trader ↔ nullifier (stored in `OpenFourAdapter.traderNullifier`) is deliberate MVP
  design and weakens anonymity compared to full nullifier-only designs.
- **OpenFourCore** is trusted to call CustomData hooks with accurate trade statistics.
- The stub verifier MUST NOT be used in production deployments.

## Build & test

```bash
forge build
forge test
```

`script/Deploy.s.sol` targets BNB testnet (chain 97, rpc
`https://bsc-testnet-dataseed.bnbchain.org`) and reads `PRIVATE_KEY` from the environment.
It deploys NullifierRegistry, the UltraVerifierSlot (stub), VeilLaunchRegistry,
VeilLaunchVerifier, wires authorization (nullifier registry → verifier), creates an example
campaign and the OpenFourAdapter. It is **not executed** in this task; deployment is handled
separately.
