/**
 * VeilLaunch deployment configuration.
 *
 * Addresses are placeholders (0x… marked with PLACEHOLDER). Deployment
 * scripts fill NEXT_PUBLIC_* env vars / this file after contracts are
 * deployed on BNB Smart Chain Testnet (chain 97).
 */

export const CHAIN_ID = 97;
export const RPC_URL = "https://bsc-testnet-dataseed.bnbchain.org";
export const EXPLORER_URL = "https://testnet.bscscan.com";

export const isPlaceholder = (addr?: string | null) =>
  !addr || addr === "" || addr.toLowerCase().includes("placeholder");

const env = (k: string) => process.env[`NEXT_PUBLIC_${k}`];

export const CONTRACTS = {
  registry: {
    name: "VeilLaunchRegistry",
    address: (env("REGISTRY_ADDRESS") ?? "0x000000000000000000000000000000000000PLACEHOLDER") as `0x${string}`,
    contractPlaceholder: true,
  },
  verifier: {
    name: "VeilLaunchVerifier",
    address: (env("VERIFIER_ADDRESS") ?? "0x000000000000000000000000000000000000PLACEHOLDER") as `0x${string}`,
    contractPlaceholder: true,
  },
};

export function shortAddress(addr: string, chars = 6) {
  if (addr.length < chars * 2 + 2) return addr;
  return `${addr.slice(0, chars + 2)}…${addr.slice(-chars)}`;
}

export function explorerLink(txHash: string) {
  return `${EXPLORER_URL}/tx/${txHash}`;
}

export function explorerAddressLink(addr: string) {
  return `${EXPLORER_URL}/address/${addr}`;
}
