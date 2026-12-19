"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { readContract } from "@wagmi/core";
import { StatusBanner, FadeIn, EmptyState, Spinner } from "@/components/ui";
import { registryConfig, contractsDeployed, decodeRevertReason } from "@/lib/contracts";
import { wagmiConfig } from "@/lib/wagmi";
import { CONTRACTS, isPlaceholder, EXPLORER_URL } from "@/lib/config";
import { DEMO_CAMPAIGNS } from "@/lib/demoCampaigns";

interface CampaignDetail {
  id: string;
  name: string;
  creator: string;
  merkleRoot: string;
  startTime: number;
  endTime: number;
  active: boolean;
  demo?: boolean;
}

export default function CampaignClient() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    if (!id) return;
    if (contractsDeployed.registry && !isPlaceholder(CONTRACTS.registry.address)) {
      readContract(wagmiConfig, {
        ...registryConfig,
        functionName: "getCampaign",
        args: [BigInt(id)],
      })
        .then((c) => {
          if (!alive) return;
          const [name, creator, root, start, end, active] = c as [
            string,
            string,
            string,
            bigint,
            bigint,
            boolean,
          ];
          setCampaign({
            id,
            name,
            creator,
            merkleRoot: root,
            startTime: Number(start),
            endTime: Number(end),
            active,
          });
          setLoading(false);
        })
        .catch((err) => {
          if (!alive) return;
          const decoded = decodeRevertReason(err);
          setError(decoded ?? `Failed to load campaign ${id}: ${err?.message ?? err}`);
          setLoading(false);
        });
    } else {
      // Registry not deployed — fall back to demo data, clearly labelled.
      const demo = DEMO_CAMPAIGNS.find((c) => c.id === id);
      setLoading(false);
      if (demo) {
        setCampaign({
          id,
          name: demo.name,
          creator: "n/a (demo)",
          merkleRoot: demo.merkleRoot,
          startTime: demo.startTime,
          endTime: demo.endTime,
          active: true,
          demo: true,
        });
      } else {
        setError(`Registry not deployed and no demo campaign with id "${id}" exists.`);
      }
    }
    return () => {
      alive = false;
    };
  }, [id]);

  if (loading)
    return (
      <div className="flex items-center gap-3 py-16 text-slate-400">
        <Spinner /> Loading campaign…
      </div>
    );

  if (error)
    return (
      <div className="space-y-6 py-10">
        <StatusBanner kind="error">{error}</StatusBanner>
        <Link href="/" className="btn-ghost">← Back to campaigns</Link>
      </div>
    );

  if (!campaign) return <EmptyState title="Campaign not found." />;

  const now = Math.floor(Date.now() / 1000);
  const open = campaign.active && now >= campaign.startTime && now <= campaign.endTime;

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <FadeIn>
        <Link href="/" className="text-sm text-slate-400 hover:text-white">← All campaigns</Link>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-3xl font-bold text-white">{campaign.name}</h1>
          {campaign.demo && (
            <span className="badge border border-amber-500/40 bg-amber-500/10 text-amber-400">
              DEMO
            </span>
          )}
          <span
            className={`badge ${
              open
                ? "border border-emerald/40 bg-emerald/10 text-emerald"
                : "border border-white/15 bg-white/5 text-slate-400"
            }`}
          >
            {open ? "Open" : "Closed"}
          </span>
        </div>
        <p className="mt-2 text-sm text-slate-400">
          {new Date(campaign.startTime).toLocaleString()} → {new Date(campaign.endTime).toLocaleString()}
        </p>
      </FadeIn>

      <FadeIn delay={60}>
        <div className="card space-y-4">
          <h2 className="font-semibold text-white">Eligibility requirements</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-400">
            <li>Hold a valid encrypted VeilLaunch credential issued for this campaign.</li>
            <li>
              Your Poseidon2 commitment must be a leaf of this campaign&apos;s whitelist Merkle
              tree.
            </li>
            <li>Generate a zk proof locally (Noir circuit) — your address is never revealed.</li>
            <li>The proof nullifier must not have been consumed before.</li>
          </ul>
          <div>
            <p className="label">Registered merkleRoot</p>
            <p className="mono rounded-lg border border-white/10 bg-navy-800 p-3">
              {campaign.merkleRoot}
            </p>
          </div>
          {!campaign.demo && (
            <div>
              <p className="label">Creator</p>
              <a
                href={`${EXPLORER_URL}/address/${campaign.creator}`}
                target="_blank"
                rel="noreferrer"
                className="mono text-violet-soft underline"
              >
                {campaign.creator}
              </a>
            </div>
          )}
        </div>
      </FadeIn>

      <FadeIn delay={100}>
        <div className="card space-y-3">
          <h2 className="font-semibold text-white">Proof generation</h2>
          <p className="text-sm text-slate-400">
            Import your credential on the participant dashboard and generate a proof bound to
            campaignId <span className="mono text-violet-soft">{campaign.id}</span>.
          </p>
          <Link href="/participant" className="btn-primary">
            Go to participant dashboard
          </Link>
        </div>
      </FadeIn>
    </div>
  );
}
