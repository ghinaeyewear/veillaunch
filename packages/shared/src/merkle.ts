/**
 * Generic Merkle-tree helpers. The hash function is injected so the shared
 * package has zero crypto dependencies; callers pass the same Poseidon2
 * pair-hash used by the Noir circuit (see @veil/zk-client).
 *
 * Convention (matches packages/circuits/src/main.nr):
 *  - tree is extended to `depth` levels; at each level a lone node is padded
 *    with a zero sibling;
 *  - path_indices[i] === true  -> node is the RIGHT child
 *    (parent = hash(sibling, node)); false -> LEFT child.
 */
export type HashFn = (a: bigint, b: bigint) => Promise<bigint>;

export interface MerklePath {
  path_elements: bigint[];
  path_indices: boolean[];
  root: bigint;
}

export async function buildMerklePath(
  leaves: bigint[],
  index: number,
  depth: number,
  hashPair: HashFn,
): Promise<MerklePath> {
  if (index < 0 || index >= leaves.length) {
    throw new Error(`leaf index ${index} out of range (${leaves.length} leaves)`);
  }
  let level = [...leaves];
  const path_elements: bigint[] = [];
  const path_indices: boolean[] = [];
  let nodeIdx = index;
  for (let d = 0; d < depth; d++) {
    const n = level.length;
    const sib = nodeIdx % 2 === 0 ? nodeIdx + 1 : nodeIdx - 1;
    path_elements.push(sib < n ? level[sib] : 0n);
    path_indices.push(nodeIdx % 2 === 1);
    const next: bigint[] = [];
    for (let j = 0; j < n; j += 2) {
      const a = level[j];
      const b = j + 1 < n ? level[j + 1] : 0n;
      next.push(await hashPair(a, b));
    }
    level = next;
    nodeIdx = Math.floor(nodeIdx / 2);
  }
  return { path_elements, path_indices, root: level[0] };
}
