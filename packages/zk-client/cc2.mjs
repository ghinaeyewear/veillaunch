import { BarretenbergSync, UltraHonkBackend } from '@aztec/bb.js';
import fs from 'fs';
const api = await BarretenbergSync.initSingleton();
const bytecode = JSON.parse(fs.readFileSync('/root/veillaunch/packages/circuits/target/veil_circuit.json','utf8')).bytecode;
const b = new UltraHonkBackend(bytecode, api);
const proof = fs.readFileSync('/root/tmp/bb_evm_proof_le');
const pi = ['0x0000000000000000000000000000000000000000000000000000000000000007','0x1b53b56fc81b52904cb19264f3a4a9a0aa362188c845cc16c8869515d01ccaa3','0x211022a4999d76e7c2c24a7abdd96d7800059a0fbc160891865c7794180f4a15'];
console.log('bb.js verifies bb-binary evm proof (LE-swapped):', await b.verifyProof({ proof: new Uint8Array(proof), publicInputs: pi }, { keccakZK: true }));
