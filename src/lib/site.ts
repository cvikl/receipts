/** The public address of this site. Links in reports and agent answers are built from it. */
export const SITE_ORIGIN = (process.env.PUBLIC_ORIGIN || "https://receipts.vantapointlabs.com").replace(/\/$/, "");
