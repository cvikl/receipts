use anchor_lang::prelude::*;

use crate::constants::MAX_MODEL_ID_LEN;

#[account]
#[derive(InitSpace)]
pub struct Receipt {
    /// Format version of the receipt.
    pub version: u8,
    /// Publisher who signed the anchoring transaction.
    pub authority: Pubkey,
    /// Merkle root over question, answer, metadata and every cited source chunk.
    pub root: [u8; 32],
    /// SHA-256 of the answer text (also inside the tree; stored for quick checks).
    pub answer_hash: [u8; 32],
    /// SHA-256 of the question text.
    pub question_hash: [u8; 32],
    /// Model that produced the answer, for example the id a provider gives its model.
    #[max_len(MAX_MODEL_ID_LEN)]
    pub model_id: String,
    /// Number of leaves in the Merkle tree.
    pub leaf_count: u16,
    /// Number of cited source chunks.
    pub source_count: u16,
    /// Cluster time when the receipt was anchored.
    pub anchored_at: i64,
    /// Slot when the receipt was anchored.
    pub slot: u64,
    /// 0 if valid, otherwise the cluster time of revocation.
    pub revoked_at: i64,
    pub bump: u8,
}

#[event]
pub struct ReceiptAnchored {
    pub authority: Pubkey,
    pub receipt: Pubkey,
    pub root: [u8; 32],
    pub answer_hash: [u8; 32],
    pub leaf_count: u16,
    pub source_count: u16,
    pub anchored_at: i64,
}

#[event]
pub struct ReceiptRevoked {
    pub authority: Pubkey,
    pub receipt: Pubkey,
    pub revoked_at: i64,
}
