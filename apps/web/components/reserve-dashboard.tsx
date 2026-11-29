"use client";

import { useEffect, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { formatAmount } from "./amount";
import { verifyCurrency } from "./currency-identity";
import { verifiedConnection } from "./currency-transactions";
import { evaluateReserveHealth, type ReserveSample } from "./reserve-health";

type Health = ReturnType<typeof evaluateReserveHealth>;
type Snapshot = {
  name: string;
  symbol: string;
  supply: bigint;
  reserves: bigint;
  mint: string;
  vault: string;
  health: Health;
  slot: number;
  checkedAt: Date;
};

export function ReserveDashboard() {
  const [mint, setMint] = useState("");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const update = (event: Event) => setMint((event as CustomEvent<{ mint: string }>).detail.mint);
    window.addEventListener("solo-x:currency-created", update);
    return () => window.removeEventListener("solo-x:currency-created", update);
  }, []);

  async function refresh() {
    if (busy) return;
    setBusy(true); setSnapshot(null); setMessage("");
    try {
      const issued = new PublicKey(mint.trim());
      const connection = await verifiedConnection();
      const response = await connection.getAccountInfoAndContext(issued, "confirmed");
      if (!response.value) throw new Error("Mint was not found.");
      const currency = await verifyCurrency(connection, issued);
      const [latestSlot, blockTimeSeconds] = await Promise.all([
        connection.getSlot("confirmed"),
        connection.getBlockTime(response.context.slot),
      ]);
      const checkedAt = new Date();
      const sample: ReserveSample = {
        supply: currency.supply,
        reserves: currency.reserves,
        sampleSlot: response.context.slot,
        latestSlot,
        blockTimeSeconds,
        nowMs: checkedAt.getTime(),
        identityVerified: true,
      };
      setSnapshot({
        name: currency.name,
        symbol: currency.symbol,
        supply: currency.supply,
        reserves: currency.reserves,
        mint: issued.toBase58(),
        vault: currency.vault.toBase58(),
        slot: response.context.slot,
        checkedAt,
        health: evaluateReserveHealth(sample),
      });
    } catch (error) {
      setSnapshot(null);
      setMessage(error instanceof Error ? error.message : "Reserve health could not be verified.");
    } finally { setBusy(false); }
  }
  const cluster = process.env.NEXT_PUBLIC_SOLANA_NETWORK === "localnet" ? "custom" : "devnet";
  return <article className="module reserve-dashboard">
    <h2>Reserve transparency</h2>
    <p>Read the verified on-chain supply and isolated USDC reserve balance. No sample ratios or placeholder balances are shown.</p>
    <div className="dashboard-form">
      <input aria-label="Issued mint address" placeholder="Issued mint address" value={mint}
        onChange={(event) => { setMint(event.target.value); setSnapshot(null); }} disabled={busy} />
      <button className="wallet-button secondary" onClick={() => void refresh()} disabled={busy || !mint}
        type="button">{busy ? "Refreshing…" : "Refresh health"}</button>
    </div>
    {snapshot && <div className="reserve-values">
      <h3>{snapshot.name} <span>({snapshot.symbol})</span></h3>
      <p role="status">Health: <strong>{snapshot.health.status.toUpperCase()}</strong></p>
      {snapshot.health.warnings.includes("reserve-shortfall") && <p role="alert">
        Reserve shortfall: {formatAmount(snapshot.health.deficit)} collateral tokens missing. Full redemption coverage is unavailable.
      </p>}
      {snapshot.health.warnings.includes("rpc-stale") && <p role="alert">The RPC observation is stale. Refresh before transacting.</p>}
      {snapshot.health.warnings.includes("rpc-time-unavailable") && <p role="alert">RPC freshness cannot be verified because the block timestamp is missing.</p>}
      <span>Supply <strong>{formatAmount(snapshot.supply)}</strong></span>
      <span>Reserves <strong>{formatAmount(snapshot.reserves)}</strong></span>
      <span className={snapshot.reserves >= snapshot.supply ? "backed" : "unbacked"}>
        Reserve ratio <strong>{snapshot.health.ratioBasisPoints === null ? "N/A (zero supply)" :
          `${(snapshot.health.ratioBasisPoints / 100n).toString()}.${(snapshot.health.ratioBasisPoints % 100n).toString().padStart(2, "0")}%`}</strong>
      </span>
      <small>RPC slot {snapshot.slot}, lag {snapshot.health.slotLag ?? "unknown"} slots, age {snapshot.health.ageSeconds ?? "unknown"} seconds. Checked {snapshot.checkedAt.toLocaleTimeString()}.</small>
      <a href={`https://explorer.solana.com/address/${snapshot.mint}?cluster=${cluster}`} target="_blank" rel="noreferrer">Mint in explorer</a>
      <a href={`https://explorer.solana.com/address/${snapshot.vault}?cluster=${cluster}`} target="_blank" rel="noreferrer">Vault in explorer</a>
    </div>}
    {message && <p role="alert">{message}</p>}
  </article>;
}
