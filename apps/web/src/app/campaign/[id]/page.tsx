import CampaignClient from "./CampaignClient";

export function generateStaticParams() {
  // Static export (GitHub Pages): pre-render the deployed demo campaign (id 7).
  return [{ id: "7" }];
}

export default function CampaignPage() {
  return <CampaignClient />;
}
