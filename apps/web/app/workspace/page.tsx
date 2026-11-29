import Image from "next/image";
import Link from "next/link";
import { BulkTransferPanel } from "../../components/bulk-transfer-panel";
import { ConversionTransferPanel } from "../../components/conversion-transfer-panel";
import { CreateCurrencyPanel } from "../../components/create-currency-panel";
import { CurrencyDiscoveryPanel } from "../../components/currency-discovery-panel";
import { HistoryReconciliationPanel } from "../../components/history-reconciliation-panel";
import { MintRedeemPanel } from "../../components/mint-redeem-panel";
import { ReserveDashboard } from "../../components/reserve-dashboard";
import { WalletPanel } from "../../components/wallet-panel";

const tools = [
  { href: "#create-tool", title: "Create currency", detail: "Set your name, symbol, and metadata, then create the mint and reserve vault on-chain.", status: "Configure", featured: true },
  { href: "#directory-tool", title: "Currency directory", detail: "Load verified currencies, supplies, and reserves directly from the network.", status: "Live state" },
  { href: "#mint-tool", title: "Mint & redeem", detail: "Deposit collateral to issue tokens or burn tokens to reclaim collateral.", status: "1:1 lifecycle" },
  { href: "#exchange-tool", title: "Convert & transfer", detail: "Convert compatible currencies or send tokens to another wallet.", status: "Wallet signed" },
  { href: "#reserve-tool", title: "Reserve health", detail: "Inspect current supply, reserves, backing ratio, and RPC freshness.", status: "Live balances" },
];

export default function WorkspacePage() {
  return (
    <main className="shell workspace-shell">
      <header className="header">
        <Link href="/" className="brand" aria-label="Solo-X home">
          <Image className="brand-logo" src="/solo-x-logo.png" alt="" width={44} height={44} priority />
          <span>Solo-X</span>
        </Link>
        <nav className="site-nav" aria-label="Workspace navigation">
          <Link className="active" href="/workspace">Workspace</Link>
          <a href="https://github.com/Team-YinYang/Solo-X" target="_blank" rel="noreferrer">Documentation</a>
        </nav>
        <WalletPanel />
      </header>

      <section className="workspace-intro">
        <span className="eyebrow"><i aria-hidden="true" /> Currency workspace</span>
        <h1>Your currency. <span>Your rules.</span></h1>
        <p className="lede">Connect a Solana wallet, create a named currency, then mint, transfer, convert, inspect, and redeem it using verified on-chain state.</p>
      </section>

      <section className="tool-grid" aria-label="Solo-X tools">
        {tools.map((tool) => (
          <a className={`tool-card${tool.featured ? " featured" : ""}`} href={tool.href} key={tool.title}>
            <div className="tool-copy"><h2>{tool.title}</h2><p>{tool.detail}</p><strong>Open tool</strong></div>
            <span className="tool-status">{tool.status}</span>
          </a>
        ))}
      </section>

      <section className="live-tools">
        <div className="section-heading">
          <span className="eyebrow"><i aria-hidden="true" /> Live protocol tools</span>
          <h2>Build and manage your currency.</h2>
          <p>Values below come from your input or verified network state. Every write is reviewed before your wallet signs.</p>
        </div>
        <div className="protocol-grid">
          <div id="create-tool"><CreateCurrencyPanel /></div>
          <div id="directory-tool"><CurrencyDiscoveryPanel /></div>
          <div id="reserve-tool"><ReserveDashboard /></div>
          <div id="mint-tool"><MintRedeemPanel /></div>
          <div id="exchange-tool"><ConversionTransferPanel /></div>
          <BulkTransferPanel />
          <HistoryReconciliationPanel />
        </div>
      </section>

      <footer className="footer">
        <Link className="back" href="/">Back to overview</Link>
        <span>Test network only · No real funds · Protocol has not been independently audited</span>
      </footer>
    </main>
  );
}
