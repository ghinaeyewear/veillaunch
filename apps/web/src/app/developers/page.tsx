"use client";

import { useState } from "react";
import { FadeIn } from "@/components/ui";
import {
  CONTRACTS,
  CHAIN_ID,
  RPC_URL,
  EXPLORER_URL,
  isPlaceholder,
  explorerAddressLink,
} from "@/lib/config";
import RegistryABI from "@/abi/VeilLaunchRegistry.json";
import VerifierABI from "@/abi/VeilLaunchVerifier.json";

const contracts = [
  { key: "registry", name: "VeilLaunchRegistry", address: CONTRACTS.registry.address, abi: RegistryABI },
  { key: "verifier", name: "VeilLaunchVerifier", address: CONTRACTS.verifier.address, abi: VerifierABI },
] as const;

const snippet = `import { createPublicClient, http, getContract } from "viem";
import { bscTestnet } from "viem/chains";

const client = createPublicClient({ chain: bscTestnet, transport: http("${RPC_URL}") });
const registry = getContract({
  client,
  address: "0x<REGISTRY_ADDRESS>",
  abi: VeilLaunchRegistryAbi,
});
const count = await registry.read.campaignCount();
const campaign = await registry.read.getCampaign([count - 1n]);`;

const curlSnippet = `curl -X POST ${RPC_URL} \\
  -H "Content-Type: application/json" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"eth_call","params":[
    {"to":"0x<VERIFIER_ADDRESS>","data":"0x<verifyProof-calldata>"},
    "latest"]}'`;

export default function DevelopersPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-10">
      <FadeIn>
        <h1 className="font-display text-3xl font-bold text-white">Developers</h1>
        <p className="mt-2 text-sm text-slate-400">
          Contract addresses, ABIs, and integration snippets for VeilLaunch on BNB Smart Chain
          Testnet (chain {CHAIN_ID}).
        </p>
      </FadeIn>

      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-white">Contract addresses</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {contracts.map((c) => {
            const placeholder = isPlaceholder(c.address);
            return (
              <div key={c.key} className="card space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-white">{c.name}</h3>
                  {placeholder ? (
                    <span className="badge border border-amber-500/40 bg-amber-500/10 text-amber-400">
                      Not deployed
                    </span>
                  ) : (
                    <span className="badge border border-emerald/40 bg-emerald/10 text-emerald">
                      Live
                    </span>
                  )}
                </div>
                <p className="mono text-slate-400">
                  {placeholder ? "0x… PLACEHOLDER — deployment scripts fill NEXT_PUBLIC_" + (c.key === "registry" ? "REGISTRY" : "VERIFIER") + "_ADDRESS" : c.address}
                </p>
                {!placeholder && (
                  <a href={explorerAddressLink(c.address)} target="_blank" rel="noreferrer" className="text-xs text-violet-soft underline">
                    View on {EXPLORER_URL.replace("https://", "")}
                  </a>
                )}
              </div>
            );
          })}
        </div>
        <p className="text-xs text-slate-500">
          RPC: <span className="mono">{RPC_URL}</span> · Explorer:{" "}
          <span className="mono">{EXPLORER_URL}</span>
        </p>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-white">ABI viewer</h2>
        {contracts.map((c) => (
          <AbiCard key={c.key} name={c.name} abi={c.abi} />
        ))}
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-white">Integration snippets</h2>
        <CodeBlock title="viem — read registry" code={snippet} />
        <CodeBlock title="curl — eth_call verifier" code={curlSnippet} />
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-white">Integration instructions</h2>
        <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-400">
          <li>Build the campaign whitelist tree with Poseidon2 commitments (packages/shared).</li>
          <li>
            Call <code className="mono text-violet-soft">VeilLaunchRegistry.createCampaign(name, merkleRoot, startTime, endTime)</code>{" "}
            from the creator wallet.
          </li>
          <li>Issue encrypted credentials to whitelisted participants.</li>
          <li>
            Participants generate a Noir proof with public inputs{" "}
            <code className="mono text-violet-soft">(campaignId, merkleRoot, nullifier)</code> and
            submit it via <code className="mono text-violet-soft">VeilLaunchVerifier.verifyProof</code>.
          </li>
          <li>
            OpenFour modules listen for <code className="mono text-violet-soft">ProofVerified</code>{" "}
            to unlock launch participation. The module schema lives in{" "}
            <code className="mono">packages/openfour/interfaces</code>.
          </li>
        </ol>
      </section>
    </div>
  );
}

function AbiCard({ name, abi }: { name: string; abi: readonly unknown[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card">
      <button
        className="flex w-full items-center justify-between text-left"
        onClick={() => setOpen(!open)}
      >
        <span className="font-semibold text-white">{name} ABI</span>
        <span className="text-xs text-slate-500">{open ? "Hide" : "Show"} ({abi.length} entries)</span>
      </button>
      {open && (
        <pre className="animate-fade-in mt-3 max-h-96 overflow-auto rounded-lg border border-white/10 bg-navy-950 p-4 text-[11px] leading-relaxed text-slate-300">
          {JSON.stringify(abi, null, 2)}
        </pre>
      )}
    </div>
  );
}

function CodeBlock({ title, code }: { title: string; code: string }) {
  return (
    <div className="card">
      <p className="label">{title}</p>
      <pre className="overflow-auto rounded-lg border border-white/10 bg-navy-950 p-4 text-[11px] leading-relaxed text-slate-300">
        {code}
      </pre>
    </div>
  );
}
