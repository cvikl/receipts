"use client";

export type Status = {
  chain: {
    cluster: string;
    rpcUrl: string;
    signer?: boolean;
    authority?: string;
    balanceSol?: number;
    programDeployed?: boolean;
    programId: string;
    error?: string;
  };
  answerer: { mode: "llm" | "offline"; model: string };
};

export function StatusPills({ status }: { status: Status | null }) {
  if (!status) {
    return (
      <div className="status">
        <span className="pill">
          <span className="dot" />
          checking chain…
        </span>
      </div>
    );
  }
  const { chain, answerer } = status;
  const funded = (chain.balanceSol ?? 0) > 0.003;
  return (
    <div className="status">
      <span className="pill">
        <span className={`dot ${chain.error ? "bad" : "ok"}`} />
        <b>{chain.cluster}</b>
        {chain.error ? "unreachable" : "connected"}
      </span>
      <span className="pill" title={chain.programId}>
        <span className={`dot ${chain.programDeployed ? "ok" : "warn"}`} />
        {chain.programDeployed ? "registry program live" : "program not deployed, memo fallback"}
      </span>
      {!chain.authority && !chain.error && (
        <span className="pill" title="Set SOLANA_DEVNET_SECRET_KEY on the server to anchor from here">
          <span className="dot warn" />
          no server key: anchor with your wallet, or verify the examples
        </span>
      )}
      {chain.authority && (
        <span className="pill" title={chain.authority}>
          <span className={`dot ${funded ? "ok" : "warn"}`} />
          demo key {chain.authority.slice(0, 4)}…{chain.authority.slice(-4)}: {(chain.balanceSol ?? 0).toFixed(3)} SOL
        </span>
      )}
      <span className="pill">
        <span className="dot ok" />
        {answerer.mode === "llm" ? `answers by ${answerer.model}` : "offline answerer, no API key needed"}
      </span>
    </div>
  );
}
