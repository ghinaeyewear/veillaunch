# veil_circuit

Depth-20 Poseidon2 Merkle-membership + nullifier circuit (Noir 1.0, bb backend).

- Commitment `C = poseidon2_permutation([COMMIT_DOMAIN, secret, campaignId, 0])[0]`,
  `COMMIT_DOMAIN = 0x5649454C5F434F4D4D4954` (ASCII "VEIL_COMMIT").
- Nullifier `N = poseidon2_permutation([NULLIFIER_DOMAIN, secret, campaignId, 0])[0]`,
  `NULLIFIER_DOMAIN = 0x5645494C5F4E554C4C` (ASCII "VEIL_NULL").
- Merkle walk over 20 levels: index bit true = node is the RIGHT child
  (parent = P([sibling, node, 0, 0])[0]); false = LEFT child.
- Public inputs: `campaign_id`, `root`, `nullifier`. No wallet address anywhere.

Noir 1.0's std `poseidon2_permutation` requires state size 4, so hashes are the
4-element permutation with a trailing zero; `@aztec/foundation`'s
`poseidon2Permutation` matches it exactly (verified against the circuit).

Commands (TMPDIR must point to a non-tiny fs):
```bash
export TMPDIR=/root/tmp PATH=/root/.nargo/bin:/root/.bb:$PATH
nargo test          # 5 tests, all pass
nargo compile       # target/veil_circuit.json
nargo execute       # witness -> target/veil_circuit.gz (needs Prover.toml)
bb prove -b target/veil_circuit.json -w target/veil_circuit.gz -o target/proof --write_vk -t evm
bb verify -p target/proof/proof -i target/proof/public_inputs -k target/proof/vk -t evm
bb write_solidity_verifier -k target/proof/vk -t evm -o ../../contracts/src/zk/UltraVerifier.sol
```

`test_print_inputs` regenerates the Prover.toml values used by the demo
(leaf index 2, secret 12345, campaign 7).
