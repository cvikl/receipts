# Provenance Receipts

Every AI answer gets a receipt on Solana that proves which passages it cited, so a lawyer or auditor can check it later.

Built during the Dev3pack Global Hackathon (27 to 29 November 2026). All code in this repository was written during the hackathon; before it there was a written concept only.

- Live demo: https://receipts.vantapointlabs.com
- Program on Solana devnet: [`7ut8vsTS4a9UNZDx5jZprS9vnkZa2D3xsWJZyVjSqdJb`](https://explorer.solana.com/address/7ut8vsTS4a9UNZDx5jZprS9vnkZa2D3xsWJZyVjSqdJb?cluster=devnet)
- One anchored receipt: [transaction `4jUtWHQu…6Pkv`](https://explorer.solana.com/tx/4jUtWHQuESqZbqWo27mASJUaP2nk8mo5n5f4Mw4tYdm39gicTzJYU9UbTXjRD2hEKEhqbDKkE9Bs4Xjfn6qQ6Pkv?cluster=devnet), [receipt account `6UAyqXUX…NqQ3`](https://explorer.solana.com/address/6UAyqXUXCsUgqmPoPRJ5F6eUqqSfRDsibm6ctVB4NqQ3?cluster=devnet)

## Result

| | |
| --- | --- |
| Tampered copies rejected | **1101 of 1101** |
| False passes | **0** |
| Harmless variations still valid | **84 of 84** (0 false alarms) |
| Inclusion proofs verified, forged proofs rejected | 27 of 27, 27 of 27 |

`npm run bench` reproduces these numbers in about half a second. The run is seeded, so every machine gets the same cases. Try `npm run bench -- --seed 7` for other positions.

The inputs are 14 receipts over two document sets: five articles of the EU General Data Protection Regulation (real public law, 29 paragraphs, 10 questions) and an invented contract pack (19 paragraphs, 4 questions). The 16 kinds of tampering run from one changed digit, a Cyrillic look-alike letter and an invisible character, to a forged receipt that was rebuilt to be consistent with an edited source. The harmless variations are the ones a careful reader would not call a change: Windows line endings, another document order, an unrelated document added or edited, a changed title. The cases are in [`src/lib/bench.ts`](src/lib/bench.ts).

The benchmark models the on-chain registry as a set of anchored roots so that it runs offline. The same check against the live program is the recorded run on the first screen of the demo, and the button under it that reads devnet from your browser.

## For the judge

1. Open the demo and press **Replay a real run**. One question over the GDPR articles, the answer with its source, the receipt anchored on devnet, then the same check on a copy where 72 hours was changed to 96.
2. Press **Check both on devnet now**. Your browser re-hashes both copies and reads the chain itself. The untouched copy is found. The edited copy leads to an address with nothing in it.
3. Open **Change a word yourself**, edit any cited paragraph and press Verify.

To run everything locally: `npm install && npm test && npm run bench && npm run dev`.

## The problem

An AI system reads your contracts and tells you the notice period is 90 days. Six months later someone asks where that came from. The documents may have been edited since, the model may have been swapped, and the only record is a log on the vendor's own server. Nobody outside can check it.

In legal, compliance and audit work that is not good enough. The person who relies on the answer needs to show, later and to a third party, exactly which passages it was drawn from and that those passages have not changed.

## How it works

1. You ask a question over a set of documents. Each document is split into paragraphs in a fixed way, so anyone gets the same paragraphs and the same hashes.
2. The answerer picks the passages that support an answer and cites them by number. With no API key it quotes them word for word; with a key a language model writes the answer and must cite.
3. The app builds the receipt: one leaf for the question, one for the answer, one for the model and time, one per cited document and one per cited passage, then a Merkle root over the leaves.
4. The root is anchored on Solana. The registry program creates a small account at an address derived from the publisher's key and the root.
5. To verify, the browser re-hashes the documents you hold, rebuilds the root, derives the account address from that root and reads it from a Solana RPC node. Change one number in one cited paragraph and the root changes, the address changes, and nothing is found there.

A receipt also gives an inclusion proof for a single source, so you can show that one passage was cited without showing the others.

## What Solana does here

- **An Anchor program** ([`programs/provenance_registry`](programs/provenance_registry/src/lib.rs)) with two instructions: `anchor_receipt` creates the record, `revoke_receipt` marks it as withdrawn without deleting it.
- **Program derived addresses.** The record lives at `["receipt", publisher, root]`. The content is the lookup key: there is no index, no database and no server between the verifier and the record. An edited document derives a different address, and that address is empty.
- **Verification over plain RPC.** The verifier calls `getAccountInfo` from the browser and decodes the account itself ([`src/lib/solana.ts`](src/lib/solana.ts)).
- **Memo program** as a fallback on clusters where the registry is not deployed.

The on-chain account stores the root, the answer hash, the question hash, the model id, the leaf and source counts, the time, the slot and a revoked flag. No document text and no answer text goes on chain.

## Real input

The default document set is Regulation (EU) 2016/679, Articles 12, 17, 33, 34 and 83, English text as originally adopted, taken from legislation.gov.uk on 28 November 2026 (for example [Article 33](https://www.legislation.gov.uk/eur/2016/679/article/33/adopted)). The wording is unchanged; one numbered paragraph of an article is one citable passage. The second set, a contract pack, is invented and labelled as such.

## Architecture

```
src/lib/            receipt core, runs in the browser and in Node
  documents.ts      paragraph chunking and document hash
  hash.ts           text normalisation and SHA-256
  merkle.ts         Merkle tree with RFC 6962 style prefixes, proofs
  receipt.ts        receipt format prov-receipt/1, leaves, root
  verify.ts         off-chain check: rebuild everything from the raw texts
  solana.ts         instruction encoding, account decoding, on-chain check
  retrieve.ts       BM25 passage ranking
  answer.ts         offline extractive answerer and citation handling
  llm.ts            optional hosted language model answerer
  bench.ts          the seeded tamper benchmark
  docsets.ts        the document sets (GDPR articles, contract pack)
  recorded-run.json the devnet run the first screen replays
  examples.json     receipts anchored ahead of time, for the verifier
src/lib/server/     signer, anchoring, receipt store (server only)
src/app/            Next.js app: first screen with the replay, verifier, four API routes
programs/provenance_registry/   Anchor program (Rust)
scripts/            command line: benchmark, anchor a demo receipt, verify a file, record a run
tests/              unit tests for the core, the server helpers and the benchmark
```

## Run locally

Needs Node 20 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. With no configuration the app talks to devnet and answers with the offline answerer. The replay, the live check and the verifier work at once. Anchoring a new receipt needs a signer, see the next section.

## Tests

```bash
npm test               # hashing, chunking, Merkle proofs, receipts, tamper cases, signer, benchmark
npm run bench          # the tamper benchmark with its table
npm run typecheck
npm run build
npm run program:test   # Rust tests for the program, needs the Solana and Anchor toolchain
```

## Devnet

The demo signs with a throwaway key that never holds real funds. Mainnet is refused in code: by cluster name, by RPC URL and by genesis hash.

```bash
mkdir -p .devnet
solana-keygen new --no-bip39-passphrase -o .devnet/devnet-only-throwaway.json
npm run devnet:fund-info      # prints the address and the balance
```

Fund the address with test SOL at https://faucet.solana.com (choose devnet). Then:

```bash
npm run demo:anchor           # answer, receipt, anchor, verify, tamper, verify again
npm run demo:verify -- data/receipts/<file>.json
npm run devnet:record         # re-record the run the first screen replays
```

`demo:anchor` uses the registry program when it is deployed on the cluster and the Memo program otherwise. Add `-- --memo` or `-- --program` to choose.

To deploy the program under your own id (about 1 test SOL of rent): `npm run program:build`, then `npm run devnet:deploy`. For a local chain instead of devnet: `npm run localnet` in one terminal, then `SOLANA_CLUSTER=localnet npm run demo:anchor`.

## Hosting

The app is a Next.js server and ships as one container image.

```bash
docker build -t receipts .
docker run -p 3000:3000 -e SOLANA_CLUSTER=devnet receipts
```

`deploy/` holds the compose file and the Caddy site used for the hosted demo. Settings, all optional, are listed in [`.env.example`](.env.example):

| Name | What it does |
| --- | --- |
| `SOLANA_CLUSTER` | `devnet` (default) or `localnet` |
| `SOLANA_RPC_URL` | custom RPC endpoint; mainnet URLs are refused |
| `SOLANA_DEVNET_SECRET_KEY` | content of the throwaway keypair file, a JSON array of 64 numbers; turns on the server's Anchor button |
| `RECEIPTS_DIR` | folder for anchored receipts (the container uses `/data`) |
| `ANTHROPIC_API_KEY`, `LLM_MODEL` | turn on the language model answerer |

Without `SOLANA_DEVNET_SECRET_KEY` the hosted app still answers, builds receipts, replays and verifies. Visitors can anchor from their own wallet (any injected Solana wallet set to devnet). With the variable set, the server anchors with the throwaway key. Only ever put a devnet throwaway key there: a public demo that signs for visitors will have its test SOL spent by visitors. The route has a small rate limit and a balance check, nothing more.

## Limits

- This is a hackathon build on devnet. It has not been audited.
- A receipt proves that an answer cited these exact passages and that they have not changed since. It does not prove that the answer is correct, or that the model really used those passages rather than only citing them.
- The offline answerer quotes sentences; it does not reason. It is there so the demo runs with no API key.
- Chunks are paragraphs. Moving a paragraph inside a document changes its index and is reported as a change, with a note saying where the passage now sits.
- Detection rests on SHA-256, so the benchmark's 1101 of 1101 is what the design should give. What the benchmark really tests is that no path through the code skips a check, and that harmless variations are not flagged.
- The receipt store on the server is a convenience for share links. The record is the receipt file you download and the root on chain.
- Memo mode shows that a key signed a root at a time. It has no revoke and no account to look up by root, so it needs the transaction signature from the receipt.
- The publisher key is a single key. There is no key rotation and no identity layer on top of it yet.

## Team

Timotej Cvikl (University of Ljubljana; computer science, software engineering) and Bernard Liu (University of Cambridge; IP and technology governance).

## Licence

MIT, see [LICENSE](LICENSE).
