//! Provenance Registry
//!
//! Stores one small account per provenance receipt. The account address is a
//! PDA derived from the publisher (authority) and the receipt's Merkle root, so
//! anyone holding a receipt can recompute the address and check it on chain
//! without trusting the publisher's server.

pub mod constants;
pub mod error;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("7ut8vsTS4a9UNZDx5jZprS9vnkZa2D3xsWJZyVjSqdJb");

#[program]
pub mod provenance_registry {
    use super::*;

    /// Anchor a receipt: creates the PDA ["receipt", authority, root].
    /// Fails if this authority already anchored the same root.
    pub fn anchor_receipt(ctx: Context<AnchorReceipt>, args: AnchorReceiptArgs) -> Result<()> {
        crate::instructions::anchor_receipt::handle_anchor_receipt(ctx, args)
    }

    /// Mark a receipt as revoked (for example after a source was found to be
    /// wrong). The record stays on chain; only the flag and time change.
    pub fn revoke_receipt(ctx: Context<RevokeReceipt>) -> Result<()> {
        crate::instructions::revoke_receipt::handle_revoke_receipt(ctx)
    }
}
