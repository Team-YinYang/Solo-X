const { test } = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const path = require("node:path");
const { PublicKey, Keypair } = require("@solana/web3.js");

function load(file, dependencies = {}) {
  const source = fs.readFileSync(path.join(__dirname, "../components", file), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const mod = { exports: {} };
  const localRequire = (name) => dependencies[name] ?? require(name);
  new Function("require", "module", "exports", compiled)(localRequire, mod, mod.exports);
  return mod.exports;
}

const protocol = load("protocol.ts");
const { verifyCurrency, discoverCurrencies } = load("currency-identity.ts", { "./protocol": protocol });
const { PROGRAM: program, TOKEN: token, COLLATERAL: collateral } = protocol;

function writeString(state, offset, value) {
  const bytes = Buffer.from(value, "utf8");
  state.writeUInt32LE(bytes.length, offset);
  bytes.copy(state, offset + 4);
  return offset + 4 + bytes.length;
}

function fixture() {
  const issued = Keypair.generate().publicKey;
  const [currency, stateBump] = PublicKey.findProgramAddressSync([Buffer.from("currency"), issued.toBuffer()], program);
  const [vault, vaultBump] = PublicKey.findProgramAddressSync([Buffer.from("vault"), currency.toBuffer()], program);
  const [authority, authorityBump] = PublicKey.findProgramAddressSync([Buffer.from("authority"), currency.toBuffer()], program);
  const state = Buffer.alloc(426);
  Buffer.from([31, 72, 75, 245, 227, 75, 61, 42]).copy(state);
  state[8] = 2;
  Keypair.generate().publicKey.toBuffer().copy(state, 9);
  [issued, collateral, vault, authority].forEach((key, index) => key.toBuffer().copy(state, 41 + index * 32));
  state[169] = stateBump; state[170] = vaultBump; state[171] = authorityBump;
  let offset = writeString(state, 172, "Campus Dollar");
  offset = writeString(state, offset, "CAMP");
  writeString(state, offset, "https://example.com/camp.json");
  const mint = Buffer.alloc(82); mint.writeUInt32LE(1); authority.toBuffer().copy(mint, 4); mint[44] = 6; mint[45] = 1; mint.writeBigUInt64LE(10n, 36);
  const reserve = Buffer.alloc(165); collateral.toBuffer().copy(reserve); authority.toBuffer().copy(reserve, 32); reserve[108] = 1; reserve.writeBigUInt64LE(10n, 64);
  const collateralMint = Buffer.from(mint); collateralMint.writeUInt32LE(0, 0); collateralMint[44] = 6; collateralMint[45] = 1;
  const accounts = [{ owner: program, data: state }, { owner: token, data: mint }, { owner: token, data: reserve }, { owner: token, data: collateralMint }];
  const connection = {
    getMultipleAccountsInfo: async () => accounts,
    getProgramAccounts: async () => [{ pubkey: currency, account: accounts[0] }],
    getAccountInfo: async (key) => key.equals(program) ? { executable: true } : null,
  };
  return { issued, currency, accounts, connection };
}

test("canonical identity includes issuer metadata and discovery", async () => {
  const value = fixture();
  const verified = await verifyCurrency(value.connection, value.issued);
  assert.equal(verified.currency.toBase58(), value.currency.toBase58());
  assert.deepEqual([verified.name, verified.symbol, verified.metadataUri], ["Campus Dollar", "CAMP", "https://example.com/camp.json"]);
  assert.equal((await discoverCurrencies(value.connection)).length, 1);
});

test("reject spoofed owner, discriminator, bump, metadata, and vault", async () => {
  for (const mutate of [
    (accounts) => { accounts[0].owner = token; },
    (accounts) => { accounts[0].data[0] ^= 1; },
    (accounts) => { accounts[0].data[169] ^= 1; },
    (accounts) => { accounts[0].data[193] = "c".charCodeAt(0); },
    (accounts) => { accounts[2].data[32] ^= 1; },
  ]) {
    const value = fixture(); mutate(value.accounts);
    await assert.rejects(verifyCurrency(value.connection, value.issued));
    assert.equal((await discoverCurrencies(value.connection)).length, 0);
  }
});

test("reject external mint authority and insufficient backing", async () => {
  for (const mutate of [
    (accounts) => { accounts[1].data[4] ^= 1; },
    (accounts) => { accounts[2].data.writeBigUInt64LE(9n, 64); },
  ]) {
    const value = fixture(); mutate(value.accounts);
    await assert.rejects(verifyCurrency(value.connection, value.issued));
  }
});
