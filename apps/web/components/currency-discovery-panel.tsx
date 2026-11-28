"use client";

import { useState } from "react";
import { discoverCurrencies } from "./currency-identity";
import { verifiedConnection } from "./currency-transactions";
import { formatAmount } from "./amount";

export function CurrencyDiscoveryPanel() {
  const [items, setItems] = useState<Awaited<ReturnType<typeof discoverCurrencies>>>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh() {
    setBusy(true); setItems([]); setMessage("");
    try {
      const found = await discoverCurrencies(await verifiedConnection());
      setItems(found);
      setMessage(found.length ? `${found.length} verified ${found.length === 1 ? "currency" : "currencies"} found on-chain.` : "No Solo-X currencies have been created on this deployment yet.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Currency discovery is unavailable.");
    } finally { setBusy(false); }
  }
  return <article className="module currency-directory">
    <h2>Currency directory</h2>
    <p>Load real Solo-X state from the network. Names and symbols come from the currency account; the mint address remains the canonical identifier.</p>
    <button type="button" disabled={busy} onClick={() => void refresh()}>{busy ? "Loading…" : "Load currencies"}</button>
    <p role="status">{message}</p>
    <ul>{items.map((item) => <li key={item.issued.toBase58()}>
      <div><strong>{item.name}</strong><span>{item.symbol}</span></div>
      <p>Supply: {formatAmount(item.supply)} · Reserves: {formatAmount(item.reserves)}</p>
      <code>{item.issued.toBase58()}</code>
      <button type="button" onClick={() => void navigator.clipboard.writeText(item.issued.toBase58()).catch(() => setMessage("Copy failed; select the mint address manually."))}>Copy mint address</button>
    </li>)}</ul>
  </article>;
}
