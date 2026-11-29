"use client";

import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { Buffer } from "buffer";
import { networkDisplayName, verifiedConnection } from "./currency-transactions";
import {
  COLLATERAL,
  PROGRAM,
  TOKEN,
  createAssociatedTokenInstruction,
  encodeCreateCurrencyData,
  validateCurrencyMetadata,
} from "./protocol";
import { TransactionReview, useSafeTransaction } from "./transaction-review";

export function CreateCurrencyPanel() {
  const wallet = useWallet();
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [metadataUri, setMetadataUri] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [created, setCreated] = useState<{ mint: string; name: string; symbol: string } | null>(null);
  const flow = useSafeTransaction();
  const network = process.env.NEXT_PUBLIC_SOLANA_NETWORK ?? "devnet";

  async function prepare() {
    if (!accepted) throw new Error("Accept the network-fee and test-funds notice first.");
    if (!wallet.publicKey || !wallet.signTransaction) throw new Error("Connect a compatible signing wallet first.");
    const metadata = validateCurrencyMetadata({ name, symbol, metadataUri });
    const creator = new PublicKey(wallet.publicKey.toBase58());
    const connection = await verifiedConnection();
    const collateral = await connection.getAccountInfo(COLLATERAL, "confirmed");
    if (
      !collateral ||
      !collateral.owner.equals(TOKEN) ||
      collateral.data.length !== 82 ||
      collateral.data[44] !== 6 ||
      collateral.data[45] !== 1
    ) {
      throw new Error("The configured USDC test-collateral mint is unavailable or invalid.");
    }
    const issued = Keypair.generate();
    const [currency] = PublicKey.findProgramAddressSync(
      [Buffer.from("currency"), issued.publicKey.toBuffer()],
      PROGRAM,
    );
    const [authority] = PublicKey.findProgramAddressSync(
      [Buffer.from("authority"), currency.toBuffer()],
      PROGRAM,
    );
    const [vault] = PublicKey.findProgramAddressSync([Buffer.from("vault"), currency.toBuffer()], PROGRAM);
    const keys = [creator, issued.publicKey, currency, COLLATERAL, authority, vault, TOKEN, SystemProgram.programId].map(
      (pubkey, index) => ({
        pubkey,
        isSigner: index === 0 || index === 1,
        isWritable: [0, 1, 2, 5].includes(index),
      }),
    );
    const block = await connection.getLatestBlockhash("confirmed");
    const transaction = new Transaction({
      feePayer: creator,
      blockhash: block.blockhash,
      lastValidBlockHeight: block.lastValidBlockHeight,
    })
      .add(new TransactionInstruction({ programId: PROGRAM, keys, data: encodeCreateCurrencyData(metadata) }))
      .add(createAssociatedTokenInstruction(creator, creator, issued.publicKey));
    transaction.partialSign(issued);
    return {
      connection,
      block,
      transaction,
      wallet,
      walletAddress: creator.toBase58(),
      review: {
        action: `Create ${metadata.name} (${metadata.symbol})`,
        network: networkDisplayName(),
        wallet: creator.toBase58(),
        sourceMint: COLLATERAL.toBase58(),
        destination: issued.publicKey.toBase58(),
        amount: "Zero initial supply; wallet pays network and account-creation fees",
        details: `Name and symbol are stored on-chain. Currency state: ${currency.toBase58()}. Reserve vault: ${vault.toBase58()}.`,
      },
      afterConfirmed: () => {
        const value = { mint: issued.publicKey.toBase58(), name: metadata.name, symbol: metadata.symbol };
        setCreated(value);
        window.localStorage.setItem("solo-x:last-created-currency", JSON.stringify(value));
        window.dispatchEvent(new CustomEvent("solo-x:currency-created", { detail: value }));
      },
    };
  }

  const explorer = flow.pending && network === "devnet"
    ? `https://explorer.solana.com/tx/${encodeURIComponent(flow.pending)}?cluster=devnet`
    : null;

  return <article className="module">
    <h2>Create currency</h2>
    <p>Choose the identity users will see. Solo-X creates a six-decimal mint, an isolated USDC reserve vault, and your token account in one transaction.</p>
    <form onSubmit={(event) => { event.preventDefault(); void flow.start(prepare); }}>
      <label>Stablecoin name
        <input required maxLength={32} value={name} disabled={flow.blocked || !!created} onChange={(event) => setName(event.target.value)} placeholder="e.g. Horizon Dollar" />
      </label>
      <label>Symbol
        <input required maxLength={10} value={symbol} disabled={flow.blocked || !!created} onChange={(event) => setSymbol(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} placeholder="e.g. HUSD" />
      </label>
      <label>Metadata URI <span className="optional">Optional</span>
        <input type="url" maxLength={200} value={metadataUri} disabled={flow.blocked || !!created} onChange={(event) => setMetadataUri(event.target.value)} placeholder="https://example.com/currency.json" />
      </label>
      <label>Collateral <input readOnly value="USDC test collateral (1:1)" /></label>
      <label>Decimals <input readOnly value="6" /></label>
      <label className="consent"><input type="checkbox" required checked={accepted} disabled={flow.blocked || !!created} onChange={(event) => setAccepted(event.target.checked)} /> I understand this release uses test funds and my wallet pays network and account-creation fees.</label>
      <button className="wallet-button" type="submit" disabled={!accepted || !name || !symbol || flow.blocked || !!created}>{flow.busy ? "Working…" : "Review currency creation"}</button>
    </form>
    {flow.review && <TransactionReview review={flow.review} onApprove={() => void flow.approve()} onCancel={flow.cancel} busy={flow.busy} />}
    {flow.pending && <p role="alert">Creation status unresolved: {flow.pending}. Do not create again until reconciled.
      <button className="wallet-button secondary" type="button" disabled={flow.busy} onClick={() => void flow.recheck()}>Recheck on-chain status</button>
      {explorer && <a href={explorer} target="_blank" rel="noopener noreferrer">View on Solana Explorer</a>}
    </p>}
    {flow.message && <p role="status">{flow.message}</p>}
    {created && <div className="created-currency" role="status">
      <strong>{created.name} ({created.symbol}) created</strong>
      <span>Issued mint</span>
      <code>{created.mint}</code>
    </div>}
    {created && <button className="wallet-button secondary" type="button" onClick={() => {
      setCreated(null); setName(""); setSymbol(""); setMetadataUri(""); setAccepted(false); flow.setMessage("");
    }}>Create another currency</button>}
  </article>;
}
