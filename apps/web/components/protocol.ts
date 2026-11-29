import { Buffer } from "buffer";
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";

export const SOLO_X_PROGRAM_ID_STRING =
  process.env.NEXT_PUBLIC_SOLO_X_PROGRAM_ID ?? "GK9pWR28y9VvwwRoaCGu5duHJvYH96kPjDEjXQgSazmb";
export const PROGRAM = new PublicKey(SOLO_X_PROGRAM_ID_STRING);
export const TOKEN = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const ASSOCIATED_TOKEN = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
export const COLLATERAL = new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
export const CURRENCY_STATE_VERSION = 2;
export const CURRENCY_STATE_SIZE = 426;
export const CURRENCY_STATE_DISCRIMINATOR = Buffer.from([31, 72, 75, 245, 227, 75, 61, 42]);
export const CREATE_CURRENCY_DISCRIMINATOR = Buffer.from([148, 249, 90, 34, 172, 92, 48, 196]);

export type CurrencyMetadata = {
  name: string;
  symbol: string;
  metadataUri: string;
};

export type DecodedCurrencyState = CurrencyMetadata & {
  version: number;
  creator: PublicKey;
  issuedMint: PublicKey;
  collateralMint: PublicKey;
  collateralVault: PublicKey;
  authority: PublicKey;
  stateBump: number;
  vaultBump: number;
  authorityBump: number;
};

function utf8Length(value: string) {
  return new TextEncoder().encode(value).length;
}

export function validateCurrencyMetadata(metadata: CurrencyMetadata) {
  const name = metadata.name.trim();
  const symbol = metadata.symbol.trim().toUpperCase();
  const metadataUri = metadata.metadataUri.trim();
  if (!name || name !== metadata.name || utf8Length(name) > 32 || /[\u0000-\u001f\u007f]/u.test(name)) {
    throw new Error("Name must be 1-32 bytes with no surrounding spaces or control characters.");
  }
  if (symbol !== metadata.symbol || !/^[A-Z0-9]{1,10}$/.test(symbol)) {
    throw new Error("Symbol must be 1-10 uppercase letters or numbers.");
  }
  if (utf8Length(metadataUri) > 200 || (metadataUri && !metadataUri.startsWith("https://"))) {
    throw new Error("Metadata URI must be empty or an HTTPS URL no longer than 200 bytes.");
  }
  return { name, symbol, metadataUri } satisfies CurrencyMetadata;
}

function borshString(value: string) {
  const bytes = Buffer.from(value, "utf8");
  const encoded = Buffer.alloc(4 + bytes.length);
  encoded.writeUInt32LE(bytes.length, 0);
  bytes.copy(encoded, 4);
  return encoded;
}

export function encodeCreateCurrencyData(metadata: CurrencyMetadata) {
  const valid = validateCurrencyMetadata(metadata);
  return Buffer.concat([
    CREATE_CURRENCY_DISCRIMINATOR,
    borshString(valid.name),
    borshString(valid.symbol),
    borshString(valid.metadataUri),
  ]);
}

function readBorshString(data: Buffer, start: number, maxBytes: number) {
  if (start + 4 > data.length) throw new Error("Currency metadata is truncated.");
  const length = data.readUInt32LE(start);
  const from = start + 4;
  const to = from + length;
  if (length > maxBytes || to > data.length) throw new Error("Currency metadata is invalid.");
  return { value: data.subarray(from, to).toString("utf8"), next: to };
}

export function decodeCurrencyState(data: Buffer): DecodedCurrencyState {
  if (data.length !== CURRENCY_STATE_SIZE || !data.subarray(0, 8).equals(CURRENCY_STATE_DISCRIMINATOR)) {
    throw new Error("Currency state layout is invalid.");
  }
  if (data[8] !== CURRENCY_STATE_VERSION) throw new Error("Currency state version is unsupported.");
  const name = readBorshString(data, 172, 32);
  const symbol = readBorshString(data, name.next, 10);
  const metadataUri = readBorshString(data, symbol.next, 200);
  if (data.subarray(metadataUri.next).some((byte) => byte !== 0)) throw new Error("Currency state has invalid trailing data.");
  const metadata = validateCurrencyMetadata({ name: name.value, symbol: symbol.value, metadataUri: metadataUri.value });
  return {
    version: data[8],
    creator: new PublicKey(data.subarray(9, 41)),
    issuedMint: new PublicKey(data.subarray(41, 73)),
    collateralMint: new PublicKey(data.subarray(73, 105)),
    collateralVault: new PublicKey(data.subarray(105, 137)),
    authority: new PublicKey(data.subarray(137, 169)),
    stateBump: data[169],
    vaultBump: data[170],
    authorityBump: data[171],
    ...metadata,
  };
}

export function associatedTokenAddress(owner: PublicKey, mint: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [owner.toBuffer(), TOKEN.toBuffer(), mint.toBuffer()],
    ASSOCIATED_TOKEN,
  )[0];
}

export function createAssociatedTokenInstruction(payer: PublicKey, owner: PublicKey, mint: PublicKey) {
  const address = associatedTokenAddress(owner, mint);
  return new TransactionInstruction({
    programId: ASSOCIATED_TOKEN,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: address, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: TOKEN, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([1]),
  });
}
