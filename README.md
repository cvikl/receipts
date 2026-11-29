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

## What we found

On 28 and 29 November 2026 we ran Receipts over 543 Solana tokens that list their own website (taken from DexScreener's public search and latest-profile results). 401 pages had readable text and 48 tokens made at least one checkable promise: 75 promises in all. 68 hold, 3 partly hold (the supply is lower than stated because tokens were burned), none is contradicted by the chain, 3 sit on pages that do not name the token, and 1 could not be checked. No real token in this sample broke a promise, so the contradicted reports on the site are test tokens we created on devnet, labelled as such.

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

1. **Read the pages.** With `FIRECRAWL_API_KEY` set, Firecrawl scrapes the site and its docs to markdown; without it a plain fetch reads the visible text. The token's own description is read from the metadata its mint points to. (`src/lib/claims/read.ts`)
2. **Cut the quote.** A spotter points at the sentence: with `GEMINI_API_KEY` set, a language model returns the claim type, a value and the first and last words; without it, fixed patterns do. Code finds that span in the page text and cuts the quote. If the words are not on the page, the claim is dropped. The spotter never writes a quote and never decides a result. (`src/lib/claims/model.ts`, `src/lib/claims/spot.ts`)
3. **Read the chain.** Our server reads the accounts from Solana mainnet and decodes them byte by byte. A promise only counts against a token when the page names that token's address. (`src/lib/chain/accounts.ts`)
4. **Anchor the report.** The rows become the leaves of a Merkle tree (quote, claim type, chain value, account, slot). The root is written to our Anchor program on devnet. Anyone holding a report can recompute the root in the browser and look the record up; an edited report gives another address and nothing is there. (`src/lib/report/leaves.ts`, `src/lib/registry.ts`)

## Solana program

- Program (devnet): `7ut8vsTS4a9UNZDx5jZprS9vnkZa2D3xsWJZyVjSqdJb`
- Source: `programs/provenance_registry` (Anchor, Rust)
- One instruction, `anchor_receipt`, creates the record at the address derived from `["receipt", publisher, root]`.

Tokens live on mainnet, so they are read there. The program stores only the root of each report, on devnet, with test funds; while on devnet it is upgradeable by our key.

What `/api/status` on the live site reports at any moment (reader, spotter, RPC) is what is running; the home page shows the same.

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
npm test                     # decoders and checks run on real mainnet account bytes
npm run concept:check        # one probe per line of the agreed scope, against the live site
```

| Variable | What it switches on | Without it |
| --- | --- | --- |
| `FIRECRAWL_API_KEY` | Firecrawl reads the pages (JavaScript sites, docs) | plain fetch |
| `GEMINI_API_KEY` | the model points at the claims | fixed patterns point at them |
| `HELIUS_API_KEY` | Helius RPC for mainnet reads and devnet writes | public Solana RPC |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase caches every report by mint (table `reports`) | reports are kept on local disk only |
| `SOLANA_DEVNET_SECRET_KEY` | writes report roots to devnet (a throwaway devnet key) | reports are not anchored |

The program: `npm run program:test` (Anchor 1.2, Rust tests with litesvm).

## What a report is not

It is a record of what was said and what the chain shows at a named slot. It is not advice, it does not judge a project, and it does not cover liquidity, locks or team holdings.

## Test tokens

The site has three test project pages (`/demo/moonpup`, `/demo/harbor`, `/demo/clearwater`) for test tokens we created on devnet, so a full report with contradicted promises can be shown without pointing at a real project. They are labelled as test tokens on the page and in every report.

## Earlier work

Synapsis, our entry to the Oxbridge AI Race (October 2026), is earlier work. No code from it is used here.

## Team

Timotej Cvikl, University of Ljubljana: computer science, software engineering.
Bernard Liu, University of Cambridge: IP and technology governance.

MIT licence.
