"use client";

import { useMemo } from "react";
import { readContract } from "@wagmi/core";
import { Address, DecodeErrorResultReturnType } from "viem";
import RegistryABI from "@/abi/VeilLaunchRegistry.json";
import VerifierABI from "@/abi/VeilLaunchVerifier.json";
import { CONTRACTS, isPlaceholder } from "@/lib/config";
import { wagmiConfig } from "@/lib/wagmi";

export const registryConfig = {
  address: CONTRACTS.registry.address as Address,
  abi: RegistryABI,
} as const;

export const verifierConfig = {
  address: CONTRACTS.verifier.address as Address,
  abi: VerifierABI,
} as const;

export const contractsDeployed = {
  registry: !isPlaceholder(CONTRACTS.registry.address),
  verifier: !isPlaceholder(CONTRACTS.verifier.address),
};

/**
 * Best-effort revert reason decoding from a caught viem/wagmi error chain.
 * Returns null when nothing decodable is present.
 */
export function decodeRevertReason(err: unknown): string | null {
  const walk = (e: unknown, depth = 0): string | null => {
    if (depth > 5 || !e || typeof e !== "object") return null;
    const anyE = e as Record<string, unknown>;
    for (const key of ["cause", "error", "originalError", "innerError"]) {
      const inner = walk(anyE[key], depth + 1);
      if (inner) return inner;
    }
    const decoded = anyE.data as DecodeErrorResultReturnType | undefined;
    if (decoded?.errorName) return `${decoded.errorName}(${decoded.args ?? ""})`;
    const reason = anyE.reason;
    if (typeof reason === "string") return reason;
    const msg = anyE.message;
    if (typeof msg === "string") return null; // prefer structured data over raw message
    return null;
  };
  return walk(err);
}

export function describeContractError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    // user rejection etc.
    if (/user rejected|user denied|UserRejected/i.test(err.message))
      return "Transaction rejected in wallet.";
    const decoded = decodeRevertReason(err);
    return decoded ? `Reverted: ${decoded}` : `${fallback}: ${err.message}`;
  }
  return fallback;
}

/** Reads campaignCount via a raw readContract call; returns null if not deployed. */
export async function fetchCampaignCount(): Promise<number | null> {
  if (!contractsDeployed.registry) return null;
  try {
    const count = await readContract(wagmiConfig, {
      ...registryConfig,
      functionName: "campaignCount",
    });
    return Number(count);
  } catch {
    return null;
  }
}

export function useContractStatus() {
  return useMemo(() => contractsDeployed, []);
}
