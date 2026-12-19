"use client";

import { useEffect, useState } from "react";
import { useAccount, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { StatusBanner, FadeIn, EmptyState } from "@/components/ui";
import { Spinner } from "@/components/Spinner";
import {
  Credential,
  decryptCredential,
  readCredentialFile,
  loadSessionBlob,
  storeSessionBlob,
  clearSessionBlob,
} from "@/lib/credential";
import { generateProofSafe, ProofResult } from "@/lib/zkClient";
import {
  verifierConfig,
  contractsDeployed,
  describeContractError,
} from "@/lib/contracts";
import { CONTRACTS, CHAIN_ID, explorerLink } from "@/lib/config";

type Stage =
  | { phase: "idle" }
  | { phase: "imported"; cred: Credential }
  | { phase: "proving" }
  | { phase: "proof"; proof: ProofResult };

export default function ParticipantPage() {
  const { chainId, isConnected } = useAccount();
  const [stage, setStage] = useState<Stage>({ phase: "idle" });
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [engineHint, setEngineHint] = useState<string | null>(null);
  const [sessionOptIn, setSessionOptIn] = useState(false);
  const [sessionBlob, setSessionBlob] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<`0x${string}` | null>(null);

  const { writeContract, isPending: signing, error: writeError, reset } = useWriteContract();
  const { data: receipt, isLoading: waiting } = useWaitForTransactionReceipt({
    hash: txHash ?? undefined,
  });

  useEffect(() => {
    if (sessionOptIn) setSessionBlob(loadSessionBlob());
  }, [sessionOptIn]);

  async function onImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setEngineHint(null);
    reset();
    try {
      if (!password) throw new Error("Enter the credential password first.");
      const blob = await readCredentialFile(file);
      if (sessionOptIn) {
        storeSessionBlob(blob);
        setSessionBlob(blob);
      }
      const cred = await decryptCredential(blob, password);
      setPassword("");
      setStage({ phase: "imported", cred });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function restoreFromSession() {
    if (!sessionBlob || !password) return;
    setError(null);
    decryptCredential(sessionBlob, password)
      .then((cred) => {
        setPassword("");
        setStage({ phase: "imported", cred });
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : String(err))
      );
  }

  async function generateProof() {
    if (stage.phase !== "imported") return;
    setError(null);
    setEngineHint(null);
    reset();
    setTxHash(null);
    setStage({ phase: "proving" });
    const result = await generateProofSafe({
      campaignId: stage.cred.campaignId,
      merkleRoot: stage.cred.commitment,
      secret: stage.cred.secret,
      merkleProof: stage.cred.merkleProof,
      pathIndices: [],
      nullifier: stage.cred.secret,
    });
    if (result.ok) {
      setStage({ phase: "proof", proof: result.result });
    } else {
      setEngineHint(result.error);
      setStage({ phase: "imported", cred: stage.cred });
    }
  }

  function verifyOnChain() {
    if (stage.phase !== "proof") return;
    if (!contractsDeployed.verifier) {
      setError(
        `VeilLaunchVerifier is not deployed (placeholder ${CONTRACTS.verifier.address}). Deployment scripts fill NEXT_PUBLIC_VERIFIER_ADDRESS — no transaction will be sent.`
      );
      return;
    }
    const result = stage.proof;
    writeContract(
      {
        ...verifierConfig,
        functionName: "verifyProof",
        args: [
          BigInt(result.publicInputs.campaignId || 0),
          result.publicInputs.merkleRoot,
          result.publicInputs.nullifier,
          result.proof,
        ],
      },
      {
        onSuccess: (hash) => setTxHash(hash),
        onError: (err) =>
          setError(describeContractError(err, "verifyProof transaction failed.")),
      }
    );
  }

  const wrongChain = isConnected && chainId !== CHAIN_ID;
  const verified = receipt?.status === "success";

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <FadeIn>
        <h1 className="font-display text-3xl font-bold text-white">Participant dashboard</h1>
        <p className="mt-2 text-sm text-slate-400">
          Import your encrypted credential, generate a zk proof, and verify eligibility on-chain —
          your wallet address is never revealed.
        </p>
      </FadeIn>

      <FadeIn delay={60}>
        <div className="card space-y-4">
          <h2 className="font-semibold text-white">1. Import credential</h2>
          <p className="text-xs text-slate-500">
            Nothing sensitive is stored in localStorage — the credential lives in memory only and
            the encrypted file is the only durable form.
          </p>
          <label className="flex items-center gap-2 text-xs text-slate-400">
            <input
              type="checkbox"
              checked={sessionOptIn}
              onChange={(e) => {
                setSessionOptIn(e.target.checked);
                if (!e.target.checked) {
                  clearSessionBlob();
                  setSessionBlob(null);
                } else {
                  setSessionBlob(loadSessionBlob());
                }
              }}
            />
            Keep the encrypted blob in sessionStorage (cleared when this tab closes)
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Credential password</label>
              <input
                type="password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Encryption password"
              />
            </div>
            <div>
              <label className="label">Encrypted credential file (.json)</label>
              <input
                type="file"
                accept=".json"
                onChange={onImport}
                className="block text-sm text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-violet/20 file:px-4 file:py-2 file:text-sm file:text-violet-soft"
              />
            </div>
          </div>
          {sessionBlob && (
            <div className="flex items-center gap-2">
              <button
                className="btn-ghost !px-3 !py-1.5 text-xs"
                onClick={restoreFromSession}
                disabled={!password}
              >
                Restore credential from session
              </button>
              <span className="text-xs text-slate-500">Enter the password, then restore.</span>
            </div>
          )}
          {error && <StatusBanner kind="error">{error}</StatusBanner>}
          {writeError && (
            <StatusBanner kind="error">
              {describeContractError(writeError, "Transaction failed.")}
            </StatusBanner>
          )}
        </div>
      </FadeIn>

      {stage.phase === "imported" && (
        <FadeIn>
          <div className="card space-y-4">
            <h2 className="font-semibold text-white">2. Commitment</h2>
            <p className="mono rounded-lg border border-white/10 bg-navy-800 p-3 text-emerald">
              {stage.cred.commitment}
            </p>
            <p className="text-xs text-slate-500">
              Campaign {stage.cred.campaignId} · issued{" "}
              {new Date(stage.cred.issuedAt).toLocaleDateString()} · proof entries:{" "}
              {stage.cred.merkleProof.length}
            </p>
          </div>
        </FadeIn>
      )}

      {stage.phase === "imported" && (
        <FadeIn>
          <div className="card space-y-4">
            <h2 className="font-semibold text-white">3. Generate proof</h2>
            {engineHint && <StatusBanner kind="error">{engineHint}</StatusBanner>}
            <button className="btn-primary" onClick={generateProof}>
              Generate proof
            </button>
          </div>
        </FadeIn>
      )}

      {stage.phase === "proving" && (
        <StatusBanner kind="loading">
          <span className="inline-flex items-center gap-2">
            <Spinner /> Generating zk proof (Noir circuit, Barretenberg backend)…
          </span>
        </StatusBanner>
      )}

      {stage.phase === "proof" && (
        <FadeIn>
          <div className="card space-y-4">
            <h2 className="font-semibold text-white">4. Verify on-chain</h2>
            <div>
              <p className="label">Nullifier (public)</p>
              <p className="mono rounded-lg border border-white/10 bg-navy-800 p-3">
                {stage.proof.publicInputs.nullifier}
              </p>
            </div>
            {wrongChain && (
              <StatusBanner kind="error">
                Your wallet is on chain {chainId}; VeilLaunch targets chain {CHAIN_ID}. Switch
                networks.
              </StatusBanner>
            )}
            <button
              className="btn-primary"
              onClick={verifyOnChain}
              disabled={!isConnected || wrongChain || signing || waiting}
            >
              {signing && <Spinner />}
              {signing ? "Confirm in wallet…" : "Verify on-chain"}
            </button>
          </div>
        </FadeIn>
      )}

      {(waiting || (txHash && !receipt)) && (
        <StatusBanner kind="loading">
          <span className="inline-flex items-center gap-2">
            <Spinner /> Waiting for VeilLaunchVerifier.verifyProof confirmation…{" "}
            {txHash && (
              <a href={explorerLink(txHash)} target="_blank" rel="noreferrer" className="mono underline">
                {txHash.slice(0, 14)}…
              </a>
            )}
          </span>
        </StatusBanner>
      )}

      {receipt?.status === "reverted" && (
        <StatusBanner kind="error">
          Transaction reverted on-chain.{" "}
          {txHash && (
            <a href={explorerLink(txHash)} target="_blank" rel="noreferrer" className="underline">
              Inspect on BscScan
            </a>
          )}
        </StatusBanner>
      )}

      {verified && txHash && (
        <StatusBanner kind="success">
          Eligibility verified and nullifier consumed.{" "}
          <a href={explorerLink(txHash)} target="_blank" rel="noreferrer" className="underline">
            View transaction
          </a>
        </StatusBanner>
      )}

      {stage.phase === "idle" && (
        <EmptyState
          title="No credential imported yet."
          hint="Ask the campaign creator for your encrypted credential file and its password."
        />
      )}
    </div>
  );
}
