# BTC Ledger: Trade 14 Assets, Keep the Most BTC

[![make.fun bounty](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/kongkong070/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/kongkong070/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A paper-trading bot for the make.fun BTC Ledger bounty. It starts
with 1 BTC and trades ETH, SOL and RAY against BTC on 15-minute
candles over 72 hours, scored on final BTC × (1 − worst drawdown).

The bot sits in BTC unless an equal-weight alt index (ETH/SOL/RAY
vs BTC) has risen more than 1% over 6 hours; then it holds the
strongest asset by 8-hour momentum, sized 30–85% by signal
strength, and exits back to BTC when the trend fades below +0.7%.
See [STRATEGY.md](STRATEGY.md) for the full reasoning.

Entrypoint: `main.ts` (Node 22+, no dependencies). It reads one
JSON candle line per asset per step on stdin and answers each with
one JSON decision line.
