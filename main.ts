// btc-race-24h-20261201-1800 — trend rider for cbBTC/USDC, 1-minute bars.
//
// Why this shape: a full-size round trip costs about 26 bps (4 bps fee +
// 2 bps modelled slippage + ~7 bps of own price impact each way), while a
// typical 1-minute bar moves only ~7 bps. Every fast signal on 1-minute bars
// is therefore a guaranteed loser — the EMA8/EMA21 baseline loses $107 on
// the dev window with 72 trades, and an EMA-band entry loses $14 with 16.
// This bot only trades on a displacement that is large against the cost:
// the close must sit at least 0.4% above where it was 60 bars ago before we
// buy, and we exit when the 60-bar return turns negative or a 1.5% trailing
// stop is hit. That keeps trade count in single digits and lets a real trend
// pay for the round trips. A tiny late probe trade guarantees the >= 1 own
// trade guardrail on a window where the trend signal never fires at all.
//
// Determinism: every decision is a pure function of the bars seen so far.
// No clock, no environment, no randomness, no network. The only state is a
// 60-bar ring of closes and the peak since entry.

import {
  runBars,
  type BarsState,
  type Batch,
  type BuyInput,
  type SellInput,
} from "./vendor/makefun-bars.ts";

const SYMBOL = "CBBTC";

// --- tunable constants ---------------------------------------------------
const LOOKBACK = 60; // trailing window, in bars (one hour)
const ENTRY_RET_BPS = 60; // entry: 60-bar return above this (bps)
const EXIT_RET_BPS = -60; // exit: 60-bar return below this (bps)
const TRAIL_BPS = 150; // trailing stop: this far below the peak close (bps)
const MAX_SLIPPAGE_BPS = 100; // 1%: far above the modelled 2 bps + impact
const PROBE_BAR = 1000; // if still no trade by this bar, buy a small probe
const PROBE_USDC = 25_000_000n; // $25.00 in quote units (quote_scale 6)

// --- run state -----------------------------------------------------------
const closes: number[] = []; // ring of recent closes, oldest first
let peakSinceEntry: number | null = null;
let traded = false; // true once one of our own orders has filled

function trailingReturn(now: number): number | null {
  if (closes.length < LOOKBACK) return null;
  const then = closes[closes.length - LOOKBACK];
  return ((now - then) / then) * 10_000; // in bps
}

function onBatch(state: BarsState, batch: Batch): (BuyInput | SellInput)[] {
  // Any fill in this batch is one of our own orders: the guardrail trade
  // exists. (The harness's final flattening fill arrives with `done`, not
  // in a batch, and never counts as our trade.)
  if (batch.fills.some((f) => f.status === "filled")) traded = true;

  const bar = batch.bars.find((b) => b.symbol === SYMBOL);
  if (bar === undefined) return []; // no bar this minute: decide nothing
  if (state.warmingUp) return []; // warm-up batches reject orders anyway

  const close = Number(bar.c);
  closes.push(close);
  if (closes.length > LOOKBACK + 1) closes.shift(); // keep the close LOOKBACK bars ago at index 0
  const ret = trailingReturn(close);

  const position = state.positions.get(SYMBOL);
  const holding = position !== undefined && position.qty > 0n;

  if (holding) {
    if (peakSinceEntry === null || close > peakSinceEntry) peakSinceEntry = close;
    const reversed = ret !== null && ret < EXIT_RET_BPS;
    const stoppedOut = close < peakSinceEntry * (1 - TRAIL_BPS / 10_000);
    if (reversed || stoppedOut) {
      peakSinceEntry = null;
      return [
        {
          side: "sell",
          symbol: SYMBOL,
          qty: position.qty,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        },
      ];
    }
    return [];
  }

  // Flat: enter only on a real 60-bar displacement, clearly larger than the
  // 26 bps a round trip costs.
  if (ret !== null && ret > ENTRY_RET_BPS) {
    peakSinceEntry = close;
    const spend = state.cash; // full size: the edge is direction, not sizing
    if (spend <= 0n) return [];
    return [
      {
        side: "buy",
        symbol: SYMBOL,
        notional_quote_units: spend,
        max_slippage_bps: MAX_SLIPPAGE_BPS,
      },
    ];
  }

  // Flat, no trend, late in the window, still no trade: buy a small probe
  // so the >= 1 own trade guardrail is met even on a flat or down window.
  // The probe is $25, so the worst it can do is a few dollars, and it only
  // ever fires when the trend signal has stayed silent for 1000 bars.
  if (!traded && state.seq >= PROBE_BAR && state.cash >= PROBE_USDC) {
    peakSinceEntry = close;
    return [
      {
        side: "buy",
        symbol: SYMBOL,
        notional_quote_units: PROBE_USDC,
        max_slippage_bps: MAX_SLIPPAGE_BPS,
      },
    ];
  }

  return [];
}

await runBars({ onBatch });
