/**
 * Proof generation/verification for the veil_circuit.
 *
 * Pipeline:
 *  1. witness: build a Prover.toml from the circuit ABI inputs and run
 *     `nargo execute` (needs nargo on PATH; witness lands in
 *     packages/circuits/target/veil_circuit.gz).
 *  2. prove:   PRIMARY: local `bb` binary with `-t evm` (ultra_honk + keccak + ZK).
 *              These proofs are byte-compatible with the on-chain verifier
 *              packages/contracts/src/zk/UltraVerifier.sol generated from the
 *              same vk. FALLBACK: @aztec/bb.js (wasm) UltraHonkBackend with
 *              keccakZK if no local bb binary is found.
 *
 *  NOTE on bb 6.0.0 tooling skew: bb.js-wasm proofs and bb-CLI proofs have
 *  identical structure and identical VK bytes, but the two verifier
 *  implementations do not cross-accept each other's proofs (each accepts its
 *  own). Therefore the backend that produced a proof is recorded in
 *  ProofResult.backend and verifyProof() dispatches on it. Only `bb-cli`
 *  proofs are guaranteed on-chain compatible.
 */
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { MerklePath } from '@veil/shared/merkle.js';

export const CIRCUITS_DIR = path.resolve(
  new URL(import.meta.url).pathname,
  '../../../circuits',
);

export type ProofBackend = 'bb-cli' | 'bbjs-wasm';

export interface ProofInputs {
  secret: bigint;
  campaignId: bigint;
  root: bigint;
  nullifier: bigint;
  path_elements: bigint[];
  path_indices: boolean[];
}

export interface ProofResult {
  /** proof bytes */
  proof: Buffer;
  /** on-chain ordered public inputs [campaignId, root, nullifier] as 0x-hex */
  publicInputs: `0x${string}`[];
  /** which engine produced the proof (verifyProof dispatches on this) */
  backend: ProofBackend;
}

const fmt = (v: bigint) => v.toString();

/** Locate the local `bb` binary for the primary/fallback CLI path. */
function resolveBb(): string | null {
  if (process.env.BB_BIN) return process.env.BB_BIN;
  for (const p of ['/root/.bb/bb', `${process.env.HOME ?? ''}/.bb/bb`]) {
    try {
      fs.accessSync(p);
      return p;
    } catch { /* keep looking */ }
  }
  return null;
}

/** Build Prover.toml from circuit ABI inputs. */
export function buildProverToml(inputs: ProofInputs): string {
  if (inputs.path_elements.length !== 20 || inputs.path_indices.length !== 20) {
    throw new Error('path_elements/path_indices must have length 20');
  }
  return [
    `secret = "${fmt(inputs.secret)}"`,
    `campaign_id = "${fmt(inputs.campaignId)}"`,
    `root = "${fmt(inputs.root)}"`,
    `nullifier = "${fmt(inputs.nullifier)}"`,
    'path_elements = [',
    ...inputs.path_elements.map((p) => `  "${fmt(p)}",`),
    ']',
    'path_indices = [',
    ...inputs.path_indices.map((p) => `  ${p ? 'true' : 'false'},`),
    ']',
  ].join('\n') + '\n';
}

function readPublicInputsFile(file: string): `0x${string}`[] {
  const buf = fs.readFileSync(file);
  const text = buf.toString('utf8');
  const looksText = /^[\s0-9a-fx]+$/i.test(text) && text.includes('\n');
  if (looksText) {
    return text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => l.replace(/^0x/, '').padStart(64, '0'))
      .map((l) => `0x${l}`) as `0x${string}`[];
  }
  // binary: raw 32-byte field elements
  const out: `0x${string}`[] = [];
  for (let i = 0; i + 32 <= buf.length; i += 32) {
    out.push(`0x${buf.subarray(i, i + 32).toString('hex')}`);
  }
  return out;
}

/**
 * Generate the witness with `nargo execute`, then prove.
 * Primary: local bb binary (`-t evm`, on-chain compatible).
 * Fallback: @aztec/bb.js wasm (keccakZK).
 */
export async function generateProof(inputs: ProofInputs): Promise<ProofResult> {
  fs.mkdirSync(`${CIRCUITS_DIR}/target`, { recursive: true });
  fs.writeFileSync(`${CIRCUITS_DIR}/Prover.toml`, buildProverToml(inputs));
  execFileSync('nargo', ['execute'], {
    cwd: CIRCUITS_DIR,
    stdio: 'pipe',
    env: { ...process.env, TMPDIR: process.env.TMPDIR ?? '/root/tmp' },
  });
  const bytecode = JSON.parse(
    fs.readFileSync(`${CIRCUITS_DIR}/target/veil_circuit.json`, 'utf8'),
  ).bytecode;
  const witness = fs.readFileSync(`${CIRCUITS_DIR}/target/veil_circuit.gz`);

  const bb = resolveBb();
  if (bb) {
    try {
      return { ...proveWithLocalBb(bb, bytecode, witness), backend: 'bb-cli' };
    } catch (err) {
      console.warn(`[zk-client] local bb prove failed (${(err as Error).message}); falling back to bb.js wasm`);
    }
  } else {
    console.warn('[zk-client] no local bb binary found (set BB_BIN or ~/.bb/bb); using bb.js wasm. NOTE: wasm proofs are not on-chain compatible with bb 6.0.0 CLI verifiers.');
  }
  return { ...(await proveWithWasm(bytecode, witness)), backend: 'bbjs-wasm' };
}

async function proveWithWasm(bytecode: object, witness: Buffer): Promise<Omit<ProofResult, 'backend'>> {
  const { UltraHonkBackend, BarretenbergSync } = await import('@aztec/bb.js');
  const api = await BarretenbergSync.initSingleton();
  const backend = new UltraHonkBackend(bytecode as never, api as never);
  const { proof, publicInputs } = await backend.generateProof(witness, { keccakZK: true });
  // NOTE: do NOT destroy the BarretenbergSync singleton — bb.js reuses it.
  return {
    proof: Buffer.from(proof),
    publicInputs: publicInputs as `0x${string}`[],
  };
}

function proveWithLocalBb(bb: string, _bytecode: object, witness: Buffer): Omit<ProofResult, 'backend'> {
  const dir = `${CIRCUITS_DIR}/target/bb_local`;
  fs.mkdirSync(dir, { recursive: true });
  // copy nargo's circuit.json verbatim — bb expects nargo's exact JSON shape
  fs.copyFileSync(`${CIRCUITS_DIR}/target/veil_circuit.json`, `${dir}/circuit.json`);
  fs.writeFileSync(`${dir}/witness.gz`, witness);
  execFileSync(
    bb,
    ['prove', '-b', `${dir}/circuit.json`, '-w', `${dir}/witness.gz`, '-o', `${dir}/proof`, '--write_vk', '-t', 'evm'],
    { stdio: 'pipe', env: { ...process.env, TMPDIR: process.env.TMPDIR ?? '/root/tmp' } },
  );
  return {
    proof: fs.readFileSync(`${dir}/proof/proof`),
    publicInputs: readPublicInputsFile(`${dir}/proof/public_inputs`),
  };
}

/** Verify a proof with the engine that produced it (falls back to trying both). */
export async function verifyProof(
  bytecode: object,
  proof: Buffer,
  publicInputs: string[],
  backend: ProofBackend = 'bb-cli',
): Promise<boolean> {
  const tryWasm = async () => {
    const { UltraHonkBackend, BarretenbergSync } = await import('@aztec/bb.js');
    const api = await BarretenbergSync.initSingleton();
    const b = new UltraHonkBackend(bytecode as never, api as never);
    return b.verifyProof(
      {
        proof: new Uint8Array(proof),
        publicInputs: publicInputs as `0x${string}`[],
      },
      { keccakZK: true },
    );
  };
  const tryCli = () => {
    const bb = resolveBb();
    if (!bb) throw new Error('no local bb binary (set BB_BIN or install with bbup)');
    const dir = `${CIRCUITS_DIR}/target/bb_local`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${dir}/circuit.json`, JSON.stringify(bytecode)); // unused when vk exists
    fs.writeFileSync(`${dir}/verify_proof`, proof);
    fs.writeFileSync(
      `${dir}/verify_public_inputs`,
      Buffer.concat(publicInputs.map((p) => Buffer.from(p.replace(/^0x/, ''), 'hex'))),
    );
    // vk comes from the bytecode (written by a prior prove, or computed fresh)
    const vkFile = fs.existsSync(`${dir}/proof/vk`)
      ? `${dir}/proof/vk`
      : (() => {
          execFileSync(bb, ['write_vk', '-b', `${dir}/circuit.json`, '-t', 'evm', '-o', `${dir}/vkout`], { stdio: 'pipe' });
          return `${dir}/vkout/vk`;
        })();
    execFileSync(
      bb,
      ['verify', '-p', `${dir}/verify_proof`, '-i', `${dir}/verify_public_inputs`, '-k', vkFile, '-t', 'evm'],
      { stdio: 'pipe', env: { ...process.env, TMPDIR: process.env.TMPDIR ?? '/root/tmp' } },
    );
    return true;
  };

  const order: ProofBackend[] = backend === 'bb-cli' ? ['bb-cli', 'bbjs-wasm'] : ['bbjs-wasm', 'bb-cli'];
  const errors: string[] = [];
  for (const b of order) {
    try {
      if (b === 'bb-cli') return tryCli();
      return await tryWasm();
    } catch (err) {
      errors.push(`${b}: ${(err as Error).message}`);
    }
  }
  throw new Error(`verifyProof failed with all backends: ${errors.join(' | ')}`);
}

/** On-chain bytes32[] ordering: [campaignId, root, nullifier]. */
export function encodePublicInputs(
  campaignId: bigint,
  root: bigint,
  nullifier: bigint,
): `0x${string}`[] {
  const enc = (v: bigint) => '0x' + v.toString(16).padStart(64, '0') as `0x${string}`;
  return [enc(campaignId), enc(root), enc(nullifier)];
}

/** Full flow: inputs -> proof + on-chain public inputs. */
export async function createMembershipProof(
  secret: bigint,
  campaignId: bigint,
  path: MerklePath,
): Promise<ProofResult> {
  const { computeNullifier } = await import('./poseidon.js');
  return generateProof({
    secret,
    campaignId,
    root: path.root,
    nullifier: await computeNullifier(secret, campaignId),
    path_elements: path.path_elements,
    path_indices: path.path_indices,
  });
}
