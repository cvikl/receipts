use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::ProvenanceError,
    state::{Receipt, ReceiptRevoked},
};

#[derive(Accounts)]
pub struct RevokeReceipt<'info> {
    pub authority: Signer<'info>,
    #[account(
        mut,
        seeds = [RECEIPT_SEED, receipt.authority.as_ref(), receipt.root.as_ref()],
        bump = receipt.bump,
        has_one = authority @ ProvenanceError::Unauthorized
    )]
    pub receipt: Account<'info, Receipt>,
}

pub fn handle_revoke_receipt(ctx: Context<RevokeReceipt>) -> Result<()> {
    let receipt = &mut ctx.accounts.receipt;
    require!(receipt.revoked_at == 0, ProvenanceError::AlreadyRevoked);
    let now = Clock::get()?.unix_timestamp;
    // A localnet clock can read 0; keep the flag non-zero either way.
    receipt.revoked_at = if now > 0 { now } else { 1 };
    emit!(ReceiptRevoked {
        authority: receipt.authority,
        receipt: receipt.key(),
        revoked_at: receipt.revoked_at,
    });
    Ok(())
}
