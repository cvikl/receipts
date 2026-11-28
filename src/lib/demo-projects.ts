// Test project pages for devnet test tokens. They exist so anyone can watch a full report,
// including contradicted promises, without pointing at a real project. Each page says so.
export type DemoProject = { slug: string; name: string; symbol: string; mint: string; program?: string; tagline: string; lines: string[] };

export const DEMO_PROJECTS: DemoProject[] = [
  {
    slug: "moonpup",
    name: "MoonPup",
    symbol: "MPUP",
    mint: "GAtmdskiuRREhb9wVyMp5a5gCHPzTgPJhXCQMEnwHDzH",
    program: "7ut8vsTS4a9UNZDx5jZprS9vnkZa2D3xsWJZyVjSqdJb",
    tagline: "The friendliest dog on Solana.",
    lines: [
      "0% tax on every buy and sell.",
      "Mint authority revoked at launch, so no new tokens can ever be created.",
      "Our contracts are immutable.",
    ],
  },
  {
    slug: "harbor",
    name: "Harbor",
    symbol: "HRBR",
    mint: "Kgewvi4ZV2drXtbVPyj5SW1a1sryPNTFiNeJjeyjKv3",
    tagline: "A calm place for your savings.",
    lines: ["No backdoors and no hidden functions.", "Total supply 1,000,000,000 HRBR."],
  },
  {
    slug: "clearwater",
    name: "Clearwater",
    symbol: "RCPTD",
    mint: "5yKjfxxYXAyHrt8f4XADW86TgXugy4hvNjv3vdCxV87H",
    tagline: "Nothing up our sleeve.",
    lines: [
      "Mint authority revoked.",
      "Freeze authority revoked, so nobody can freeze a wallet.",
      "No transfer tax.",
      "Metadata is locked.",
      "Total supply 1,000,000,000 RCPTD.",
    ],
  },
];

export function demoProject(slug: string): DemoProject | null {
  return DEMO_PROJECTS.find((p) => p.slug === slug) || null;
}
