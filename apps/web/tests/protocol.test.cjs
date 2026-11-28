const { test } = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const path = require("node:path");
const { Keypair } = require("@solana/web3.js");

const source = fs.readFileSync(path.join(__dirname, "../components/protocol.ts"), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const mod = { exports: {} };
new Function("require", "module", "exports", compiled)(require, mod, mod.exports);
const protocol = mod.exports;

test("create data carries bounded issuer-defined name, symbol, and URI", () => {
  const data = protocol.encodeCreateCurrencyData({ name: "Campus Dollar", symbol: "CAMP", metadataUri: "https://example.com/camp.json" });
  assert.deepEqual([...data.subarray(0, 8)], [148, 249, 90, 34, 172, 92, 48, 196]);
  assert.equal(data.readUInt32LE(8), 13);
  assert.equal(data.subarray(12, 25).toString(), "Campus Dollar");
  assert.throws(() => protocol.encodeCreateCurrencyData({ name: "Campus Dollar", symbol: "camp", metadataUri: "" }), /uppercase/);
  assert.throws(() => protocol.encodeCreateCurrencyData({ name: "Campus Dollar", symbol: "CAMP", metadataUri: "javascript:alert(1)" }), /HTTPS/);
});

test("associated token instruction is deterministic and idempotent", () => {
  const payer = Keypair.generate().publicKey;
  const owner = Keypair.generate().publicKey;
  const mint = Keypair.generate().publicKey;
  const address = protocol.associatedTokenAddress(owner, mint);
  const instruction = protocol.createAssociatedTokenInstruction(payer, owner, mint);
  assert.equal(instruction.keys[1].pubkey.toBase58(), address.toBase58());
  assert.equal(instruction.keys[0].isSigner, true);
  assert.deepEqual([...instruction.data], [1]);
});
