/**
 * Credential JSON schema shared between the credential issuer and the holder:
 *   { campaignId, secret, path_elements, path_indices, commitment }
 */
export interface VeilCredential {
  campaignId: string; // decimal string of the campaign id Field
  secret: string; // decimal string — NEVER store this file unencrypted
  path_elements: string[]; // 20 decimal strings
  path_indices: boolean[]; // 20 booleans
  commitment: string; // decimal string (the leaf in the campaign tree)
}

export const CIRCUIT_DEPTH = 20;

export function validateCredential(c: unknown): c is VeilCredential {
  const cred = c as VeilCredential;
  if (typeof cred !== 'object' || cred === null) return false;
  return (
    typeof cred.campaignId === 'string' &&
    typeof cred.secret === 'string' &&
    Array.isArray(cred.path_elements) &&
    cred.path_elements.length === CIRCUIT_DEPTH &&
    cred.path_elements.every((x) => typeof x === 'string') &&
    Array.isArray(cred.path_indices) &&
    cred.path_indices.length === CIRCUIT_DEPTH &&
    cred.path_indices.every((x) => typeof x === 'boolean') &&
    typeof cred.commitment === 'string'
  );
}
