import { verifyCurrency } from "./currency-identity";
import { Connection, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { Buffer } from "buffer";
import {
  COLLATERAL,
  PROGRAM,
  TOKEN,
  associatedTokenAddress,
  createAssociatedTokenInstruction,
} from "./protocol";

export type Operation = "mint" | "redeem";
export type HolderTokenAccount = {
  key: PublicKey;
  balance: bigint;
  exists: boolean;
};

export function networkDisplayName() {
  return process.env.NEXT_PUBLIC_SOLANA_NETWORK === "localnet"
    ? "Local validator"
    : "Solana test network";
}

export async function verifiedConnection() {
  const network = process.env.NEXT_PUBLIC_SOLANA_NETWORK ?? "devnet";
  const url = process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
  if (network !== "devnet" && network !== "localnet") throw new Error("This release supports test networks only.");
  if (network === "localnet" && !["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) {
    throw new Error("Local validator must use a loopback RPC.");
  }
  const connection = new Connection(url, "confirmed");
  const genesis = await connection.getGenesisHash();
  if (network === "devnet" && genesis !== "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG") {
    throw new Error("The configured RPC is not the supported Solana test network.");
  }
  const program = await connection.getAccountInfo(PROGRAM, "confirmed");
  if (!program?.executable) throw new Error("Solo-X is not deployed on the configured network.");
  return connection;
}

export async function findHolderTokenAccount(
  connection: Connection,
  holder: PublicKey,
  mint: PublicKey,
): Promise<HolderTokenAccount> {
  const accounts = await connection.getTokenAccountsByOwner(holder, { mint }, "confirmed");
  const valid = accounts.value.filter(
    ({ account }) => account.owner.equals(TOKEN) && account.data.length === 165 && account.data[108] === 1,
  );
  valid.sort((a, b) => {
    const x = a.account.data.readBigUInt64LE(64);
    const y = b.account.data.readBigUInt64LE(64);
    return x > y ? -1 : x < y ? 1 : 0;
  });
  const first = valid[0];
  if (first) return { key: first.pubkey, balance: first.account.data.readBigUInt64LE(64), exists: true };
  const key = associatedTokenAddress(holder, mint);
  const unexpected = await connection.getAccountInfo(key, "confirmed");
  if (unexpected) throw new Error("The associated token address exists but is not a valid token account.");
  return { key, balance: 0n, exists: false };
}

export async function loadAccounts(connection: Connection, holder: PublicKey, issued: PublicKey) {
  const currency = await verifyCurrency(connection, issued);
  const [issuedAccount, collateralAccount] = await Promise.all([
    findHolderTokenAccount(connection, holder, issued),
    findHolderTokenAccount(connection, holder, COLLATERAL),
  ]);
  return { ...currency, issuedAccount, collateralAccount };
}

function amountData(discriminator: readonly number[], amount: bigint) {
  const data = Buffer.alloc(16);
  Buffer.from(discriminator).copy(data, 0);
  data.writeBigUInt64LE(amount, 8);
  return data;
}

export async function buildTransaction(
  connection: Connection,
  holder: PublicKey,
  issued: PublicKey,
  operation: Operation,
  amount: bigint,
) {
  const accounts = await loadAccounts(connection, holder, issued);
  const source = operation === "mint" ? accounts.collateralAccount : accounts.issuedAccount;
  const destination = operation === "mint" ? accounts.issuedAccount : accounts.collateralAccount;
  if (amount <= 0n || !source.exists || amount > source.balance) {
    throw new Error(`Insufficient ${operation === "mint" ? "USDC collateral" : accounts.symbol} balance.`);
  }
  const instruction = new TransactionInstruction({
    programId: PROGRAM,
    keys: [
      { pubkey: holder, isSigner: true, isWritable: operation === "mint" },
      { pubkey: accounts.currency, isSigner: false, isWritable: false },
      { pubkey: issued, isSigner: false, isWritable: true },
      { pubkey: COLLATERAL, isSigner: false, isWritable: false },
      { pubkey: source.key, isSigner: false, isWritable: true },
      { pubkey: destination.key, isSigner: false, isWritable: true },
      { pubkey: accounts.vault, isSigner: false, isWritable: true },
      { pubkey: accounts.authority, isSigner: false, isWritable: false },
      { pubkey: TOKEN, isSigner: false, isWritable: false },
    ],
    data: amountData(
      operation === "mint"
        ? [118, 52, 121, 137, 250, 38, 117, 62]
        : [132, 25, 8, 134, 204, 179, 156, 159],
      amount,
    ),
  });
  const block = await connection.getLatestBlockhash("confirmed");
  const transaction = new Transaction({
    feePayer: holder,
    blockhash: block.blockhash,
    lastValidBlockHeight: block.lastValidBlockHeight,
  });
  if (!destination.exists) {
    transaction.add(createAssociatedTokenInstruction(holder, holder, operation === "mint" ? issued : COLLATERAL));
  }
  transaction.add(instruction);
  return { transaction, block, accounts };
}
