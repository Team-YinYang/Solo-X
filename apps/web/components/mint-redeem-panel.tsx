"use client";

import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { parseAmount, formatAmount } from "./amount";
import { buildTransaction, loadAccounts, networkDisplayName, verifiedConnection, type Operation } from "./currency-transactions";
import { COLLATERAL } from "./protocol";
import { TransactionReview, useSafeTransaction } from "./transaction-review";

export function MintRedeemPanel() {
  const wallet = useWallet();
  const [mint, setMint] = useState("");
  const [amount, setAmount] = useState("");
  const [operation, setOperation] = useState<Operation>("mint");
  const [balances, setBalances] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const flow = useSafeTransaction();

  useEffect(() => {
    const update = (event: Event) => setMint((event as CustomEvent<{ mint: string }>).detail.mint);
    window.addEventListener("solo-x:currency-created", update);
    return () => window.removeEventListener("solo-x:currency-created", update);
  }, []);

  async function refresh() {
    if (flow.blocked || refreshing) return;
    setRefreshing(true); setBalances("");
    try {
      if (!wallet.publicKey) throw new Error("Connect your wallet first.");
      const holder = new PublicKey(wallet.publicKey.toBase58());
      const issued = new PublicKey(mint.trim());
      const accounts = await loadAccounts(await verifiedConnection(), holder, issued);
      setBalances(`${accounts.name} (${accounts.symbol}): ${formatAmount(accounts.issuedAccount.balance)} | USDC collateral: ${formatAmount(accounts.collateralAccount.balance)}`);
    } catch (error) {
      flow.setMessage(error instanceof Error ? error.message : "Balance refresh failed.");
    } finally { setRefreshing(false); }
  }

  async function prepare() {
    if (!wallet.publicKey || !wallet.signTransaction) throw new Error("Connect a wallet that supports signing.");
    const holder = new PublicKey(wallet.publicKey.toBase58());
    const issued = new PublicKey(mint.trim());
    const units = parseAmount(amount);
    const connection = await verifiedConnection();
    const { transaction, block, accounts } = await buildTransaction(connection, holder, issued, operation, units);
    return {
      connection, block, transaction, wallet, walletAddress: holder.toBase58(),
      review: {
        action: operation === "mint" ? `Mint ${accounts.name} (${accounts.symbol})` : `Redeem ${accounts.name} (${accounts.symbol})`,
        network: networkDisplayName(),
        wallet: holder.toBase58(),
        sourceMint: operation === "mint" ? COLLATERAL.toBase58() : issued.toBase58(),
        destination: operation === "mint" ? issued.toBase58() : COLLATERAL.toBase58(),
        amount: `${amount} tokens (six decimals)`,
        details: "A missing destination token account is created automatically. Review every address before signing. Test funds only.",
      },
      afterConfirmed: async () => {
        setAmount("");
        const next = await loadAccounts(connection, holder, issued);
        setBalances(`${next.name} (${next.symbol}): ${formatAmount(next.issuedAccount.balance)} | USDC collateral: ${formatAmount(next.collateralAccount.balance)}`);
      },
    };
  }

  return <article className="module">
    <h2>Mint &amp; redeem</h2>
    <p>Deposit USDC test collateral to mint at 1:1, or burn issued tokens to receive the same amount back. Missing destination token accounts are created automatically.</p>
    <form onSubmit={(event) => { event.preventDefault(); void flow.start(prepare); }}>
      <label>Issued mint address <input required value={mint} disabled={flow.blocked || refreshing} onChange={(event) => { setMint(event.target.value); setBalances(""); }} /></label>
      <label>Operation <select value={operation} disabled={flow.blocked || refreshing} onChange={(event) => setOperation(event.target.value as Operation)}><option value="mint">Mint</option><option value="redeem">Redeem</option></select></label>
      <label>Amount <input required inputMode="decimal" value={amount} disabled={flow.blocked || refreshing} onChange={(event) => setAmount(event.target.value)} /></label>
      <button type="button" className="wallet-button secondary" disabled={flow.blocked || refreshing || !mint} onClick={() => void refresh()}>Refresh balances</button>
      <button type="submit" className="wallet-button" disabled={flow.blocked || refreshing || !mint || !amount}>{flow.busy ? "Working…" : "Review transaction"}</button>
    </form>
    <p className="form-help">Need collateral? Use the <a href="https://faucet.circle.com/" target="_blank" rel="noreferrer">Circle test-token faucet</a>, then refresh your balance.</p>
    {flow.review && <TransactionReview review={flow.review} busy={flow.busy} onApprove={() => void flow.approve()} onCancel={flow.cancel} />}
    {flow.pending && <p role="alert">Transaction {flow.pending} is unresolved. Do not submit another transaction.
      <button type="button" className="wallet-button secondary" disabled={flow.busy} onClick={() => void flow.recheck()}>Recheck on-chain status</button>
    </p>}
    {balances && <p role="status">{balances}</p>}
    {flow.message && <p role="status">{flow.message}</p>}
  </article>;
}
