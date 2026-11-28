const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const app = path.join(__dirname, "..");
const root = path.join(app, "../..");

test("landing page links to workspace", () => {
  const source = fs.readFileSync(path.join(app, "app/page.tsx"), "utf8");
  assert.match(source, /href="\/workspace"/);
  assert.match(source, /Enter workspace/);
  assert.match(source, /solo-x-logo\.png/);
  assert.equal(fs.existsSync(path.join(app, "public", "solo-x-logo.png")), true);
});

test("workspace includes compact wallet, creation, and minting panels", () => {
  const source = fs.readFileSync(path.join(app, "app/workspace/page.tsx"), "utf8");
  assert.match(source, /WalletPanel/);
  assert.match(source, /CreateCurrencyPanel/);
  assert.match(source, /MintRedeemPanel/);
  assert.match(source, /<WalletPanel \/>/);
  assert.match(source, /Test network only/);
  assert.doesNotMatch(source, /id="wallet"/);
  assert.doesNotMatch(source, /value: "CAMP"|value: "100"|value: "250"|value: "100%"/);
});

test("wallet control uses wallet-standard discovery and exposes address and disconnect states", () => {
  const source = fs.readFileSync(path.join(app, "components/wallet-panel.tsx"), "utf8");
  const providers = fs.readFileSync(path.join(app, "components/wallet-providers.tsx"), "utf8");
  assert.match(source, /useWallet/);
  assert.match(source, /useWalletModal/);
  assert.match(source, /slice\(0, 4\)/);
  assert.match(source, /Disconnect wallet/);
  assert.match(providers, /WalletProvider wallets=\{wallets\}/);
  assert.match(providers, /WalletModalProvider/);
});

test("workspace includes conversion, transfer, and RPC reserve transparency tools", () => {
  const workspace = fs.readFileSync(path.join(app, "app/workspace/page.tsx"), "utf8");
  const operations = fs.readFileSync(path.join(app, "components/conversion-transfer-panel.tsx"), "utf8");
  const dashboard = fs.readFileSync(path.join(app, "components/reserve-dashboard.tsx"), "utf8");
  assert.match(workspace, /ConversionTransferPanel/);
  assert.match(workspace, /ReserveDashboard/);
  assert.match(operations, /Convert compatible currency/);
  assert.match(operations, /TransactionReview/);
  assert.match(operations, /flow\.recheck\(\)/);
  assert.match(dashboard, /Reserve ratio/);
  assert.match(dashboard, /Mint in explorer/);
});

test("workspace is focused on backed Solo-X lifecycle flows", () => {
  const workspace = fs.readFileSync(path.join(app, "app/workspace/page.tsx"), "utf8");
  assert.match(workspace, /CurrencyDiscoveryPanel/);
  assert.match(workspace, /BulkTransferPanel/);
  assert.match(workspace, /HistoryReconciliationPanel/);
  assert.doesNotMatch(workspace, /OrdinaryTokenPanel|CurrencyMetadataPanel/);
});

test("currency identity is user-defined and encoded into the create instruction", () => {
  const source = fs.readFileSync(path.join(app, "components/create-currency-panel.tsx"), "utf8");
  const protocol = fs.readFileSync(path.join(app, "components/protocol.ts"), "utf8");
  assert.match(source, /Stablecoin name/);
  assert.match(source, /Symbol/);
  assert.match(source, /encodeCreateCurrencyData/);
  assert.match(protocol, /metadataUri\.startsWith\("https:\/\/"\)/);
  assert.match(protocol, /CURRENCY_STATE_VERSION = 2/);
});

test("environment example contains only public devnet configuration", () => {
  const env = fs.readFileSync(path.join(root, ".env.example"), "utf8");
  assert.match(env, /NEXT_PUBLIC_SOLANA_NETWORK=devnet/);
  assert.match(env, /https:\/\/api\.devnet\.solana\.com/);
  assert.doesNotMatch(env, /PRIVATE_KEY|SECRET_KEY|SEED_PHRASE/i);
});

test("currency creation requires consent, prepared wallet review and confirmed submission", () => {
  const source = fs.readFileSync(path.join(app, "components/create-currency-panel.tsx"), "utf8");
  const review = fs.readFileSync(path.join(app, "components/transaction-review.tsx"), "utf8");
  for (const pattern of [/!accepted/, /verifiedConnection/, /partialSign\(issued\)/, /TransactionReview/, /flow\.approve\(\)/, /flow\.recheck\(\)/, /cluster=devnet/]) assert.match(source, pattern);
  for (const pattern of [/wallet.signTransaction/, /skipPreflight: false/, /confirmTransaction/, /result.value.err/, /signedSignature/]) assert.match(review, pattern);
});
