/**
 * CSV parsing for campaign member lists. Expected header:
 *   address,secret,campaign_id
 * `address` is only used for delivery/record-keeping; it is never an input to
 * the ZK circuit. Commitment computation is injected by the caller (zk-client)
 * because the shared package must stay dependency-free.
 */
export interface MemberRow {
  address: string;
  secret: bigint;
  campaignId: bigint;
}

export function parseMemberCsv(csv: string): MemberRow[] {
  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return [];
  const header = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const idxAddr = header.indexOf('address');
  const idxSecret = header.indexOf('secret');
  const idxCampaign = header.indexOf('campaign_id');
  if (idxAddr === -1 || idxSecret === -1 || idxCampaign === -1) {
    throw new Error('CSV must have header: address,secret,campaign_id');
  }
  return lines.slice(1).map((line) => {
    const cols = line.split(',').map((c) => c.trim());
    return {
      address: cols[idxAddr],
      secret: BigInt(cols[idxSecret]),
      campaignId: BigInt(cols[idxCampaign]),
    };
  });
}

export async function csvToCommitments(
  csv: string,
  computeCommitment: (secret: bigint, campaignId: bigint) => Promise<bigint>,
): Promise<{ rows: MemberRow[]; commitments: bigint[] }> {
  const rows = parseMemberCsv(csv);
  const commitments: bigint[] = [];
  for (const row of rows) {
    commitments.push(await computeCommitment(row.secret, row.campaignId));
  }
  return { rows, commitments };
}
