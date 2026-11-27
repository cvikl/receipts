use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::ProvenanceError,
    state::{Receipt, ReceiptAnchored},
};

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct AnchorReceiptArgs {
    pub root: [u8; 32],
    pub answer_hash: [u8; 32],
    pub question_hash: [u8; 32],
    pub model_id: String,
    pub leaf_count: u16,
    pub source_count: u16,
}

#[derive(Accounts)]
#[instruction(args: AnchorReceiptArgs)]
pub struct AnchorReceipt<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + Receipt::INIT_SPACE,
        seeds = [RECEIPT_SEED, authority.key().as_ref(), args.root.as_ref()],
        bump
    )]
    pub receipt: Account<'info, Receipt>,
    pub system_program: Program<'info, System>,
}

pub fn handle_anchor_receipt(ctx: Context<AnchorReceipt>, args: AnchorReceiptArgs) -> Result<()> {
    require!(
        !args.model_id.is_empty() && args.model_id.len() <= MAX_MODEL_ID_LEN,
        ProvenanceError::InvalidModelId
    );
    require!(args.leaf_count > 0, ProvenanceError::EmptyReceipt);
    require!(args.root != [0u8; 32], ProvenanceError::ZeroRoot);

    let clock = Clock::get()?;
    let receipt = &mut ctx.accounts.receipt;
    receipt.version = RECEIPT_VERSION;
    receipt.authority = ctx.accounts.authority.key();
    receipt.root = args.root;
    receipt.answer_hash = args.answer_hash;
    receipt.question_hash = args.question_hash;
    receipt.model_id = args.model_id;
    receipt.leaf_count = args.leaf_count;
    receipt.source_count = args.source_count;
    receipt.anchored_at = clock.unix_timestamp;
    receipt.slot = clock.slot;
    receipt.revoked_at = 0;
    receipt.bump = ctx.bumps.receipt;

    emit!(ReceiptAnchored {
        authority: receipt.authority,
        receipt: receipt.key(),
        root: receipt.root,
        answer_hash: receipt.answer_hash,
        leaf_count: receipt.leaf_count,
        source_count: receipt.source_count,
        anchored_at: receipt.anchored_at,
    });
    msg!("provenance receipt anchored, {} leaves", receipt.leaf_count);
    Ok(())
}
