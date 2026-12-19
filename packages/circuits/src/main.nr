// Veil: Merkle-membership + nullifier circuit.
//
// Public inputs: campaign_id, root, nullifier. The wallet address is NEVER a
// public input (no address anywhere), so proofs reveal nothing about identity.
//
// Commitment  C = poseidon2_permutation([COMMIT_DOMAIN,     secret, campaign_id])[0]
// Nullifier   N = poseidon2_permutation([NULLIFIER_DOMAIN,  secret, campaign_id])[0]
// Merkle walk: for each level i:
//   path_indices[i] == true  -> node is the RIGHT child: parent = P([sibling, node])[0]
//   path_indices[i] == false -> node is the LEFT  child: parent = P([node, sibling])[0]
// where P is the BN254 Poseidon2 permutation (state size 4, std::hash::poseidon2_permutation).
use std::hash::poseidon2_permutation;

// ASCII "VEIL_COMMIT"
global COMMIT_DOMAIN: Field = 0x5649454C5F434F4D4D4954;
// ASCII "VEIL_NULL"
global NULLIFIER_DOMAIN: Field = 0x5645494C5F4E554C4C;

global DEPTH: u32 = 20;
// Number of real nodes at each level for a 4-leaf demo tree (padded with
// zeros beyond); only used by the test helpers below.
global LEVEL_SIZES: [u32; 20] = [4, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];

fn main(
    secret: Field,
    path_elements: [Field; 20],
    path_indices: [bool; 20],
    campaign_id: pub Field,
    root: pub Field,
    nullifier: pub Field,
) {
    let commitment = poseidon2_permutation([COMMIT_DOMAIN, secret, campaign_id, 0])[0];
    let computed_nullifier = poseidon2_permutation([NULLIFIER_DOMAIN, secret, campaign_id, 0])[0];
    assert_eq(computed_nullifier, nullifier, "nullifier mismatch (wrong secret or campaign)");

    let mut node = commitment;
    for i in 0..DEPTH {
        let sibling = path_elements[i];
        node = if path_indices[i] {
            poseidon2_permutation([sibling, node, 0, 0])[0]
        } else {
            poseidon2_permutation([node, sibling, 0, 0])[0]
        };
    }
    assert_eq(node, root, "merkle root mismatch (non-member)");
}

// ------------------------------ test helpers ------------------------------

fn h_pair(a: Field, b: Field) -> Field {
    poseidon2_permutation([a, b, 0, 0])[0]
}

/// For the fixed 4-leaf demo tree: compute the Merkle path for leaf `idx`
/// through 20 levels (levels with a single node are padded with a zero sibling).
/// bits[i] = (idx >> i) & 1 -> true means node is right child at level i.
/// Returns (path_elements, path_indices, root).
fn build_path(leaves: [Field; 4], idx: u32) -> ([Field; 20], [bool; 20], Field) {
    let mut level: [Field; 4] = leaves;
    let mut path_elements: [Field; 20] = [0; 20];
    let mut path_indices: [bool; 20] = [false; 20];
    let mut node_idx = idx;
    for d in 0..DEPTH {
        let n = LEVEL_SIZES[d];
        let sib = if node_idx % 2 == 0 { node_idx + 1 } else { node_idx - 1 };
        path_elements[d] = if sib < n { level[sib] } else { 0 };
        path_indices[d] = node_idx % 2 == 1;
        // compute the next level (pairs; a lone node is padded with 0)
        let mut next: [Field; 4] = [0; 4];
        for j in 0..(n + 1) / 2 {
            let a = level[2 * j];
            let b = if (2 * j + 1) < n { level[2 * j + 1] } else { 0 };
            next[j] = h_pair(a, b);
        }
        level = next;
        node_idx = node_idx / 2;
    }
    (path_elements, path_indices, level[0])
}

fn test_commitment(secret: Field, campaign_id: Field) -> Field {
    poseidon2_permutation([COMMIT_DOMAIN, secret, campaign_id, 0])[0]
}
fn test_nullifier(secret: Field, campaign_id: Field) -> Field {
    poseidon2_permutation([NULLIFIER_DOMAIN, secret, campaign_id, 0])[0]
}

#[test]
fn test_valid_member_passes() {
    let secret = 12345;
    let campaign_id = 7;
    let secrets = [11111, 22222, secret, 44444];
    let mut leaves = [0; 4];
    for i in 0..4 {
        leaves[i] = test_commitment(secrets[i], campaign_id);
    }
    let path = build_path(leaves, 2);
    let nullifier = test_nullifier(secret, campaign_id);
    main(secret, path.0, path.1, campaign_id, path.2, nullifier);
}

#[test(should_fail)]
fn test_non_member_fails() {
    // real path, but a secret that was never committed into the tree
    let secret = 99999;
    let campaign_id = 7;
    let secrets = [11111, 22222, 33333, 44444];
    let mut leaves = [0; 4];
    for i in 0..4 {
        leaves[i] = test_commitment(secrets[i], campaign_id);
    }
    let path = build_path(leaves, 2);
    let nullifier = test_nullifier(secret, campaign_id);
    main(secret, path.0, path.1, campaign_id, path.2, nullifier);
}

#[test(should_fail)]
fn test_wrong_campaign_fails() {
    let secret = 12345;
    let campaign_id = 7;
    let secrets = [11111, 22222, secret, 44444];
    let mut leaves = [0; 4];
    for i in 0..4 {
        leaves[i] = test_commitment(secrets[i], campaign_id);
    }
    let path = build_path(leaves, 2);
    let nullifier = test_nullifier(secret, campaign_id);
    // different campaign than the tree/credentials were built for
    main(secret, path.0, path.1, campaign_id + 1, path.2, nullifier);
}

#[test(should_fail)]
fn test_modified_path_element_fails() {
    let secret = 12345;
    let campaign_id = 7;
    let secrets = [11111, 22222, secret, 44444];
    let mut leaves = [0; 4];
    for i in 0..4 {
        leaves[i] = test_commitment(secrets[i], campaign_id);
    }
    let mut path = build_path(leaves, 2);
    path.0[5] = path.0[5] + 1;
    let nullifier = test_nullifier(secret, campaign_id);
    main(secret, path.0, path.1, campaign_id, path.2, nullifier);
}

#[test(should_fail)]
fn test_wrong_indices_fail() {
    let secret = 12345;
    let campaign_id = 7;
    let secrets = [11111, 22222, secret, 44444];
    let mut leaves = [0; 4];
    for i in 0..4 {
        leaves[i] = test_commitment(secrets[i], campaign_id);
    }
    let mut path = build_path(leaves, 2);
    path.1[3] = !path.1[3];
    let nullifier = test_nullifier(secret, campaign_id);
    main(secret, path.0, path.1, campaign_id, path.2, nullifier);
}

#[test]
fn test_print_inputs() {
    let secret = 12345;
    let campaign_id = 7;
    let secrets = [11111, 22222, secret, 44444];
    let mut leaves = [0; 4];
    for i in 0..4 {
        leaves[i] = test_commitment(secrets[i], campaign_id);
    }
    let path = build_path(leaves, 2);
    let nullifier = test_nullifier(secret, campaign_id);
    let c0 = leaves[0];
    let c1 = leaves[1];
    let c2 = leaves[2];
    let c3 = leaves[3];
    let root = path.2;
    println(f"SECRET={secret}");
    println(f"CAMPAIGN={campaign_id}");
    println(f"C0={c0}");
    println(f"C1={c1}");
    println(f"C2={c2}");
    println(f"C3={c3}");
    println(f"ROOT={root}");
    println(f"NULLIFIER={nullifier}");
    for i in 0..20 {
        let pe = path.0[i];
        let pi = path.1[i];
        println(f"PE={pe}");
        println(f"PI={pi}");
    }
}
