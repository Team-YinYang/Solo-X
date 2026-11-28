import { Connection, PublicKey } from "@solana/web3.js";
import { Buffer } from "buffer";
import {
  COLLATERAL,
  CURRENCY_STATE_SIZE,
  PROGRAM,
  TOKEN,
  decodeCurrencyState,
} from "./protocol";

const key = (data: Buffer, offset: number, expected: PublicKey) =>
  new PublicKey(data.subarray(offset, offset + 32)).equals(expected);

export async function verifyCurrency(connection: Connection, issued: PublicKey) {
  const [currency, stateBump] = PublicKey.findProgramAddressSync(
    [Buffer.from("currency"), issued.toBuffer()],
    PROGRAM,
  );
  const [vault, vaultBump] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), currency.toBuffer()],
    PROGRAM,
  );
  const [authority, authorityBump] = PublicKey.findProgramAddressSync(
    [Buffer.from("authority"), currency.toBuffer()],
    PROGRAM,
  );
  const [stateInfo, mint, reserve, collateral] = await connection.getMultipleAccountsInfo([
    currency,
    issued,
    vault,
    COLLATERAL,
  ]);
  if (!stateInfo || !stateInfo.owner.equals(PROGRAM)) throw new Error("Currency state was not found.");
  const state = decodeCurrencyState(stateInfo.data);
  if (
    issued.equals(COLLATERAL) ||
    !state.issuedMint.equals(issued) ||
    !state.collateralMint.equals(COLLATERAL) ||
    !state.collateralVault.equals(vault) ||
    !state.authority.equals(authority) ||
    state.stateBump !== stateBump ||
    state.vaultBump !== vaultBump ||
    state.authorityBump !== authorityBump ||
    !mint ||
    !mint.owner.equals(TOKEN) ||
    mint.data.length !== 82 ||
    mint.data.readUInt32LE(0) !== 1 ||
    !key(mint.data, 4, authority) ||
    mint.data[44] !== 6 ||
    mint.data[45] !== 1 ||
    mint.data.readUInt32LE(46) !== 0 ||
    !collateral ||
    !collateral.owner.equals(TOKEN) ||
    collateral.data.length !== 82 ||
    collateral.data[44] !== 6 ||
    collateral.data[45] !== 1 ||
    !reserve ||
    !reserve.owner.equals(TOKEN) ||
    reserve.data.length !== 165 ||
    !key(reserve.data, 0, COLLATERAL) ||
    !key(reserve.data, 32, authority) ||
    reserve.data.readUInt32LE(72) !== 0 ||
    reserve.data[108] !== 1 ||
    reserve.data.readUInt32LE(109) !== 0 ||
    reserve.data.readUInt32LE(129) !== 0 ||
    reserve.data.readBigUInt64LE(64) < mint.data.readBigUInt64LE(36)
  ) {
    throw new Error("Currency identity or reserves could not be verified.");
  }
  return {
    currency,
    vault,
    authority,
    issued,
    creator: state.creator,
    name: state.name,
    symbol: state.symbol,
    metadataUri: state.metadataUri,
    supply: mint.data.readBigUInt64LE(36),
    reserves: reserve.data.readBigUInt64LE(64),
  };
}

export async function discoverCurrencies(connection: Connection) {
  const program = await connection.getAccountInfo(PROGRAM);
  if (!program?.executable) throw new Error("Solo-X program is unavailable on this network.");
  const accounts = await connection.getProgramAccounts(PROGRAM, {
    filters: [{ dataSize: CURRENCY_STATE_SIZE }],
  });
  const verified: Awaited<ReturnType<typeof verifyCurrency>>[] = [];
  for (const account of accounts) {
    try {
      const state = decodeCurrencyState(account.account.data);
      const item = await verifyCurrency(connection, state.issuedMint);
      if (item.currency.equals(account.pubkey)) verified.push(item);
    } catch {
      // Malformed or insolvent candidates never qualify as Solo-X currencies.
    }
  }
  return verified.sort((a, b) => a.name.localeCompare(b.name));
}
