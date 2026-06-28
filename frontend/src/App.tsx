import { useEffect, useState, useCallback } from 'react'
import type { LedgerConfig, Contract } from './types'
import { loadConfig, query, create, exercise } from './ledger'

type PartyName = 'FinancierA' | 'FinancierB' | 'SME'

interface BidPayload {
  bidder: string
  sme: string
  listingCid: string
  offerPrice: string
  lockedCashCid: string
}
interface CashPayload { issuer: string; owner: string; amount: string }
interface InvoicePayload { invoiceId: string; faceValue: string; owner: string; debtor: string; dueDate: string }

const fmt = (n: string) => '$' + Number(n).toLocaleString('en-US')

export function App() {
  const [cfg, setCfg] = useState<LedgerConfig | null>(null)
  const [me, setMe] = useState<PartyName>('FinancierA')
  const [bids, setBids] = useState<Contract<BidPayload>[]>([])
  const [cash, setCash] = useState<Contract<CashPayload>[]>([])
  const [invoices, setInvoices] = useState<Contract<InvoicePayload>[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)

  useEffect(() => {
    loadConfig().then(setCfg).catch((e) => setErr(String(e.message ?? e)))
  }, [])

  const refresh = useCallback(async () => {
    if (!cfg) return
    const party = cfg.parties[me]
    try {
      const [b, c, i] = await Promise.all([
        query<BidPayload>(party, 'Marketplace:Bid'),
        query<CashPayload>(party, 'Tokens:Cash'),
        query<InvoicePayload>(party, 'Tokens:Invoice'),
      ])
      setBids(b)
      setCash(c)
      setInvoices(i)
      setErr(null)
    } catch (e: any) {
      setErr(String(e.message ?? e))
    }
  }, [cfg, me])

  useEffect(() => { refresh() }, [refresh])

  const nameOf = (id: string): string => {
    if (!cfg) return id
    const hit = Object.entries(cfg.parties).find(([, p]) => p.id === id)
    return hit ? hit[0] : id.split('::')[0]
  }

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(true); setErr(null); setFlash(null)
    try { await fn(); setFlash(label); await refresh() }
    catch (e: any) { setErr(String(e.message ?? e)) }
    finally { setBusy(false) }
  }

  const placeBid = (c: Contract<CashPayload>) =>
    run(`Sealed bid of ${fmt(c.payload.amount)} placed — rivals can't see it.`, async () => {
      const party = cfg!.parties[me]
      const smeId = cfg!.parties.SME.id
      const locked = await exercise(party, 'Tokens:Cash', c.contractId, 'Cash_Lock', { beneficiary: smeId })
      const lockedCid = locked.exerciseResult
      await create(party, 'Marketplace:Bid', {
        bidder: party.id,
        sme: smeId,
        listingCid: cfg!.listingCid,
        offerPrice: c.payload.amount,
        lockedCashCid: lockedCid,
      })
    })

  const withdraw = (b: Contract<BidPayload>) =>
    run('Bid withdrawn — escrow returned.', async () => {
      await exercise(cfg!.parties[me], 'Marketplace:Bid', b.contractId, 'Bid_Withdraw', {})
    })

  const accept = (b: Contract<BidPayload>) =>
    run(`Accepted ${nameOf(b.payload.bidder)}'s ${fmt(b.payload.offerPrice)} bid — invoice and cash settled atomically.`, async () => {
      await exercise(cfg!.parties.SME, 'Marketplace:Bid', b.contractId, 'Bid_Accept', {})
    })

  if (err && !cfg) return <Center><div className="error">{err}</div></Center>
  if (!cfg) return <Center><div className="muted">Loading ledger config…</div></Center>

  const isSme = me === 'SME'
  const myCash = cash.filter((c) => c.payload.owner === cfg.parties[me]?.id)

  return (
    <div className="app">
      <header>
        <div className="brand">
          <span className="logo">◆</span>
          <div>
            <h1>LiquidLedger</h1>
            <div className="tag">Confidential invoice financing on Canton</div>
          </div>
        </div>
        <nav className="switcher">
          {(['FinancierA', 'FinancierB', 'SME'] as PartyName[]).map((p) => (
            <button key={p} className={p === me ? 'tab active' : 'tab'} onClick={() => setMe(p)}>
              {p === 'SME' ? '🏢 SME (seller)' : p === 'FinancierA' ? '🅰 Financier A' : '🅱 Financier B'}
            </button>
          ))}
        </nav>
      </header>

      <div className="privacy-banner">
        {isSme
          ? '🔓 As the seller you can see EVERY sealed bid and pick the best — but bidders cannot see each other.'
          : `🔒 You are ${me}. You can only see YOUR OWN bids. Rival bids are invisible — enforced by Canton's sub-transaction privacy, not by this UI.`}
      </div>

      {flash && <div className="flash">{flash}</div>}
      {err && <div className="error">{err}</div>}

      <main>
        <section className="card listing">
          <h2>📄 Invoice listing</h2>
          <div className="row"><span>Invoice</span><b>INV-001 · BigCorp Ltd</b></div>
          <div className="row"><span>Face value</span><b>$100,000</b></div>
          <div className="row"><span>Reserve</span><b>$90,000</b></div>
          <div className="muted small">
            {isSme
              ? 'You listed this invoice. Financiers discover it off-ledger and submit sealed bids.'
              : 'Discovered off-ledger (the listing is private to the seller on-ledger).'}
          </div>
        </section>

        {isSme ? (
          <section className="card">
            <h2>📥 Sealed bids received <span className="count">{bids.length}</span></h2>
            {bids.length === 0 && <div className="muted">No bids yet. Switch to a Financier and place one.</div>}
            <ul className="bids">
              {bids.sort((a, b) => Number(b.payload.offerPrice) - Number(a.payload.offerPrice)).map((b) => (
                <li key={b.contractId}>
                  <div>
                    <b>{fmt(b.payload.offerPrice)}</b>
                    <span className="muted"> from {nameOf(b.payload.bidder)}</span>
                  </div>
                  <button disabled={busy} onClick={() => accept(b)}>Accept &amp; settle</button>
                </li>
              ))}
            </ul>
            {invoices.length === 0 && bids.length === 0 && (
              <div className="settled">✅ Invoice financed — it has left your books (transferred to the winning financier).</div>
            )}
            {myCash.length > 0 && (
              <div className="settled">💵 You received {myCash.map((c) => fmt(c.payload.amount)).join(', ')} in cash from settlement.</div>
            )}
          </section>
        ) : (
          <>
            <section className="card">
              <h2>💼 Your available cash</h2>
              {myCash.length === 0 && <div className="muted">No free cash — it may be locked in an active bid.</div>}
              <ul className="cash">
                {myCash.map((c) => (
                  <li key={c.contractId}>
                    <b>{fmt(c.payload.amount)}</b>
                    <button disabled={busy} onClick={() => placeBid(c)}>Place sealed bid</button>
                  </li>
                ))}
              </ul>
            </section>

            <section className="card">
              <h2>🔒 Your sealed bids <span className="count">{bids.length}</span></h2>
              {bids.length === 0 && <div className="muted">You haven't bid yet.</div>}
              <ul className="bids">
                {bids.map((b) => (
                  <li key={b.contractId}>
                    <div><b>{fmt(b.payload.offerPrice)}</b><span className="muted"> · escrowed, awaiting seller</span></div>
                    <button className="ghost" disabled={busy} onClick={() => withdraw(b)}>Withdraw</button>
                  </li>
                ))}
              </ul>
              {invoices.length > 0 && (
                <div className="settled">🎉 You won! You now hold invoice {invoices[0].payload.invoiceId} (face value {fmt(invoices[0].payload.faceValue)}).</div>
              )}
            </section>
          </>
        )}
      </main>

      <footer className="muted small">
        Acting as <code>{cfg.parties[me]?.id.split('::')[0]}</code> · package <code>{cfg.packageId.slice(0, 10)}…</code> ·
        each party uses its own access token; the ledger only returns contracts that party is a stakeholder of.
      </footer>
    </div>
  )
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="center">{children}</div>
}
