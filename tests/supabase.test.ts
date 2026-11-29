// The Supabase cache must never break a check: off without keys, and silent when the service fails.
import { afterEach, describe, expect, it, vi } from "vitest";

import { cacheCount, cacheReport, cachedById, cachedByMint, supabaseEnabled } from "@/lib/report/supabase";
import type { Report } from "@/lib/report/types";

const report = { id: "0123456789abcdef", token: { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" }, cluster: "mainnet", input: { url: null }, status: "claims", counts: { holds: 1, contradicted: 0, partly: 0, unchecked: 0 }, root: "ab", createdAt: "2026-11-29T00:00:00.000Z" } as unknown as Report;

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});

describe("report cache", () => {
  it("is off without its two settings and then does nothing", async () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    expect(supabaseEnabled()).toBe(false);
    expect(await cacheReport(report)).toBe(false);
    expect(await cachedById(report.id)).toBeNull();
    expect(await cachedByMint(report.token!.mint, 1000)).toBeNull();
    expect(await cacheCount()).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it("writes one row per report, keyed by id, with the mint", async () => {
    process.env.SUPABASE_URL = "https://x.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "k";
    const spy = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", spy);
    expect(await cacheReport(report)).toBe(true);
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://x.supabase.co/rest/v1/reports");
    const row = JSON.parse(init.body as string);
    expect(row).toMatchObject({ id: report.id, mint: report.token!.mint, holds: 1, root: "ab" });
    expect(row.report.id).toBe(report.id);
  });

  it("a failing or unreachable Supabase never throws", async () => {
    process.env.SUPABASE_URL = "https://x.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "k";
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect(await cacheReport(report)).toBe(false);
    expect(await cachedById(report.id)).toBeNull();
    expect(await cachedByMint(report.token!.mint, 1000)).toBeNull();
    expect(await cacheCount()).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
    expect(await cacheReport(report)).toBe(false);
    expect(await cachedById(report.id)).toBeNull();
  });

  it("refuses ids and mints that are not well formed before any request", async () => {
    process.env.SUPABASE_URL = "https://x.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "k";
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    expect(await cachedById("../etc")).toBeNull();
    expect(await cachedByMint("not a mint&select=*", 1000)).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });
});
