import { BarretenbergSync } from '@aztec/bb.js';
import fs from 'fs';
const api = await BarretenbergSync.initSingleton();
const vk = new Uint8Array(fs.readFileSync('/root/veillaunch/packages/circuits/target/proof_evm/vk'));
const h = await api.vkHash(vk);
console.log('wasm vkHash:', h);
