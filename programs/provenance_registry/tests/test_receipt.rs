use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    provenance_registry::{AnchorReceiptArgs, Receipt, RECEIPT_SEED},
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

fn setup() -> (LiteSVM, Keypair) {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(
        env!("CARGO_TARGET_TMPDIR"),
        "/../deploy/provenance_registry.so"
    ));
    svm.add_program(provenance_registry::id(), bytes).unwrap();
    let payer = Keypair::new();
    svm.airdrop(&payer.pubkey(), 1_000_000_000).unwrap();
    (svm, payer)
}

fn pda(authority: &Pubkey, root: &[u8; 32]) -> Pubkey {
    Pubkey::find_program_address(
        &[RECEIPT_SEED, authority.as_ref(), root.as_ref()],
        &provenance_registry::id(),
    )
    .0
}

fn args(root: [u8; 32], model: &str, leaves: u16) -> AnchorReceiptArgs {
    AnchorReceiptArgs {
        root,
        answer_hash: [2u8; 32],
        question_hash: [3u8; 32],
        model_id: model.to_string(),
        leaf_count: leaves,
        source_count: leaves.saturating_sub(3),
    }
}

fn send(svm: &mut LiteSVM, payer: &Keypair, ix: Instruction) -> bool {
    let blockhash = svm.latest_blockhash();
    let msg = Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &blockhash);
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[payer]).unwrap();
    let ok = svm.send_transaction(tx).is_ok();
    svm.expire_blockhash();
    ok
}

fn anchor_ix(payer: &Pubkey, a: AnchorReceiptArgs) -> Instruction {
    let receipt = pda(payer, &a.root);
    Instruction::new_with_bytes(
        provenance_registry::id(),
        &provenance_registry::instruction::AnchorReceipt { args: a }.data(),
        provenance_registry::accounts::AnchorReceipt {
            authority: *payer,
            receipt,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

fn revoke_ix(signer: &Pubkey, receipt: Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        provenance_registry::id(),
        &provenance_registry::instruction::RevokeReceipt {}.data(),
        provenance_registry::accounts::RevokeReceipt {
            authority: *signer,
            receipt,
        }
        .to_account_metas(None),
    )
}

fn read(svm: &LiteSVM, key: &Pubkey) -> Receipt {
    let acc = svm.get_account(key).unwrap();
    let mut data: &[u8] = &acc.data;
    Receipt::try_deserialize(&mut data).unwrap()
}

#[test]
fn anchors_receipt_at_pda() {
    let (mut svm, payer) = setup();
    let root = [7u8; 32];
    assert!(send(&mut svm, &payer, anchor_ix(&payer.pubkey(), args(root, "offline-extractive-bm25/v1", 6))));
    let r = read(&svm, &pda(&payer.pubkey(), &root));
    assert_eq!(r.root, root);
    assert_eq!(r.authority, payer.pubkey());
    assert_eq!(r.answer_hash, [2u8; 32]);
    assert_eq!(r.question_hash, [3u8; 32]);
    assert_eq!(r.model_id, "offline-extractive-bm25/v1");
    assert_eq!(r.leaf_count, 6);
    assert_eq!(r.source_count, 3);
    assert_eq!(r.revoked_at, 0);
    assert_eq!(r.version, 1);
}

#[test]
fn same_root_twice_fails() {
    let (mut svm, payer) = setup();
    let root = [9u8; 32];
    assert!(send(&mut svm, &payer, anchor_ix(&payer.pubkey(), args(root, "m", 4))));
    assert!(!send(&mut svm, &payer, anchor_ix(&payer.pubkey(), args(root, "m", 4))));
}

#[test]
fn rejects_bad_input() {
    let (mut svm, payer) = setup();
    assert!(!send(&mut svm, &payer, anchor_ix(&payer.pubkey(), args([0u8; 32], "m", 4))));
    assert!(!send(&mut svm, &payer, anchor_ix(&payer.pubkey(), args([1u8; 32], "", 4))));
    assert!(!send(&mut svm, &payer, anchor_ix(&payer.pubkey(), args([1u8; 32], &"x".repeat(65), 4))));
    assert!(!send(&mut svm, &payer, anchor_ix(&payer.pubkey(), args([1u8; 32], "m", 0))));
}

#[test]
fn only_authority_can_revoke() {
    let (mut svm, payer) = setup();
    let root = [5u8; 32];
    assert!(send(&mut svm, &payer, anchor_ix(&payer.pubkey(), args(root, "m", 4))));
    let key = pda(&payer.pubkey(), &root);

    let stranger = Keypair::new();
    svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();
    assert!(!send(&mut svm, &stranger, revoke_ix(&stranger.pubkey(), key)));
    assert_eq!(read(&svm, &key).revoked_at, 0);

    assert!(send(&mut svm, &payer, revoke_ix(&payer.pubkey(), key)));
    assert!(read(&svm, &key).revoked_at != 0);
    assert!(!send(&mut svm, &payer, revoke_ix(&payer.pubkey(), key)));
}
