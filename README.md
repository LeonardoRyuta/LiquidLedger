# LiquidLedger — Confidential Invoice-Financing on Canton

A privacy-preserving marketplace where small businesses get their unpaid invoices
financed through **sealed-bid auctions** that competitors can't see, settled with
**atomic delivery-vs-payment**. Built for the Encode Club *Build on Canton* Hackathon.

> **The one-liner for judges:** Receivables financing is a multi-trillion-dollar
> market that still runs on email and PDFs, because firms won't expose their rates
> and customer lists to competitors. On a public chain, on-chain bids leak. Canton
> is the only network where **sealed-bid price discovery** and **atomic settlement**
> are both *native* — so financiers compete without leaking, and settlement is
> instant and final.

---

## Why this is a Canton app (and not an Ethereum one)

Two things Canton does natively that you can't easily replicate elsewhere, both
load-bearing here:

1. **Sub-transaction privacy.** A contract is delivered only to its *stakeholders*
   (signatories + observers). Each `Bid` has stakeholders `{bidder, SME}` only, so
   financier B is never even a witness to financier A's bid. The sealed-bid
   guarantee is enforced by the network, not by app code or ZK gadgets.
2. **Atomic delivery-vs-payment.** A single Daml transaction is all-or-nothing, so
   the invoice token and the cash change hands together or not at all — no
   counterparty/settlement risk.

## How it works

```
SME ──tokenize──> Invoice          (signatory: registry, observer: SME)
SME ──list──────> InvoiceListing   (signatory: SME only — bidder set never leaks)

FinancierA ──lock cash + bid──> Bid  (stakeholders: {FinancierA, SME})   ⟂ invisible to B
FinancierB ──lock cash + bid──> Bid  (stakeholders: {FinancierB, SME})   ⟂ invisible to A

SME ──Bid_Accept (one tx)──> invoice → winner  AND  escrowed cash → SME   (atomic)
Losing financier ──Bid_Withdraw──> reclaims escrowed cash
```

When a financier bids, it locks its cash into a `LockedCash` escrow earmarked for
the SME (proof of funds the SME can see, rivals cannot). By **signing the Bid**, the
financier pre-delegates the authority to release that escrow *if* the SME accepts —
which is what lets the SME's single `Bid_Accept` transaction move both legs.

## Project layout

| Path | What's in it |
|---|---|
| `daml/Tokens.daml` | `Cash`, `LockedCash` (escrow), `Invoice` — self-contained asset templates |
| `daml/Marketplace.daml` | `InvoiceListing`, `Bid` (+ `Bid_Accept` atomic DvP, `Bid_Withdraw`) |
| `daml/Tests.daml` | Daml Script tests proving **privacy** + **atomicity**, and the `initialize` demo seed |
| `daml.yaml` | Project config (Daml SDK 2.10.4 for local dev; deploy to Canton 3.4 via CNQS) |
| `frontend/` | React + Vite + TypeScript UI; talks to the HTTP JSON API (thin client in `src/ledger.ts`) |
| `pitch/` | Pitch deck — `index.html` (14 slides) + exported `LiquidLedger-Pitch.pdf` |
| `scripts/` | One-shot helpers: toolchain install, start backend, generate config, e2e test, export PDF |

## Status — verified working ✅

This was built and run end to end on Windows (WSL2 Ubuntu + Daml SDK 2.10.4 +
Canton sandbox + HTTP JSON API; React/Vite frontend on Windows Node):

- `daml test` → `testHappyPath: ok`, `testNoDoubleSettle: ok` (privacy + atomicity).
- `scripts/e2e-test.sh` → over the live JSON API: FinancierA sees **1** bid,
  FinancierB sees **1**, SME sees **2**; after accept, FinancierA owns the invoice
  and SME holds $96k — `E2E PASS ✅`.
- Frontend serves at `localhost:5173`, proxies to the ledger, `tsc --noEmit` clean.

## Pitch deck

A self-contained 14-slide deck in `pitch/`:

- **View / present:** open `pitch/index.html` in any browser; arrow keys / space to navigate, it auto-scales to the window.
- **PDF (already exported):** `pitch/LiquidLedger-Pitch.pdf` (16:9, 14 pages).
- **Re-export** after edits: `powershell -File scripts\export-pitch-pdf.ps1` (uses headless Edge/Chrome). Manual fallback: open `index.html`, `Ctrl+P` → *Save as PDF*, Layout *Landscape*, Margins *None*, Background graphics *on*.

## Run it

### Prerequisites (one time)
- **WSL2 Ubuntu** (no root needed for setup) and **Node.js 18+** on Windows.
- Install the toolchain into your WSL home (JDK 17 + Daml SDK 2.10.4 — no rc files
  touched, no `sudo`):
  ```bash
  # in WSL:
  bash scripts/setup-toolchain.sh   # downloads + extracts JDK 17
  bash scripts/install-daml.sh      # downloads + installs Daml SDK 2.10.4 to ~/.daml
  ```
  `daml`/`java` end up at `~/.daml/bin` and `~/jdk17/bin`. The scripts export those
  for their own run; for ad-hoc commands prepend them to `PATH`.

### Fast loop: model + tests
```bash
# in WSL, from the project root:
daml test     # asserts privacy + atomicity headless
```

### Full app (3 terminals)
```bash
# 1) WSL — backend: Canton sandbox + init seed + JSON API on 0.0.0.0:7575
bash scripts/start-backend.sh

# 2) WSL — once it's up, mint per-party dev tokens + discover ids/listing,
#    writing frontend/public/ledger-config.json and frontend/.env.local
bash scripts/gen-config.sh

# 3) Windows — the UI (proxies /v1 to the WSL ledger via the WSL IP)
cd frontend && npm install && npm run dev
# open http://localhost:5173
```
Re-run `gen-config.sh` after any backend restart (party ids change each run).
Want a one-command JSON-API check instead of the UI? `bash scripts/e2e-test.sh`.

> **Why the WSL-IP dance:** WSL2 localhost forwarding is unreliable here, so the
> JSON API binds `0.0.0.0` and Vite (on Windows) proxies to the WSL IP, which
> `gen-config.sh` writes into `frontend/.env.local`. This sidesteps browser CORS:
> the browser only ever talks to Vite's own origin.

### Deploying to real Canton (3.4 via CNQS)
The contract logic is unchanged; bump `daml.yaml` `sdk-version` to `3.4.11` and
build/deploy inside the **Canton Network Quickstart** (`git clone
digital-asset/cn-quickstart`, `make install-daml-sdk && make setup && make start`),
swapping the cash leg for Canton Coin via the CIP-56 token standard (see Roadmap).

## The demo (≈3 minutes)

1. Open `http://localhost:5173`. You start as **Financier A** — place a sealed bid
   (locks your $96k into escrow).
2. Switch to the **Financier B** tab: note B's screen shows **only B's own bids** —
   A's bid is invisible. Place B's $94k bid. *(the money shot — privacy is real,
   enforced by Canton, not hidden by the UI)*
3. Switch to the **SME (seller)** tab: it shows **both** sealed bids. Accept A's $96k.
4. Settlement fires in one atomic transaction — the SME now shows **$96k received**
   and, back on the Financier A tab, **A now holds invoice INV-001**.
5. Financier B can **Withdraw** to reclaim its escrow. Nothing leaked; nothing stuck.

## Roadmap

- [x] **MVP** — sealed-bid privacy + atomic escrow DvP, self-contained Daml + tests.
- [x] **Frontend** — React/Vite/TS, party-switch UI, live against the JSON API.
- [ ] **Stretch: real Canton Coin** — replace the cash leg with Canton Coin and settle
      via the CIP-56 token standard's 3-phase **Allocation** DvP (`Allocation_ExecuteTransfer`).
- [ ] **Stretch** — partial financing (cash splitting), secondary market,
      repayment/default lifecycle, bid deadlines, explicit-disclosure discovery.

## Key references
- Canton Quickstart: https://github.com/digital-asset/cn-quickstart
- CIP-56 Token Standard: https://github.com/canton-foundation/cips/blob/main/cip-0056/cip-0056.md · ref impl https://github.com/hyperledger-labs/splice/tree/main/token-standard
- Daml privacy model: https://docs.digitalasset.com/overview/3.4/explanations/ledger-model/ledger-privacy.html
- Atomic swap pattern: https://github.com/digital-asset-archive/wallet-sample-app-digital-asset/blob/main/AtomicSwap.md
