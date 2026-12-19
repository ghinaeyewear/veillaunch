import { poseidon2Permutation } from '@aztec/foundation/crypto/poseidon';

/**
 * Poseidon2 helpers matching the Noir circuit exactly.
 *
 * Noir's `std::hash::poseidon2_permutation` on the BN254 backend is the raw
 * Barretenberg Poseidon2 permutation with state size 4; the circuit takes
 * output[0]. @aztec/foundation's `poseidon2Permutation` is the same function
 * (constants are pinned to the BN254 params Noir uses), so:
 *   h3(a,b,c)  = P([a,b,c,0])[0]   (commitment / nullifier)
 *   pair(a,b)  = P([a,b,0,0])[0]   (merkle nodes)
 * Verified against the circuit's own test values.
 */
const COMMIT_DOMAIN = 0x5649454c5f434f4d4d4954n; // ASCII "VEIL_COMMIT"
const NULLIFIER_DOMAIN = 0x5645494c5f4e554c4cn; // ASCII "VEIL_NULL"

async function perm0(inputs: bigint[]): Promise<bigint> {
  if (inputs.length !== 4) throw new Error('poseidon2 state size is 4');
  const out = (await poseidon2Permutation(inputs)) as unknown as (string | bigint)[];
  return BigInt(out[0]);
}

/** P([a, b, 0, 0])[0] — the Merkle pair hash used by the circuit. */
export function poseidonPair(a: bigint, b: bigint): Promise<bigint> {
  return perm0([a, b, 0n, 0n]);
}

/** commitment C = P([COMMIT_DOMAIN, secret, campaignId, 0])[0] */
export function computeCommitment(secret: bigint, campaignId: bigint): Promise<bigint> {
  return perm0([COMMIT_DOMAIN, secret, campaignId, 0n]);
}

/** nullifier N = P([NULLIFIER_DOMAIN, secret, campaignId, 0])[0] */
export function computeNullifier(secret: bigint, campaignId: bigint): Promise<bigint> {
  return perm0([NULLIFIER_DOMAIN, secret, campaignId, 0n]);
}

export { COMMIT_DOMAIN, NULLIFIER_DOMAIN };
