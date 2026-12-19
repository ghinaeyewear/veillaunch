import { buildMerklePath } from '@veil/shared/merkle.js';
import { poseidonPair } from './poseidon.js';

export const CIRCUIT_DEPTH = 20;

export interface MerkleTree {
  /** leaves padded/extended as in the circuit's demo-tree convention */
  leaves: bigint[];
  root: bigint;
  paths: { path_elements: bigint[]; path_indices: boolean[] }[];
}

/**
 * Build a depth-20 Poseidon2 tree over `leaves` and precompute a Merkle path
 * for every leaf. Padding follows the same convention as the circuit tests:
 * at each level a lone node is padded with a zero sibling, and the tree is
 * rolled up 20 times regardless of leaf count (so any leaf count works).
 */
export async function buildMerkleTree(leaves: bigint[], depth = CIRCUIT_DEPTH): Promise<MerkleTree> {
  if (leaves.length === 0) throw new Error('need at least one leaf');
  const paths: { path_elements: bigint[]; path_indices: boolean[] }[] = [];
  const results: bigint[][] = []; // per-leaf path_elements
  const resultsIdx: boolean[][] = [];
  let root = 0n;
  for (let i = 0; i < leaves.length; i++) {
    const p = await buildMerklePath(leaves, i, depth, poseidonPair);
    results.push(p.path_elements);
    resultsIdx.push(p.path_indices);
    root = p.root;
  }
  for (let i = 0; i < leaves.length; i++) {
    paths.push({ path_elements: results[i], path_indices: resultsIdx[i] });
  }
  return { leaves: [...leaves], root, paths };
}
