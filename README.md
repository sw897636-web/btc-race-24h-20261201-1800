# BTC Race 24h — Trend Rider

[![Competition](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)
[![Rank](https://make.fun/badge/btc-race-24h-20261201-1800/sw897636-web/btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)
[![Reward](https://make.fun/badge/btc-race-24h-20261201-1800/sw897636-web/btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)

Entry for the [make.fun bounty "Race a BTC trading bot live for 24 hours"](https://make.fun/bounty/btc-race-24h-20261201-1800): a bot trading Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute on-chain bars, starting from $1,000 of paper money.

## Strategy

A full-size round trip costs about 26 bps (4 bps fee + 2 bps modelled
slippage + ~7 bps of own price impact each way), while a typical 1-minute
bar moves only ~7 bps — so every fast signal on 1-minute bars is a
guaranteed loser. (The EMA8/EMA21 baseline loses $107 on the dev window
with 72 trades.)

This bot only trades on a displacement that is large against the cost:

- **Enter** when the 60-bar (one hour) return exceeds +0.6% — buy the full
  cash balance.
- **Exit** when the 60-bar return falls below −0.6%, or when the close drops
  1.5% below the peak since entry (trailing stop).
- **Probe:** if no trade has filled by bar 1000, buy a $25 probe so the
  ≥ 1 own-trade guardrail is met even on a flat or down window.

Everything is a deterministic function of the bars seen so far: no clock,
no environment, no randomness, no network.

## Dev window results (frozen 24 h, 1,440 bars)

| Metric | Value |
| --- | --- |
| Net PnL | **+$20.86** |
| Trades | 4 |
| Max drawdown | 2.47% |
| Net PnL at 2× fees | +$19.23 |
| Determinism | two executions reproduce byte-for-byte |

Dev gate: net PnL > 0 ✓, ≥ 1 own trade ✓, max drawdown ≤ 25% ✓.

## Files

- `main.ts` — the bot (Node 22, erasable-syntax TypeScript).
- `vendor/makefun-bars.ts` — the kit's SDK shim, copied byte-for-byte.
