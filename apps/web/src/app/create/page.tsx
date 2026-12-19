"use client";

import { useMemo, useState } from "react";
import { useAccount, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { Address, parseAbi } from "viem";
import { StatusBanner, FadeIn } from "@/components/ui";
import { Spinner } from "@/components/Spinner";
import { buildMerkleTree, parseWhitelist, type MerkleTree } from "@/lib/merkle";
import { registryConfig, contractsDeployed, describeContractError } from "@/lib/contracts";
import { CONTRACTS, CHAIN_ID, explorerLink, EXPLORER_URL } from "@/lib/config";

interface FormState {
  name: string;
  start: string;
  end: string;
}

export default function CreatePage() {
  const { address, chainId, isConnected } = useAccount();
  const { writeContract, data: txHash, isPending, error: writeError } = useWriteContract();
  const [form, setForm] = useState<FormState>({ name: "", start: "", end: "" });
  const [whitelistRaw, setWhitelistRaw] = useState<string>("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const parsed = useMemo<
    { items: string[]; tree: MerkleTree | undefined; error?: string } | null
  >(() => {
    if (!whitelistRaw.trim()) return null;
    try {
      const items = parseWhitelist(whitelistRaw);
      return { items, tree: buildMerkleTree(items) };
    } catch (e) {
      return { items: [], tree: undefined, error: e instanceof Error ? e.message : String(e) };
    }
  }, [whitelistRaw]);

  const { data: receipt, isLoading: waiting } = useWaitForTransactionReceipt({
    hash: txHash,
    query: { enabled: Boolean(txHash) },
  });

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    file.text().then(setWhitelistRaw);
  }

  function publish() {
    setSubmitError(null);
    if (!parsed || parsed.error || !parsed.tree) return setSubmitError("Fix the whitelist first.");
    if (!form.name.trim()) return setSubmitError("Campaign name is required.");
    if (!form.start || !form.end)
      return setSubmitError("Start and end times are required.");
    const startTime = Math.floor(new Date(form.start).getTime() / 1000);
    const endTime = Math.floor(new Date(form.end).getTime() / 1000);
    if (Number.isNaN(startTime) || Number.isNaN(endTime))
      return setSubmitError("Invalid dates.");
    if (endTime <= startTime) return setSubmitError("End must be after start.");
    if (!contractsDeployed.registry)
      return setSubmitError(
        `VeilLaunchRegistry is not deployed (placeholder ${CONTRACTS.registry.address}). Deploy contracts first — no transaction will be sent.`
      );
    try {
      writeContract({
        ...registryConfig,
        functionName: "createCampaign",
        args: [form.name.trim(), parsed.tree.root, BigInt(startTime), BigInt(endTime)],
      });
    } catch (err) {
      setSubmitError(describeContractError(err, "Failed to send transaction."));
    }
  }

  const wrongChain = isConnected && chainId !== CHAIN_ID;

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <FadeIn>
        <h1 className="font-display text-3xl font-bold text-white">Creator dashboard</h1>
        <p className="mt-2 text-sm text-slate-400">
          Define a campaign, upload a whitelist, preview its Merkle root, then publish via your
          wallet.
        </p>
      </FadeIn>

      <FadeIn delay={60}>
        <div className="card space-y-5">
          <div>
            <label className="label">Campaign name</label>
            <input
              className="input"
              placeholder="OpenFour Genesis Drop"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Start</label>
              <input
                type="datetime-local"
                className="input"
                value={form.start}
                onChange={(e) => setForm({ ...form, start: e.target.value })}
              />
            </div>
            <div>
              <label className="label">End</label>
              <input
                type="datetime-local"
                className="input"
                value={form.end}
                onChange={(e) => setForm({ ...form, end: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="label">Whitelist — CSV or newline list of addresses / commitments</label>
            <input type="file" accept=".csv,.txt" onChange={onFile} className="block text-sm text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-violet/20 file:px-4 file:py-2 file:text-sm file:text-violet-soft" />
            {fileName && <p className="mt-1 text-xs text-slate-500">Loaded {fileName}</p>}
            <textarea
              className="input mt-3 h-32"
              placeholder={"0x1234…\n0xabcd… (one per line, or comma-separated CSV)"}
              value={whitelistRaw}
              onChange={(e) => {
                setWhitelistRaw(e.target.value);
                setFileName(null);
              }}
            />
            {parsed && "error" in parsed && (
              <p className="mt-2 text-xs text-red-400">{parsed.error}</p>
            )}
          </div>
        </div>
      </FadeIn>

      {parsed?.tree && (
        <FadeIn delay={100}>
          <div className="card space-y-3">
            <h2 className="font-semibold text-white">Merkle preview (UI-only)</h2>
            <p className="text-xs text-amber-400/80">
              Preview tree uses keccak256 on leaf strings for browser-side sanity checks. On-chain
              leaves are Poseidon2 hashes of commitments — the proof binds to the Poseidon root
              built by packages/shared, not to this preview root.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="label">Preview root (keccak256)</p>
                <p className="mono rounded-lg border border-white/10 bg-navy-800 p-3 text-violet-soft">
                  {parsed.tree.root}
                </p>
              </div>
              <div>
                <p className="label">Leaves</p>
                <p className="rounded-lg border border-white/10 bg-navy-800 p-3 text-sm">
                  {parsed.items.length} parsed ({new Set(parsed.items).size} unique)
                </p>
              </div>
            </div>
          </div>
        </FadeIn>
      )}

      <FadeIn delay={140}>
        <div className="card space-y-4">
          <h2 className="font-semibold text-white">Publish campaign</h2>
          {!contractsDeployed.registry && (
            <StatusBanner kind="error">
              Registry address not configured ({CONTRACTS.registry.address}). Deployment scripts
              fill NEXT_PUBLIC_REGISTRY_ADDRESS; publishing is disabled until then.
            </StatusBanner>
          )}
          {wrongChain && (
            <StatusBanner kind="error">
              Your wallet is on chain {chainId}, but VeilLaunch targets chain {CHAIN_ID} (BSC
              Testnet). Switch networks in your wallet.
            </StatusBanner>
          )}
          {!isConnected && (
            <StatusBanner kind="loading">
              Connect a wallet (top right) to publish.
            </StatusBanner>
          )}
          {writeError && (
            <StatusBanner kind="error">{describeContractError(writeError, "Transaction failed.")}</StatusBanner>
          )}
          {submitError && <StatusBanner kind="error">{submitError}</StatusBanner>}
          <button
            className="btn-primary w-full"
            onClick={publish}
            disabled={isPending || waiting || !isConnected || wrongChain || !contractsDeployed.registry}
          >
            {isPending && <Spinner />}
            {isPending ? "Confirm in wallet…" : waiting ? "Waiting for confirmation…" : "Publish campaign"}
          </button>

          {txHash && (
            <StatusBanner kind={receipt?.status === "success" ? "success" : "loading"}>
              Transaction submitted:{" "}
              <a href={explorerLink(txHash)} target="_blank" rel="noreferrer" className="mono underline">
                {txHash}
              </a>
              {waiting && <span className="ml-2"><Spinner /></span>}
              {receipt?.status === "reverted" && (
                <span className="block text-red-400">Transaction reverted on-chain.</span>
              )}
            </StatusBanner>
          )}
          {receipt?.status === "success" && (
            <p className="text-sm text-emerald">
              Campaign created on VeilLaunchRegistry. View on{" "}
              <a href={`${EXPLORER_URL}/address/${registryConfig.address}`} target="_blank" rel="noreferrer" className="underline">
                BscScan
              </a>
              .
            </p>
          )}
        </div>
      </FadeIn>
    </div>
  );
}
