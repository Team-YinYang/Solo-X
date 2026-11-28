"use client";

import { useEffect, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { verifiedConnection } from "./currency-transactions";
import { verifyCurrency } from "./currency-identity";
import { historyPage, reconcile, PAGE_SIZE, type HistoryEntry } from "./history-model";
import { formatAmount } from "./amount";

export function HistoryReconciliationPanel() {
  const [mint, setMint] = useState("");
  const [rows, setRows] = useState<HistoryEntry[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [snapshot, setSnapshot] = useState<{ name: string; symbol: string; supply: bigint; reserves: bigint; slot: number } | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [reserveError, setReserveError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const update = (event: Event) => setMint((event as CustomEvent<{ mint: string }>).detail.mint);
    window.addEventListener("solo-x:currency-created", update);
    return () => window.removeEventListener("solo-x:currency-created", update);
  }, []);

  async function refresh(more: boolean) {
    setBusy(true); setHistoryError(""); setReserveError(""); setSnapshot(null);
    if (!more) { setRows([]); setCursor(undefined); }
    try {
      const connection = await verifiedConnection();
      const issued = new PublicKey(mint.trim());
      let currency: Awaited<ReturnType<typeof verifyCurrency>> | null = null;
      try {
        currency = await verifyCurrency(connection, issued);
        const slot = await connection.getSlot("confirmed");
        setSnapshot({ name: currency.name, symbol: currency.symbol, supply: currency.supply, reserves: currency.reserves, slot });
      } catch (error) {
        setReserveError(error instanceof Error ? error.message : "Reserve RPC unavailable.");
      }
      if (!currency) throw new Error("Currency state could not be verified for history lookup.");
      try {
        const page = await historyPage(
          async (before) => connection.getSignaturesForAddress(currency!.currency, { limit: PAGE_SIZE, before }, "confirmed"),
          more ? cursor : undefined,
        );
        setRows((previous) => more
          ? [...previous, ...page.rows.filter((row) => !previous.some((old) => old.signature === row.signature))]
          : page.rows);
        setCursor(page.next);
      } catch (error) {
        setHistoryError(error instanceof Error ? error.message : "History RPC unavailable.");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "RPC unavailable.";
      setHistoryError(message);
      if (!reserveError) setReserveError(message);
    } finally { setBusy(false); }
  }
  const balance = snapshot ? reconcile(snapshot.supply, snapshot.reserves) : null;
  return <article className="module">
    <h2>Activity and reserve reconciliation</h2>
    <p>Review confirmed currency-state activity alongside current verified reserves. Token transfers between holders are not part of the program-state history.</p>
    <label>Issued mint <input value={mint} disabled={busy} onChange={(event) => { setMint(event.target.value); setRows([]); setCursor(undefined); setSnapshot(null); setHistoryError(""); setReserveError(""); }} /></label>
    <button type="button" disabled={busy || !mint} onClick={() => void refresh(false)}>Refresh activity and reserves</button>
    {snapshot && balance && <p>{snapshot.name} ({snapshot.symbol}) at slot {snapshot.slot}: supply {formatAmount(snapshot.supply)}, reserves {formatAmount(snapshot.reserves)}, surplus {formatAmount(balance.surplus)}, deficit {formatAmount(balance.deficit)}. {balance.covered ? "Covered at snapshot" : "Reserve deficit"}.</p>}
    {reserveError && <p role="alert">Reserve verification unavailable: {reserveError}</p>}
    {historyError && <p role="alert">History unavailable: {historyError}</p>}
    <ul>{rows.map((row) => <li key={row.signature} style={{ overflowWrap: "anywhere" }}>{row.err ? "Failed" : "Confirmed"} · slot {row.slot} · {row.signature}</li>)}</ul>
    {cursor && <button type="button" disabled={busy} onClick={() => void refresh(true)}>Load next 20</button>}
  </article>;
}
