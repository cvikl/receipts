use anchor_lang::prelude::*;

#[error_code]
pub enum ProvenanceError {
    #[msg("Model id is empty or longer than 64 bytes")]
    InvalidModelId,
    #[msg("A receipt must commit to at least one leaf")]
    EmptyReceipt,
    #[msg("Root must not be all zeros")]
    ZeroRoot,
    #[msg("Only the receipt authority can revoke it")]
    Unauthorized,
    #[msg("Receipt is already revoked")]
    AlreadyRevoked,
}
