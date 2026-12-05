# Strategy

The score is final BTC × (1 − worst drawdown), so this bot treats
drawdown protection as the first job and upside capture as the
second. It holds BTC by default and only takes alt exposure when
the whole alt complex is trending up against BTC.

## Signal

An equal-weight geometric index of ETH, SOL and RAY quoted in BTC
(each asset's close normalized by its first close, averaged in log
space). The trend signal is the index's log return over the last
24 steps (6 hours).

- **Risk on** when the signal exceeds +1%: alts are beating BTC
  with enough strength to clear the 0.3% fee and still matter.
- **Risk off** when the signal fades below +0.7%: the bot exits to
  BTC while the trend is still nominally positive, because the
  drawdown term punishes riding a fading trend down far more than
  the last slice of upside is worth.
- After an exit, a 16-step (4-hour) cooldown prevents immediate
  re-entry into the same fading move.

## Position

While risk-on, the bot holds the single strongest asset by 32-step
(8-hour) momentum, sized by signal strength: 30% of holdings at
the entry threshold, scaling up to 85% as the 6-hour index return
strengthens past roughly +2.4%. It does not rotate between assets
mid-trend and does not add on weakness; a handful of trades over
the 72-hour window keeps fees near 1% of equity or less, against
the house momentum baseline's fee bleed of over 20%.

## Accounting

Orders are percent-of-holdings, so the engine does the exact
integer accounting. The bot keeps approximate float books (BTC
balance, quantities, pending orders filled at each asset's next
open) purely to estimate weights for sizing. Decisions are
deterministic: same candles in, same decisions out.
