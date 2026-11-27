use anchor_lang::prelude::*;

#[constant]
pub const RECEIPT_SEED: &[u8] = b"receipt";

/// Longest model identifier accepted, in bytes.
pub const MAX_MODEL_ID_LEN: usize = 64;

/// Receipt format version written by this program.
#[constant]
pub const RECEIPT_VERSION: u8 = 1;
