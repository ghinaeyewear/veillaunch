import { BarretenbergSync, UltraHonkBackend } from '@aztec/bb.js';
import fs from 'fs';
const api = await BarretenbergSync.initSingleton();
const bytecode = JSON.parse(fs.readFileSync('/root/veillaunch/packages/circuits/target/veil_circuit.json','utf8')).bytecode;
const b = new UltraHonkBackend(bytecode, api);
fs.writeFileSync('/root/tmp/vk_keccakzk6', await b.getVerificationKey({ keccakZK: true }));
