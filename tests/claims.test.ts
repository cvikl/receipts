// The quote rule: a spotter only points, code cuts. A quote is always a slice of the page text.
import { describe, expect, it } from "vitest";

import { pointersFromModel } from "@/lib/claims/model";
import { htmlToText, markdownToText, metadataUrls, publicUrl } from "@/lib/claims/read";
import { cut, locate, spotAll, spotWithPatterns } from "@/lib/claims/spot";
import { CLAIM_TYPES, RESULT_LABEL, type Source } from "@/lib/claims/types";

const page = (text: string, kind: Source["kind"] = "website"): Source => ({ url: "https://example.org/", kind, reader: "fetch", title: "", text });

const SITE = `MoonPup is the friendliest dog on Solana.
Tokenomics: Total supply 1,000,000,000 MOONPUP. 0% tax on every buy and sell.
Mint authority revoked and freeze authority revoked at launch, so we can't freeze wallets.
Our contracts are immutable. Metadata is locked forever. No hidden functions.
Is the liquidity locked? We will renounce ownership soon.`;

describe("pattern spotter", () => {
  const claims = cut(page(SITE), spotWithPatterns(SITE), "patterns");

  it("finds each claim type the page states", () => {
    expect(claims.map((c) => c.type).sort()).toEqual([...CLAIM_TYPES].sort());
  });

  it("every quote is a slice of the page text", () => {
    for (const c of claims) {
      expect(SITE.slice(c.start, c.end)).toBe(c.quote);
      expect(SITE.includes(c.quote)).toBe(true);
    }
  });

  it("reads the supply figure as written", () => {
    expect(claims.find((c) => c.type === "total_supply")!.value).toBe("1,000,000,000");
  });

  it("a share of the supply is not a supply figure", () => {
    expect(spotWithPatterns("5% OF TOTAL SUPPLY · 5 FUTURE UNLOCKS · VIA STREAMFLOW")).toEqual([]);
    expect(spotWithPatterns("Team holds 10% of total supply.")).toEqual([]);
    expect(spotWithPatterns("Total supply: 1B")[0].value).toBe("1 B");
    expect(spotWithPatterns("Max supply is 21 million")[0].value).toBe("21 million");
    expect(spotWithPatterns("1,000,000,000 total supply")[0].value).toBe("1,000,000,000");
    expect(spotWithPatterns("Total Supply 420690000000")[0].value).toBe("420690000000");
  });

  it("a dot inside a word does not cut the sentence", () => {
    const text = "Launched on pump.fun, where token metadata is immutable once created. Version 2.0 is live.";
    const [c] = cut(page(text), spotWithPatterns(text), "patterns");
    expect(c.quote).toBe("Launched on pump.fun, where token metadata is immutable once created.");
  });

  it("a sentence reporting what someone else says is not the project's promise", () => {
    expect(spotWithPatterns("Pump.fun says token metadata is immutable once created.")).toEqual([]);
    expect(spotWithPatterns("According to the launchpad, the mint authority is revoked.")).toEqual([]);
    expect(spotWithPatterns("Token metadata is immutable.")).toHaveLength(1);
  });

  it("skips questions, plans and negations", () => {
    expect(spotWithPatterns("Is the mint renounced?")).toEqual([]);
    expect(spotWithPatterns("We will burn the mint authority soon.")).toEqual([]);
    expect(spotWithPatterns("The mint authority is not yet revoked.")).toEqual([]);
    expect(spotWithPatterns("A nice dog coin for everyone.")).toEqual([]);
  });

  it("'all authorities' is marked so both authorities get checked", () => {
    const [p] = spotWithPatterns("Contract renounced.");
    expect(p.type).toBe("mint_renounced");
    expect(p.value).toBe("all");
  });

  it("a long sentence is narrowed to a window that is still a slice", () => {
    const long = `${"word ".repeat(120)}the mint authority is revoked ${"tail ".repeat(120)}`;
    const [c] = cut(page(long), spotWithPatterns(long), "patterns");
    expect(c.quote.length).toBeLessThanOrEqual(300);
    expect(long.includes(c.quote)).toBe(true);
    expect(c.quote).toContain("mint authority is revoked");
  });
});

describe("model spotter: the model never writes the quote", () => {
  it("cuts the span the model points at", () => {
    const [p] = pointersFromModel(SITE, [{ claim_type: "zero_tax", first_words: "0% tax on", last_words: "buy and sell." }]);
    expect(SITE.slice(p.start, p.end)).toBe("0% tax on every buy and sell.");
  });

  it("drops a claim whose words are not on the page", () => {
    expect(pointersFromModel(SITE, [{ claim_type: "zero_tax", first_words: "Liquidity is burned", last_words: "forever and ever." }])).toEqual([]);
    expect(pointersFromModel(SITE, [{ claim_type: "zero_tax", first_words: "0% tax on", last_words: "words that are absent" }])).toEqual([]);
  });

  it("the model's spot becomes the whole sentence, and reported speech or plans are dropped", () => {
    const text = "Welcome. Pump.fun says token metadata is immutable once created and that the contract is renounced. Our mint authority is revoked for good. We will lock the metadata soon.";
    const rows = [
      { claim_type: "metadata_locked", first_words: "Pump.fun says token", last_words: "created and that" },
      { claim_type: "mint_renounced", first_words: "mint authority is", last_words: "is revoked" },
      { claim_type: "freeze_revoked", first_words: "We will lock", last_words: "metadata soon." },
    ];
    const out = pointersFromModel(text, rows);
    expect(out).toHaveLength(1);
    expect(text.slice(out[0].start, out[0].end)).toBe("Our mint authority is revoked for good.");
  });

  it("a label and its value on separate lines are quoted together, and figures come from the page", () => {
    const text = "Tokenomics\nTotal Supply\n989,676,807\nContract\nRenounced\nTax\n0%";
    const out = pointersFromModel(text, [
      { claim_type: "total_supply", value: "5 trillion", first_words: "Total Supply", last_words: "989,676,807" },
      { claim_type: "mint_renounced", first_words: "Contract", last_words: "Renounced" },
    ]);
    expect(text.slice(out[0].start, out[0].end)).toBe("Total Supply\n989,676,807");
    expect(out[0].value).toBe("989,676,807"); // read from the quote, not the model's "5 trillion"
    expect(text.slice(out[1].start, out[1].end)).toBe("Contract\nRenounced");
    expect(out[1].value).toBe("all");
    // A supply claim whose quoted text has no figure is dropped.
    expect(pointersFromModel(text, [{ claim_type: "total_supply", value: "1 billion", first_words: "Tokenomics", last_words: "Tokenomics" }])).toEqual([]);
  });

  it("drops claim types outside the fixed list and repeated types", () => {
    const rows = [
      { claim_type: "lp_burned", first_words: "MoonPup is the", last_words: "dog on Solana." },
      { claim_type: "zero_tax", first_words: "0% tax on", last_words: "buy and sell." },
      { claim_type: "zero_tax", first_words: "MoonPup is the", last_words: "dog on Solana." },
    ];
    const out = pointersFromModel(SITE, rows);
    expect(out).toHaveLength(1);
    expect(out[0].type).toBe("zero_tax");
  });

  it("tolerates different whitespace, never different words", () => {
    expect(locate("Mint   authority\nrevoked today.", "Mint authority", "revoked today.")).toEqual({ start: 0, end: 31 });
    expect(locate("Mint authority revoked today.", "Mint authority", "revoked tomorrow.")).toBeNull();
  });

  it("falls back to patterns for a page when the model fails", async () => {
    const out = await spotAll([page(SITE)], async () => {
      throw new Error("model down");
    });
    expect(out.spotter).toBe("patterns");
    expect(out.claims.length).toBe(CLAIM_TYPES.length);
  });

  it("with a model, the quote still comes from the page", async () => {
    const out = await spotAll([page(SITE)], async (s) => pointersFromModel(s.text, [{ claim_type: "immutable_program", first_words: "Our contracts are", last_words: "are immutable." }]));
    expect(out.spotter).toBe("model");
    expect(out.claims).toHaveLength(1);
    expect(out.claims[0].quote).toBe("Our contracts are immutable.");
    expect(out.claims[0].spottedBy).toBe("model");
  });

  it("the website wins over the token description for the same claim type", async () => {
    const out = await spotAll([page("Mint authority revoked.", "token description"), page("Mint revoked at launch.")]);
    expect(out.claims).toHaveLength(1);
    expect(out.claims[0].sourceKind).toBe("website");
  });
});

describe("reading pages", () => {
  it("markdown becomes the text a visitor reads", () => {
    const text = markdownToText("# Tokenomics\n\n**0% tax** on [every trade](https://x.example/a).\n\n![logo](https://x.example/l.png)");
    expect(text).toBe("Tokenomics\n\n0% tax on every trade.");
  });

  it("description tags are not page text: only what a visitor sees is quoted", () => {
    const { text } = htmlToText('<html><head><meta name="description" content="0% tax forever"><meta property="og:description" content="Mint renounced"></head><body><p>Welcome.</p></body></html>');
    expect(text).toBe("Welcome.");
  });

  it("character references are decoded to what a visitor sees", () => {
    expect(htmlToText("<p>&#x2705; 0% BUY &#8226; 0% SELL TAX &mdash; forever</p>").text).toBe("\u2705 0% BUY \u2022 0% SELL TAX \u2014 forever");
  });

  it("html is reduced to its visible text", () => {
    const { text, title } = htmlToText("<html><head><title>MoonPup</title><style>.a{}</style></head><body><script>var a=1</script><h1>Mint&nbsp;renounced</h1><p>0% tax &amp; no fees</p></body></html>");
    expect(title).toBe("MoonPup");
    expect(text).toContain("Mint renounced");
    expect(text).toContain("0% tax & no fees");
    expect(text).not.toContain("var a");
  });

  it("an IPFS metadata link is tried on live gateways, whatever gateway the token named", () => {
    const cid = "QmSAEv2X4hvnU3gvjrzBFdxDJgBru3k33JrnZpc75Kiqdo";
    for (const uri of [`https://cf-ipfs.com/ipfs/${cid}`, `ipfs://${cid}`, `https://ipfs.io/ipfs/${cid}`]) {
      expect(metadataUrls(uri)[0]).toBe(`https://ipfs.io/ipfs/${cid}`);
      expect(metadataUrls(uri).length).toBeGreaterThan(1);
    }
    expect(metadataUrls("https://arweave.net/abc")).toEqual(["https://arweave.net/abc"]);
  });

  it("only public web addresses are read", () => {
    expect(publicUrl("example.org/docs")?.toString()).toBe("https://example.org/docs");
    for (const bad of ["http://localhost:3000", "http://127.0.0.1/x", "http://10.0.0.5", "http://192.168.1.1", "file:///etc/passwd", "http://box.internal/", "ftp://example.org"]) {
      expect(publicUrl(bad)).toBeNull();
    }
  });
});

describe("wording", () => {
  it("there are exactly four results, in the agreed words", () => {
    expect(Object.values(RESULT_LABEL)).toEqual(["Holds", "Contradicted by the chain", "Partly holds", "Cannot be checked from public data"]);
  });
});
