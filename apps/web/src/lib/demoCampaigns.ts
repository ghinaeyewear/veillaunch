export interface CampaignSummary {
  id: string;
  name: string;
  startTime: number;
  endTime: number;
  merkleRoot: string;
  demo?: boolean;
}

/** Displayed only when the registry is not deployed — always labelled DEMO. */
export const DEMO_CAMPAIGNS: CampaignSummary[] = [
  {
    id: "demo-1",
    name: "OpenFour Genesis Drop",
    startTime: Date.now() - 86400_000,
    endTime: Date.now() + 3 * 86400_000,
    merkleRoot: "0x0000000000000000000000000000000000000000000000000000000000000000",
    demo: true,
  },
  {
    id: "demo-2",
    name: "Veil Launchpad Pilot",
    startTime: Date.now() + 86400_000,
    endTime: Date.now() + 7 * 86400_000,
    merkleRoot: "0x0000000000000000000000000000000000000000000000000000000000000000",
    demo: true,
  },
];
