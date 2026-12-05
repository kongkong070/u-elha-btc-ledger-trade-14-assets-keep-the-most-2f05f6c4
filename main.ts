// BTC Ledger bot: alt-index trend following against BTC.
//
// Reads one JSON candle line per asset per 15-minute step on stdin
// (ETH, SOL, RAY quoted in BTC, prices in pBTC) and answers each line
// with one decision: hold, or buy/sell a whole percent (20-100) of
// total holdings. Orders fill at the asset's next candle open with a
// 0.3% fee; the score is final BTC times (1 - worst drawdown), so
// the bot's first job is to not give back equity: it sits in BTC
// unless the alt index (equal-weight geometric mean of ETH/SOL/RAY
// vs BTC) has risen more than 1% over the last 6 hours, holds the
// strongest asset by 8-hour momentum sized by signal strength
// (30-85% of holdings), and exits back to BTC as soon as the index
// trend fades below +0.7% over 6 hours. A 4-hour cooldown after an
// exit keeps it from whipsawing straight back in.

import * as readline from "node:readline";

const ASSETS = ["ETH", "SOL", "RAY"] as const;
type Asset = (typeof ASSETS)[number];

const L = 24; // signal lookback: 24 steps = 6 hours
const THETA_IN = 0.01; // enter when index +1% over L
const THETA_OUT = 0.007; // exit when index trend fades below +0.7% over L
const COOLDOWN = 16; // steps to wait after an exit before re-entering
const MOM_LB = 32; // asset pick: 32-step (8h) momentum

interface Pending {
  kind: "buy" | "sell";
  asset: Asset;
  amount: number; // buy: BTC spend; sell: asset quantity
}

// Approximate float books: orders are percent-of-holdings, so the
// engine does the exact integer accounting; the bot only needs
// weights accurate enough to size its next order.
class Books {
  btc = 1.0;
  qty: Record<Asset, number> = { ETH: 0, SOL: 0, RAY: 0 };
  latest: Partial<Record<Asset, number>> = {}; // close in BTC
  pending: Pending[] = [];

  equity(): number {
    let e = this.btc;
    for (const a of ASSETS) e += this.qty[a] * (this.latest[a] ?? 0);
    return e;
  }

  weight(a: Asset): number {
    const e = this.equity();
    if (e <= 0 || this.latest[a] === undefined) return 0;
    return (this.qty[a] * (this.latest[a] as number)) / e;
  }

  // Apply this asset's pending orders at its new candle open.
  applyFills(asset: Asset, openBtc: number): void {
    const rest: Pending[] = [];
    for (const o of this.pending) {
      if (o.asset !== asset) {
        rest.push(o);
        continue;
      }
      if (o.kind === "buy") {
        this.btc -= o.amount;
        this.qty[asset] += (o.amount * 0.997) / openBtc;
      } else {
        const q = Math.min(o.amount, this.qty[asset]);
        this.qty[asset] -= q;
        this.btc += q * openBtc * 0.997;
      }
    }
    this.pending = rest;
  }

  pendingBuySpend(): number {
    let s = 0;
    for (const o of this.pending) if (o.kind === "buy") s += o.amount;
    return s;
  }
}

const books = new Books();
const hist: Record<Asset, number[]> = { ETH: [], SOL: [], RAY: [] };
const firstClose: Partial<Record<Asset, number>> = {};
const indexHist: number[] = []; // log alt-index level per completed step
let curT: number | null = null;
let step = -1;
let cooldownUntil = -1;
let riskOn = false;
let indexFlushedForStep = -1;

function assetMom(a: Asset, lb: number): number | null {
  const h = hist[a];
  if (h.length <= lb) return null;
  return Math.log(h[h.length - 1] / h[h.length - 1 - lb]);
}

function flushIndex(): void {
  if (indexFlushedForStep === step) return;
  if (ASSETS.some((a) => firstClose[a] === undefined || hist[a].length === 0)) return;
  let lvl = 0;
  for (const a of ASSETS) {
    lvl += Math.log(hist[a][hist[a].length - 1] / (firstClose[a] as number));
  }
  indexHist.push(lvl / ASSETS.length);
  indexFlushedForStep = step;
}

function doBuy(asset: Asset, pct: number): string {
  let spend = (books.equity() * pct) / 100;
  if (spend > books.btc * 0.999) {
    pct = Math.floor((books.btc / books.equity()) * 100);
    if (pct < 20) return '{"action":"hold"}';
    spend = (books.equity() * pct) / 100;
  }
  books.pending.push({ kind: "buy", asset, amount: spend });
  return `{"action":"buy","pct":${pct}}`;
}

function decide(asset: Asset, closeBtc: number): string {
  if (indexHist.length <= L) return '{"action":"hold"}';
  const sig = indexHist[indexHist.length - 1] - indexHist[indexHist.length - 1 - L];
  const w = books.weight(asset);

  if (riskOn && sig < THETA_OUT) {
    riskOn = false;
    cooldownUntil = step + COOLDOWN;
  }
  if (!riskOn && sig > THETA_IN && step >= cooldownUntil) {
    riskOn = true;
  }
  if (!riskOn) {
    if (w > 0.05) {
      books.pending.push({ kind: "sell", asset, amount: books.qty[asset] });
      return '{"action":"sell","pct":100}';
    }
    return '{"action":"hold"}';
  }

  // Risk-on: hold the strongest asset, sized by signal strength.
  let best: Asset | null = null;
  let bestMom = -Infinity;
  for (const a of ASSETS) {
    const m = assetMom(a, MOM_LB);
    if (m !== null && m > bestMom) {
      bestMom = m;
      best = a;
    }
  }
  if (best === null) return '{"action":"hold"}';

  let size = Math.trunc(30 + 4000 * (sig - THETA_IN));
  size = Math.max(30, Math.min(85, size));
  const totalW = ASSETS.reduce((s, a) => s + books.weight(a), 0);
  const committed = totalW + books.pendingBuySpend() / Math.max(books.equity(), 1e-9);
  if (asset === best && w < 0.05 && committed < size / 100 - 0.02) {
    return doBuy(asset, size);
  }
  return '{"action":"hold"}';
}

function validate(msg: unknown): { asset: Asset; t: number; open: bigint; close: bigint } | null {
  if (typeof msg !== "object" || msg === null) return null;
  const m = msg as Record<string, unknown>;
  if (!ASSETS.includes(m.asset as Asset)) return null;
  if (typeof m.t !== "number" || !Number.isFinite(m.t)) return null;
  if (curT !== null && m.t < curT) return null; // steps never go backwards
  let open: bigint, close: bigint;
  try {
    open = BigInt(m.open as string);
    close = BigInt(m.close as string);
  } catch {
    return null;
  }
  if (open <= 0n || close <= 0n) return null;
  return { asset: m.asset as Asset, t: m.t, open, close };
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on("line", (line) => {
  let answer = '{"action":"hold"}';
  try {
    const v = validate(JSON.parse(line));
    if (v !== null) {
      const { asset, t } = v;
      const openBtc = Number(v.open) / 1e12;
      const closeBtc = Number(v.close) / 1e12;
      if (t !== curT) {
        flushIndex(); // close out the previous step if RAY never came
        curT = t;
        step += 1;
      }
      books.applyFills(asset, openBtc);
      books.latest[asset] = closeBtc;
      hist[asset].push(closeBtc);
      if (firstClose[asset] === undefined) firstClose[asset] = closeBtc;
      if (asset === "RAY") flushIndex();
      answer = decide(asset, closeBtc);
    }
  } catch {
    answer = '{"action":"hold"}';
  }
  process.stdout.write(answer + "\n");
});
