"use client";

import { http, createConfig } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { injected, walletConnect } from "wagmi/connectors";

const wcProjectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;

export const walletConnectEnabled = Boolean(wcProjectId && wcProjectId.length > 0);

const connectors = [
  injected({ shimDisconnect: true }),
  ...(walletConnectEnabled
    ? [walletConnect({ projectId: wcProjectId as string, showQrModal: true })]
    : []),
];

export const wagmiConfig = createConfig({
  chains: [bscTestnet],
  connectors,
  transports: {
    [bscTestnet.id]: http("https://bsc-testnet-dataseed.bnbchain.org"),
  },
});
