/**
 * Guarded access to packages/zk-client (Noir/Barretenberg proof generation).
 *
 * The zk-client package is built concurrently and may be absent or change
 * shape. This module never throws at import time: it tries to resolve the
 * package dynamically and, on any failure, returns a structured
 * "unavailable" state that the UI renders honestly ("proof engine
 * unavailable in this environment"). No fake progress, no fake proofs.
 */

export type ProofEngineStatus =
  | { available: true; generateProof: GenerateProofFn }
  | { available: false; reason: string };

export interface ProofRequest {
  campaignId: string;
  /** Poseidon merkle root of the campaign whitelist (matches on-chain). */
  merkleRoot: `0x${string}`;
  /** Participant secret (field element). */
  secret: `0x${string}`;
  /** Merkle authentication path for the commitment. */
  merkleProof: `0x${string}`[];
  /** Path index bits. */
  pathIndices: number[];
  /** Random nullifier secret. */
  nullifier: `0x${string}`;
}

export interface ProofResult {
  /** ABI-encoded proof + public inputs (campaignId, merkleRoot, nullifier). */
  proof: `0x${string}`;
  publicInputs: {
    campaignId: string;
    merkleRoot: `0x${string}`;
    nullifier: `0x${string}`;
  };
}

type GenerateProofFn = (req: ProofRequest) => Promise<ProofResult>;

const ZK_CLIENT_MODULE = "@veillaunch/zk-client";

export async function loadProofEngine(): Promise<ProofEngineStatus> {
  try {
    const mod = await import(/* webpackIgnore: false */ ZK_CLIENT_MODULE as string);
    const candidate = (mod as Record<string, unknown>).generateProof ??
      (mod as Record<string, unknown>).default;
    if (typeof candidate !== "function") {
      return { available: false, reason: `${ZK_CLIENT_MODULE} has no generateProof export` };
    }
    return { available: true, generateProof: candidate as GenerateProofFn };
  } catch {
    return {
      available: false,
      reason: "Proof engine unavailable in this environment — the @veillaunch/zk-client package (Noir circuit + Barretenberg WASM) is not installed or not built in this standalone web build. Once it is published and wired into apps/web, proof generation will run here.",
    };
  }
}

export async function generateProofSafe(req: ProofRequest): Promise<
  { ok: true; result: ProofResult } | { ok: false; error: string }
> {
  const engine = await loadProofEngine();
  if (!engine.available) return { ok: false, error: engine.reason };
  try {
    const result = await engine.generateProof(req);
    if (!result?.proof) throw new Error("zk-client returned an empty proof");
    return { ok: true, result };
  } catch (err) {
    return {
      ok: false,
      error: `Proof generation failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
