import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const here = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // One self-contained server folder, for the container image.
  output: "standalone",
  // Keep the build inside this folder even when a parent folder has its own lockfile.
  turbopack: { root: here },
  outputFileTracingRoot: here,
  // The Rust program, local validator ledger, local receipts and local keys are never part of the web deployment.
  outputFileTracingExcludes: { "*": ["target/**", "programs/**", ".localnet/**", ".devnet/**", "data/**", "concept/**"] },
};

export default nextConfig;
