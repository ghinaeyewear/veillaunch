/**
 * End-to-end demo: secret -> commitment tree -> witness -> bb proof -> verify.
 * Run: pnpm --filter @veil/zk-client demo   (or npx tsx scripts/demo.ts)
 * Requires `nargo` on PATH and packages/circuits to be compiled.
 */
import { computeCommitment, computeNullifier, buildMerkleTree, encodePublicInputs, generateProof, verifyProof } from '../src/index.js';

async function main() {
  // 1. Issuer: generate member secrets and build the campaign tree.
  const campaignId = 7n;
  const secrets = [11111n, 22222n, 12345n, 44444n]; // demo member secrets
  const leaves: bigint[] = [];
  for (const s of secrets) leaves.push(await computeCommitment(s, campaignId));
  console.log('leaves:');
  leaves.forEach((l, i) => console.log(`  [${i}] 0x${l.toString(16)}`));

  // 2. Holder (index 2) computes their Merkle path from the tree.
  const tree = await buildMerkleTree(leaves);
  const holderIdx = 2;
  const path = tree.paths[holderIdx];
  console.log('root:', '0x' + tree.root.toString(16));
  console.log('path indices:', path.path_indices.map((b) => (b ? 1 : 0)).join(''));

  // 3. Nullifier for this holder/campaign.
  const secret = secrets[holderIdx];
  const nullifier = await computeNullifier(secret, campaignId);
  console.log('nullifier:', '0x' + nullifier.toString(16));

  // 4. Generate the proof: nargo execute (witness) + local bb prove (-t evm,
  //    on-chain compatible with UltraVerifier.sol; bb.js wasm is the fallback).
  const { proof, publicInputs, backend } = await generateProof({
    secret,
    campaignId,
    root: tree.root,
    nullifier,
    path_elements: path.path_elements,
    path_indices: path.path_indices,
  });
  console.log('proof:', proof.length, 'bytes');
  console.log('publicInputs (on-chain order [campaignId, root, nullifier]):', publicInputs);
  const onChain = encodePublicInputs(campaignId, tree.root, nullifier);
  if (onChain.join() !== publicInputs.join()) {
    throw new Error('public inputs mismatch with encodePublicInputs ordering');
  }

  // 5. Verify locally (bb.js wasm; falls back to the local bb binary).
  const bytecode = JSON.parse(
    (await import('node:fs')).readFileSync(
      new URL('../../circuits/target/veil_circuit.json', import.meta.url),
      'utf8',
    ),
  ).bytecode;
  const ok = await verifyProof(bytecode, proof, publicInputs as string[], backend);
  console.log(`verified with backend: ${backend}`);
  console.log(ok ? '✅ proof verified locally' : '❌ proof FAILED verification');
  if (!ok) process.exit(1);
  console.log('Demo complete.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
