# Solo-X

### The infrastructure for programmable stablecoins.

Permissionless, no-code stablecoin issuance and settlement infrastructure on Solana.

Built by **Team YinYang**.

## Overview

Solo-X is a wallet-first issuance and settlement protocol for custom collateral-backed currencies on Solana. It combines a no-code workspace with reusable on-chain instructions and a TypeScript SDK, allowing issuers and integrators to use a common reserve and redemption model.

**Development status:** Test-network MVP. Currency creation, minting, transfers, conversion, redemption, discovery and reserve inspection are implemented. The protocol is unaudited and is not authorized for mainnet or real funds.

## Problem statement

Launching a redeemable stablecoin requires blockchain engineering, secure collateral management, mint and redemption logic, and settlement infrastructure. These barriers make custom currencies difficult for individuals, communities, businesses and institutions to operate. Multiple custom currencies can also fragment liquidity.

## Our solution

Solo-X aims to provide a wallet-first platform where anyone can create, issue, distribute, manage, exchange and redeem collateral-backed stablecoins without writing code. Reusable on-chain programs enforce reserve and redemption rules.

## Core design pillars

- No-code stablecoin creation.
- Permissionless wallet-first access.
- USDC-backed issuance, with SOL-backed issuance planned.
- Independent on-chain collateral vaults per currency.
- Automated smart-contract-enforced redemption.
- Atomic interoperability between compatible USDC-backed currencies.
- Accessibility to individuals, communities, businesses and institutions.

Ordinary token creation is a complementary feature, separate from collateral-backed currencies.

## How it works

1. Connect a wallet and configure a currency.
2. Initialize its mint and independent collateral vault.
3. Deposit USDC to mint matching units.
4. Distribute or transfer the issued currency.
5. Convert compatible currencies atomically or burn tokens to redeem collateral.

## Protocol lifecycle

| Operation | Implemented test-network behavior |
|---|---|
| Create | Initialize currency state, SPL mint and isolated collateral vault. |
| Mint | Deposit configured USDC and issue equal base units atomically. |
| Transfer | Distribute issued tokens through standard SPL transfers. |
| Convert | Burn source tokens, move collateral between compatible vaults and mint destination tokens in one transaction. |
| Redeem | Burn issued tokens and release matching collateral. |
| Inspect | Read mint supply and vault balances through Solana RPC. |

Depositing test USDC issues an equal number of six-decimal currency units. Redeeming those units burns them and atomically returns the same base-unit amount of test collateral.

## Product experience

The interface uses a dark canvas, Outfit typography and purple-to-green ambient gradients. The workspace provides currency creation, reserve inspection, minting, transfers, conversion, redemption, discovery and activity reconciliation. Wallet signatures authorize transactions; the frontend never holds private keys.

## Architecture

```mermaid
flowchart TD
 W[User wallet] --> F[No-code web interface]
 F --> S[TypeScript SDK]
 S --> P[Solana Anchor program]
 P --> C[Currency state PDA]
 P --> V[Independent USDC vault]
 P --> M[SPL stablecoin mint]
 F --> R[RPC reserve and supply reads]
 R --> V
 R --> M
```

The proposed MVP uses six-decimal SPL tokens and program-controlled mint and vault authorities. Minting and redemption exchange equal base units of collateral and issued tokens. Conversion moves collateral between validated vaults atomically. See [architecture](ARCHITECTURE.md) for constraints and security assumptions.

## Security model and limitations

- Reserve balance must cover outstanding supply; direct burns or donations may produce excess reserves.
- Program-derived authorities control minting and vault withdrawals.
- Validate account ownership, PDA seeds, mint relationships, token program and signers.
- Reject zero amounts, arithmetic errors and incompatible conversion routes.
- Test reserve isolation, transaction rollback and cross-vault substitution.
- USDC issuer risk and program upgrade authority remain trust assumptions.
- SOL-backed issuance is outside the initial MVP and requires oracle, liquidation and bad-debt mechanisms.

## Ecosystem impact

Solo-X aims to expand access to Solana financial infrastructure, generate recurring on-chain activity, improve reserve transparency, and give developers reusable issuance and settlement tools. SOL collateral utility is a future objective, not a deployed capability.

## Use cases

| Audience | Potential application |
|---|---|
| Communities and campuses | Redeemable local payment units |
| Businesses | Branded settlement and payment assets |
| Gaming platforms | Collateral-backed in-game economies |
| Fintech developers | SDK-based issuance and redemption integrations |

## MVP acceptance targets

- Create two independent USDC-backed test currencies.
- Mint, transfer, convert and redeem using wallet-authorized transactions.
- Verify supply and reserve accounting before and after operations.
- Reject unauthorized or invalid transactions without partial state changes.
- Demonstrate the full lifecycle on devnet using clearly labeled test collateral.

## Getting started

Clone the repository to run the test-network MVP or review the architecture:

```bash
git clone https://github.com/Team-YinYang/Solo-X.git
cd Solo-X
```

The Anchor workspace is ready for local development. Follow the [local setup guide](docs/SETUP.md) to install the pinned toolchain, start a validator and run the smoke test.

The Next.js app and SDK live in `apps/web` and `packages/sdk`. With Node 22 and npm 10, run `npm ci`, `npm run dev`, `npm run lint`, `npm run typecheck`, `npm run build`, and `npm run test`. See [web and SDK setup](docs/WEB_SDK.md) and [wallet connection](docs/WALLET.md). Protocol transactions require the configured Solo-X program, test SOL for fees, and test USDC collateral.

## Proposed technology stack

| Layer | Technology |
|---|---|
| Blockchain | Solana |
| On-chain program | Rust, Anchor, SPL Token |
| Interface | Next.js, TypeScript, Tailwind CSS |
| Wallet | Solana Wallet Adapter |
| SDK | TypeScript |
| Testing | Anchor, local validator |
| CI | GitHub Actions |
| Initial deployment | Devnet |

## Development backlog

| Workstream | Issues |
|---|---|
| Foundation and CI | [#1](../../issues/1), [#2](../../issues/2), [#3](../../issues/3) |
| Core protocol | [#4](../../issues/4), [#5](../../issues/5), [#6](../../issues/6), [#7](../../issues/7), [#8](../../issues/8) |
| SDK | [#9](../../issues/9) |
| Frontend | [#10](../../issues/10), [#11](../../issues/11), [#12](../../issues/12), [#13](../../issues/13), [#14](../../issues/14) |
| Security and demo | [#15](../../issues/15), [#16](../../issues/16) |
| Stretch features | [#17](../../issues/17), [#18](../../issues/18) |
| Post-MVP | [#19](../../issues/19), [#20](../../issues/20) |

[View all issues](https://github.com/Team-YinYang/Solo-X/issues)

## Documentation and contributions

- [Architecture](ARCHITECTURE.md)
- [Roadmap](ROADMAP.md)
- [Contribution guidelines](CONTRIBUTING.md)
- [Local setup](docs/SETUP.md)
- [Currency initialization](docs/CURRENCY_INITIALIZATION.md)
- [Collateral-backed minting](docs/MINTING.md)
- [Wallet connection](docs/WALLET.md)
- [Reproducible lifecycle quickstart](docs/QUICKSTART_LIFECYCLE.md)

Claim an issue, work on a feature branch and submit a reviewed pull request with tests. Setup commands will be added after scaffolding.


## Governance and production launch controls

**Mainnet is not authorized.** All deployment and security claims in this
repository are development targets, not operational assurances. An upgrade
authority may replace on-chain program logic; reserve accounting alone does not
guarantee stable collateral value or off-chain legal redemption. Before any
production decision, maintainers must verify upgrade custody on chain, approve
multisig/key handling, obtain an independent audit, rehearse incident response,
review applicable compliance requirements, and record evidence for every gate.

- [Governance and production-readiness policy](docs/PRODUCTION_READINESS.md)
- [Security disclosure policy](SECURITY.md)
- [Machine-readable launch gates](docs/launch-gates.json)

Run `node .github/scripts/check-launch-gates.cjs` to inspect outstanding
requirements; `node .github/scripts/check-launch-gates.cjs --assert-mainnet`
is intentionally failing until independently reviewed gates are recorded.
This is an advisory check and does not itself prevent a separate deployment
system from deploying a program.

## Status and security

Test-network MVP. No audited program exists. Use a local validator or test network with clearly labelled test collateral only, and never deposit real funds. SOL-backed issuance requires a separate oracle, liquidation and bad-debt design. License selection is pending team approval.
