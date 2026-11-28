import { afterEach, describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";

import { KEY_ENV, SignerMissing, chainConfig, loadKeypair } from "../src/lib/server/chain";
import { loadReceipt } from "../src/lib/server/store";

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

describe("server signer", () => {
  it("reads the devnet key from the environment variable when it is set", () => {
    const kp = Keypair.generate();
    process.env[KEY_ENV] = JSON.stringify(Array.from(kp.secretKey));
    expect(loadKeypair("/nonexistent/key.json").publicKey.toBase58()).toBe(kp.publicKey.toBase58());
  });

  it("reports a missing signer as SignerMissing, so the app can still answer and verify", () => {
    delete process.env[KEY_ENV];
    expect(() => loadKeypair("/nonexistent/key.json")).toThrow(SignerMissing);
  });

  it("rejects a malformed key without echoing it", () => {
    process.env[KEY_ENV] = "[1,2,3]";
    expect(() => loadKeypair("/nonexistent/key.json")).toThrow(/64 numbers/);
    process.env[KEY_ENV] = "not json 12345";
    try {
      loadKeypair("/nonexistent/key.json");
      throw new Error("should have thrown");
    } catch (err) {
      expect(String(err)).not.toContain("12345");
    }
  });

  it("refuses mainnet by cluster name and by RPC URL", () => {
    process.env.SOLANA_CLUSTER = "mainnet-beta";
    expect(() => chainConfig()).toThrow(/mainnet/);
    process.env.SOLANA_CLUSTER = "devnet";
    process.env.SOLANA_RPC_URL = "https://api.mainnet-beta.solana.com";
    expect(() => chainConfig()).toThrow(/mainnet/);
  });
});

describe("receipt store", () => {
  it("returns null for ids that are not hex or not stored", async () => {
    expect(await loadReceipt("../../etc/passwd")).toBeNull();
    expect(await loadReceipt("0000000000000000")).toBeNull();
  });
});
