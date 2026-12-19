"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FadeIn, EmptyState } from "@/components/ui";
import { fetchCampaignCount } from "@/lib/contracts";
import { CONTRACTS, isPlaceholder } from "@/lib/config";
import { DEMO_CAMPAIGNS } from "@/lib/demoCampaigns";
import { CampaignSummary } from "@/lib/demoCampaigns";

async function fetchOnChainCampaigns(): Promise<CampaignSummary[]> {
  // getCampaign is per-id; registry exposes campaignCount. Use readContract via wagmi core.
  const { readContract } = await import("@wagmi/core");
  const { wagmiConfig } = await import("@/lib/wagmi");
  const { registryConfig } = await import("@/lib/contracts");
  const count = await fetchCampaignCount();
  if (!count) return [];
  const out: CampaignSummary[] = [];
  for (let i = 0n; i < BigInt(count); i++) {
    try {
      const c = (await readContract(wagmiConfig, {
        ...registryConfig,
        functionName: "getCampaign",
        args: [i],
      })) as [string, string, string, bigint, bigint, boolean];
      out.push({
        id: i.toString(),
        name: c[0],
        startTime: Number(c[3]),
        endTime: Number(c[4]),
        merkleRoot: c[2],
      });
    } catch {
      // skip unreadable campaign rather than faking data
    }
  }
  return out;
}

function useCampaigns() {
  const [campaigns, setCampaigns] = useState<CampaignSummary[] | null>(null);
  useEffect(() => {
    let alive = true;
    fetchOnChainCampaigns()
      .then((c) => alive && setCampaigns(c))
      .catch(() => alive && setCampaigns([]));
    return () => {
      alive = false;
    };
  }, []);
  return campaigns;
}

const steps = [
  {
    title: "Commitment",
    body: "At credential issuance you receive a Poseidon2 commitment derived from a secret you hold. The campaign's whitelist tree is built from these commitments — your wallet address is never a leaf.",
  },
  {
    title: "Proof",
    body: "When you participate, a Noir circuit proves you know a secret whose commitment is inside the campaign Merkle tree — without revealing which leaf or any address.",
  },
  {
    title: "On-chain verify",
    body: "VeilLaunchVerifier checks the zk proof against the campaign's registered merkleRoot. Public inputs are campaignId, merkleRoot and nullifier only.",
  },
  {
    title: "Nullifier",
    body: "The nullifier is consumed on success, making double participation impossible while keeping your wallet unlinkable to the vote of participation.",
  },
];

export default function HomePage() {
  const onChain = useCampaigns();
  const registryLive = !isPlaceholder(CONTRACTS.registry.address);
  const campaigns = registryLive && onChain && onChain.length > 0 ? onChain : DEMO_CAMPAIGNS;
  const isDemo = !(registryLive && onChain && onChain.length > 0);

  return (
    <div className="space-y-16">
      <section className="animate-fade-in-up space-y-6 pt-8 text-center">
        <span className="badge border border-violet/30 bg-violet/10 text-violet-soft">
          BNB Chain Testnet · OpenFour Module
        </span>
        <h1 className="font-display mx-auto max-w-3xl text-4xl font-bold leading-tight text-white sm:text-5xl">
          Prove Eligibility. <span className="text-violet-soft">Keep Your Wallet Private.</span>
        </h1>
        <p className="mx-auto max-w-2xl text-slate-400">
          VeilLaunch lets whitelisted participants verify launch eligibility with zero-knowledge
          proofs. Membership is proven, addresses stay hidden, and one nullifier per person
          prevents double participation.
        </p>
        <div className="flex justify-center gap-3">
          <Link href="/participant" className="btn-primary">
            Join a campaign
          </Link>
          <Link href="/create" className="btn-ghost">
            Create a campaign
          </Link>
        </div>
      </section>

      <section className="space-y-6">
        <h2 className="font-display text-2xl font-semibold text-white">How ZK verification works</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <FadeIn key={s.title} delay={i * 80}>
              <div className="card h-full">
                <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-lg bg-violet/15 text-sm font-bold text-violet-soft">
                  {i + 1}
                </div>
                <h3 className="mb-1 font-semibold text-white">{s.title}</h3>
                <p className="text-sm leading-relaxed text-slate-400">{s.body}</p>
              </div>
            </FadeIn>
          ))}
        </div>
      </section>

      <section className="space-y-6">
        <h2 className="font-display text-2xl font-semibold text-white">OpenFour integration</h2>
        <div className="card space-y-3 text-sm leading-relaxed text-slate-400">
          <p>
            VeilLaunch ships as an OpenFour module: a verified proof grants the module right to
            mark a participant as eligible inside an OpenFour launch flow. The module contract
            calls <code className="mono text-violet-soft">VeilLaunchVerifier.verifyProof</code>{" "}
            with the campaignId, merkleRoot, nullifier and proof bytes, and OpenFour core listens
            for the resulting <code className="mono text-violet-soft">ProofVerified</code> event
            to unlock whitelist-gated participation.
          </p>
          <p>
            No participant address ever appears in calldata, storage, or events — only abstract
            nullifiers. See <Link href="/developers" className="text-violet-soft underline">Developers</Link>{" "}
            for the exact interfaces and snippets.
          </p>
        </div>
      </section>

      <section className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-semibold text-white">Campaigns</h2>
          {isDemo && (
            <span className="badge border border-amber-500/40 bg-amber-500/10 text-amber-400">
              DEMO
            </span>
          )}
        </div>
        {isDemo && (
          <p className="text-xs text-amber-400/80">
            VeilLaunchRegistry is not deployed yet ({CONTRACTS.registry.address}). Showing demo
            campaigns — clearly labelled, not real on-chain data.
          </p>
        )}
        {campaigns.length === 0 ? (
          <EmptyState
            title="No campaigns found on the registry."
            hint="Once VeilLaunchRegistry is deployed and campaigns are created, they appear here."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {campaigns.map((c) => (
              <Link key={c.id} href={`/campaign/${c.id}`} className="card block transition-all hover:border-violet/50 hover:shadow-violet/10">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-semibold text-white">{c.name}</h3>
                  {c.demo && (
                    <span className="badge shrink-0 border border-amber-500/40 bg-amber-500/10 text-amber-400">
                      DEMO
                    </span>
                  )}
                </div>
                <dl className="mt-3 space-y-1 text-xs text-slate-400">
                  <div>
                    <dt className="inline text-slate-500">Window: </dt>
                    <dd className="inline">
                      {new Date(c.startTime).toLocaleDateString()} – {new Date(c.endTime).toLocaleDateString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline text-slate-500">Root: </dt>
                    <dd className="mono inline">{c.merkleRoot.slice(0, 18)}…</dd>
                  </div>
                </dl>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
