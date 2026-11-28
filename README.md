# Receipts

**What they said, and what the chain says.**

Solana projects make promises to win buyers: mint renounced, 0% tax, no backdoors, immutable contracts. Each one can be settled from public chain data in seconds, yet almost nobody checks. Receipts reads a project's website, docs and token description, quotes every checkable promise word for word, and puts it beside what the chain shows.

Live: https://receipts.vantapointlabs.com

Built during the Dev3pack Global Hackathon (27 to 29 November 2026).

## What a report looks like

One row per promise.

| They said | The chain says |
| --- | --- |
| The project's exact words and the page they were found on | The result, the value read, the account (with an explorer link) and the slot |

Every row ends in one of four results: **Holds**, **Contradicted by the chain**, **Partly holds**, or **Cannot be checked from public data**. There is no score. A page with no checkable promise gets "No checkable claims found", which is never shown as a clean result.

## The promises it checks

| As projects write it | What is read on Solana |
| --- | --- |
| "Mint renounced", "fixed supply" | Mint authority on the mint account |
| "Freeze authority revoked" | Freeze authority on the mint account |
| "0% tax", "no fees" | Token-2022 `TransferFeeConfig` on the mint; any fee above zero contradicts it |
| "No backdoors" | Token-2022 `PermanentDelegate`, `TransferHook`, `DefaultAccountState` (frozen) |
| "Immutable contracts" | Upgrade authority in the program's ProgramData account |
| "Total supply 1 billion" | Supply and decimals on the mint account |
| "Metadata locked" | The mutable flag on the token metadata |

SPL Token and Token-2022 mints are both read. Each check is one pure function in `src/lib/chain/checks.ts` that returns the result, the account, the raw value and the slot.

## How it works

1. **Read the pages.** Firecrawl scrapes the site and its docs to markdown. The token's own description is read from the metadata its mint points to. (`src/lib/claims/read.ts`)
2. **Cut the quote.** A language model returns the claim type, a value and the first and last words of the sentence. Code finds that span in the page text and cuts the quote. If the words are not on the page, the claim is dropped. The model never writes a quote and never decides a result. (`src/lib/claims/model.ts`, `src/lib/claims/spot.ts`)
3. **Read the chain.** The accounts are read from Solana mainnet and decoded byte by byte. (`src/lib/chain/accounts.ts`)
4. **Anchor the report.** The rows become the leaves of a Merkle tree (quote, claim type, chain value, account, slot). The root is written to our Anchor program on devnet. Anyone holding a report can recompute the root in the browser and look the record up; an edited report gives another address and nothing is there. (`src/lib/report/leaves.ts`, `src/lib/registry.ts`)

## Solana program

- Program (devnet): `7ut8vsTS4a9UNZDx5jZprS9vnkZa2D3xsWJZyVjSqdJb`
- Source: `programs/provenance_registry` (Anchor, Rust)
- One instruction, `anchor_receipt`, creates the record at the address derived from `["receipt", publisher, root]`.

Tokens live on mainnet, so they are read there. Records are written on devnet with test funds. Moving the records to mainnet is a setting.

## For agents

One MCP tool, `check_claims`. It takes a mint (or a project link) and returns the same report as JSON.

```bash
claude mcp add --transport http receipts https://receipts.vantapointlabs.com/api/mcp
```

The same check over HTTP, no key needed:

```bash
curl "https://receipts.vantapointlabs.com/api/check?mint=<token address>&format=agent"
```

## Run it

```bash
npm install
cp .env.example .env.local   # every key is optional
npm run dev                  # http://localhost:3000
npm test                     # 41 tests, on real mainnet account bytes
```

| Variable | What it switches on | Without it |
| --- | --- | --- |
| `FIRECRAWL_API_KEY` | Firecrawl reads the pages (JavaScript sites, docs) | plain fetch |
| `GEMINI_API_KEY` | the model points at the claims | fixed patterns point at them |
| `HELIUS_API_KEY` | Helius mainnet RPC | public Solana RPC |
| `SOLANA_DEVNET_SECRET_KEY` | writes report roots to devnet (a throwaway devnet key) | reports are not anchored |

The program: `npm run program:test` (Anchor 1.2, Rust tests with litesvm).

## What a report is not

It is a record of what was said and what the chain shows at a named slot. It is not advice, it does not judge a project, and it does not cover liquidity, locks or team holdings.

## Team

Timotej Cvikl, University of Ljubljana: computer science, software engineering.
Bernard Liu, University of Cambridge: IP and technology governance.

MIT licence.
