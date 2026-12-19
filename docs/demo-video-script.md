# Demo video script (~3 min)

0. [0:00] "VeilLaunch — Prove Eligibility. Keep Your Wallet Private." Show landing page.
1. [0:30] Creator: /create — upload CSV whitelist, show Poseidon2 commitments + Merkle root preview, publish campaign (real wallet tx on BNB testnet, show tx hash).
2. [1:15] Participant: /participant — connect wallet, import encrypted credential file, unlock with password.
3. [1:45] Generate proof locally (bb/wasm) — show commitment & nullifier; note the wallet address is never public.
4. [2:10] Verify on-chain: VeilLaunchVerifier.verifyProof tx — show ProofVerified event on testnet.bscscan.
5. [2:30] Replay same proof → reverted (nullifier spent). Ineligible proof (foreign root) → reverted.
6. [2:45] OpenFour integration: Adapter + TradeModule — unverified trader gets NotVerified; verified passes.
7. [2:55] "MVP limits documented — issuer-trusted enrollment, view-only TradeModule." End card: repo + docs.
