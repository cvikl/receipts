import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingExcludes: { "*": ["target/**", "programs/**", ".localnet/**"] },
};

export default nextConfig;
