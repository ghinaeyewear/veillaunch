"use client";

import { useAccount, useConnect, useDisconnect, useChainId, useSwitchChain } from "wagmi";
import { shortAddress, CHAIN_ID } from "@/lib/config";
import { Spinner } from "./Spinner";

export function WalletButton() {
  const { address, isConnected } = useAccount();
  const { connect, connectors, isPending, error } = useConnect();
  const { disconnect } = useDisconnect();
  const chainId = useChainId();
  const { switchChain, isPending: switching } = useSwitchChain();

  if (isConnected && address) {
    const wrongChain = chainId !== CHAIN_ID;
    return (
      <div className="flex items-center gap-2">
        {wrongChain && (
          <button
            className="badge border border-amber-500/40 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20"
            onClick={() => switchChain({ chainId: CHAIN_ID })}
            disabled={switching}
          >
            Switch to BSC Testnet
          </button>
        )}
        <span className="mono rounded-lg border border-white/10 bg-navy-800 px-3 py-1.5 text-slate-300">
          {shortAddress(address)}
        </span>
        <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => disconnect()}>
          Disconnect
        </button>
      </div>
    );
  }

  const injected = connectors.find((c) => c.type === "injected");
  const wc = connectors.find((c) => c.type === "walletConnect");

  return (
    <div className="flex items-center gap-2">
      {error && <span className="text-xs text-red-400 max-w-[220px] truncate">{error.message}</span>}
      {injected && (
        <button className="btn-primary !px-4 !py-2" onClick={() => connect({ connector: injected })} disabled={isPending}>
          {isPending ? <Spinner /> : null}
          MetaMask
        </button>
      )}
      {wc && (
        <button className="btn-ghost !px-4 !py-2" onClick={() => connect({ connector: wc })} disabled={isPending}>
          WalletConnect
        </button>
      )}
    </div>
  );
}
