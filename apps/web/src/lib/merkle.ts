/**
 * Client-side Merkle tree for the UI preview on /create.
 *
 * NOTE: this preview tree hashes raw leaf strings with keccak256 so the
 * creator can sanity-check grouping and root values in the browser. The
 * ON-CHAIN verification tree is built from Poseidon2 hashes of pedersen /
 * field commitments by the circuits package — the two trees share the same
 * pairing structure but NOT the same hash. The zk proof binds to the
 * Poseidon root; this keccak root is advisory only and labelled as such in
 * the UI. When packages/shared exports its Merkle implementation it should
 * replace this module.
 */
import { keccak256, toHex, stringToBytes } from "viem";

export function hashLeaf(leaf: string): `0x${string}` {
  return keccak256(stringToBytes(leaf.trim().toLowerCase()));
}

function hashPair(a: `0x${string}`, b: `0x${string}`): `0x${string}` {
  const [lo, hi] = [a, b].sort((x, y) => (x < y ? -1 : 1));
  return keccak256(toHex(new Uint8Array([...stringToBytes(lo), ...stringToBytes(hi)])));
}

export interface MerkleTree {
  root: `0x${string}`;
  leaves: `0x${string}`[];
  levels: `0x${string}`[][];
}

export function buildMerkleTree(items: string[]): MerkleTree {
  if (items.length === 0) throw new Error("No leaves provided");
  let level = items.map(hashLeaf);
  const levels: `0x${string}`[][] = [level];
  while (level.length > 1) {
    const next: `0x${string}`[] = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(
        i + 1 < level.length
          ? hashPair(level[i], level[i + 1])
          : level[i] // odd node promoted
      );
    }
    level = next;
    levels.push(level);
  }
  return { root: level[0], leaves: levels[0], levels };
}

export function getProof(tree: MerkleTree, index: number): `0x${string}`[] {
  let idx = index;
  const proof: `0x${string}`[] = [];
  for (let l = 0; l < tree.levels.length - 1; l++) {
    const level = tree.levels[l];
    const sib = idx % 2 === 0 ? idx + 1 : idx - 1;
    if (sib < level.length) proof.push(level[sib]);
    idx = Math.floor(idx / 2);
  }
  return proof;
}

/** Parse a CSV / newline list of addresses or 0x-prefixed commitments. */
export function parseWhitelist(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of raw.split(/[\n,;]+/)) {
    const v = line.trim();
    if (!v) continue;
    if (!/^0x[0-9a-fA-F]{40}$/.test(v) && !/^0x[0-9a-fA-F]{64}$/.test(v)) {
      throw new Error(`Invalid address/commitment: ${v.slice(0, 40)}`);
    }
    const key = v.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  if (out.length === 0) throw new Error("Whitelist file contains no valid entries");
  return out;
}
