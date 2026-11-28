"use client";

import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { Buffer } from "buffer";
import { parseAmount } from "./amount";
import { loadAccounts, networkDisplayName, verifiedConnection } from "./currency-transactions";
import { COLLATERAL, PROGRAM, TOKEN, associatedTokenAddress, createAssociatedTokenInstruction } from "./protocol";
import { TransactionReview, useSafeTransaction } from "./transaction-review";

type Mode = "convert" | "transfer";
function u64(value: bigint) { const data = Buffer.alloc(8); data.writeBigUInt64LE(value); return data; }
function anchorData(discriminator: readonly number[], amount: bigint) { return Buffer.concat([Buffer.from(discriminator), u64(amount)]); }

export function ConversionTransferPanel() {
  const wallet = useWallet();
  const [mode, setMode] = useState<Mode>("convert");
  const [sourceMint, setSourceMint] = useState("");
  const [destination, setDestination] = useState("");
  const [amount, setAmount] = useState("");
  const flow = useSafeTransaction();

  useEffect(() => {
    const update = (event: Event) => setSourceMint((event as CustomEvent<{ mint: string }>).detail.mint);
    window.addEventListener("solo-x:currency-created", update);
    return () => window.removeEventListener("solo-x:currency-created", update);
  }, []);

  async function prepare() {
    if (!wallet.publicKey || !wallet.signTransaction) throw new Error("Connect a wallet that supports transaction signing first.");
    const holder = new PublicKey(wallet.publicKey.toBase58());
    const source = new PublicKey(sourceMint.trim());
    const units = parseAmount(amount);
    const connection = await verifiedConnection();
    const sourceAccounts = await loadAccounts(connection, holder, source);
    if (!sourceAccounts.issuedAccount.exists || units > sourceAccounts.issuedAccount.balance) {
      throw new Error(`Insufficient ${sourceAccounts.symbol} balance.`);
    }

    const setup: TransactionInstruction[] = [];
    let instruction: TransactionInstruction;
    let target: PublicKey;
    let targetDescription: string;
    if (mode === "transfer") {
      const recipient = new PublicKey(destination.trim());
      target = associatedTokenAddress(recipient, source);
      const account = await connection.getAccountInfo(target, "confirmed");
      if (!account) {
        setup.push(createAssociatedTokenInstruction(holder, recipient, source));
      } else if (
        !account.owner.equals(TOKEN) ||
        account.data.length !== 165 ||
        !new PublicKey(account.data.subarray(0, 32)).equals(source) ||
        !new PublicKey(account.data.subarray(32, 64)).equals(recipient) ||
        account.data[108] !== 1
      ) {
        throw new Error("The recipient associated token account is invalid.");
      }
      instruction = new TransactionInstruction({
        programId: TOKEN,
        keys: [
          { pubkey: sourceAccounts.issuedAccount.key, isSigner: false, isWritable: true },
          { pubkey: target, isSigner: false, isWritable: true },
          { pubkey: holder, isSigner: true, isWritable: false },
        ],
        data: Buffer.concat([Buffer.from([3]), u64(units)]),
      });
      targetDescription = `Recipient wallet ${recipient.toBase58()}; token account ${target.toBase58()}`;
    } else {
      target = new PublicKey(destination.trim());
      if (target.equals(source)) throw new Error("Choose two distinct compatible currencies.");
      const destinationAccounts = await loadAccounts(connection, holder, target);
      if (!destinationAccounts.issuedAccount.exists) {
        setup.push(createAssociatedTokenInstruction(holder, holder, target));
      }
      instruction = new TransactionInstruction({
        programId: PROGRAM,
        keys: [
          { pubkey: holder, isSigner: true, isWritable: false },
          { pubkey: sourceAccounts.currency, isSigner: false, isWritable: false },
          { pubkey: destinationAccounts.currency, isSigner: false, isWritable: false },
          { pubkey: source, isSigner: false, isWritable: true },
          { pubkey: target, isSigner: false, isWritable: true },
          { pubkey: COLLATERAL, isSigner: false, isWritable: false },
          { pubkey: sourceAccounts.vault, isSigner: false, isWritable: true },
          { pubkey: destinationAccounts.vault, isSigner: false, isWritable: true },
          { pubkey: sourceAccounts.authority, isSigner: false, isWritable: false },
          { pubkey: destinationAccounts.authority, isSigner: false, isWritable: false },
          { pubkey: sourceAccounts.issuedAccount.key, isSigner: false, isWritable: true },
          { pubkey: destinationAccounts.issuedAccount.key, isSigner: false, isWritable: true },
          { pubkey: TOKEN, isSigner: false, isWritable: false },
        ],
        data: anchorData([89, 185, 237, 218, 23, 6, 98, 250], units),
      });
      targetDescription = `${sourceAccounts.name} (${sourceAccounts.symbol}) to ${destinationAccounts.name} (${destinationAccounts.symbol})`;
    }
    const block = await connection.getLatestBlockhash("confirmed");
    const transaction = new Transaction({
      feePayer: holder,
      blockhash: block.blockhash,
      lastValidBlockHeight: block.lastValidBlockHeight,
    }).add(...setup, instruction);
    return {
      connection, block, transaction, wallet, walletAddress: holder.toBase58(),
      review: {
        action: mode === "convert" ? "Convert compatible currency" : `Transfer ${sourceAccounts.name} (${sourceAccounts.symbol})`,
        network: networkDisplayName(), wallet: holder.toBase58(), sourceMint: source.toBase58(),
        destination: target.toBase58(), amount: `${amount} tokens (six decimals)`,
        details: `${targetDescription}. A missing destination token account is created automatically. Test funds only.`,
      },
      afterConfirmed: () => { setAmount(""); },
    };
  }

  return <article className="module operation-panel">
    <h2>Convert &amp; transfer</h2>
    <p>Convert between verified Solo-X currencies atomically, or send a currency to any Solana wallet. Recipient token accounts are created automatically.</p>
    <form onSubmit={(event) => { event.preventDefault(); void flow.start(prepare); }}>
      <label>Action <select value={mode} onChange={(event) => { setMode(event.target.value as Mode); setDestination(""); }} disabled={flow.blocked}><option value="convert">Convert compatible currency</option><option value="transfer">Transfer issued tokens</option></select></label>
      <label>Source issued mint <input required value={sourceMint} onChange={(event) => setSourceMint(event.target.value)} disabled={flow.blocked} /></label>
      <label>{mode === "convert" ? "Destination issued mint" : "Recipient wallet address"}<input required value={destination} onChange={(event) => setDestination(event.target.value)} disabled={flow.blocked} /></label>
      <label>Amount <input required inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} disabled={flow.blocked} /></label>
      <button className="wallet-button" disabled={flow.blocked}>{flow.busy ? "Working…" : "Review transaction"}</button>
    </form>
    {flow.review && <TransactionReview review={flow.review} onApprove={() => void flow.approve()} onCancel={flow.cancel} busy={flow.busy} />}
    {flow.pending && <p role="alert">Transaction {flow.pending} is unresolved. Do not retry.
      <button type="button" className="wallet-button secondary" disabled={flow.busy} onClick={() => void flow.recheck()}>Recheck on-chain status</button>
    </p>}
    {flow.message && <p role="status">{flow.message}</p>}
  </article>;
}
