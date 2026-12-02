# India Options Desk

A no-dependency, browser-based paper planner for Indian index options and futures.

## Run

Open `index.html` in a modern browser. Enter current quotes and the currently listed lot size yourself.

## Included

- NIFTY 50, BANKNIFTY, and SENSEX selectors
- Long call/put price estimate using Black–Scholes
- Index futures long/short risk and stop-level arithmetic
- Risk-budget sizing inputs and price/expiry scenarios
- A paper journal stored locally in the browser

## Limitations

This is not a live-data service, trained prediction model, trade signal, or broker order-entry system. It does not tell you which trade to take. Options use manually entered values and a simplified pricing formula; futures stop calculations do not cap losses. Fees, taxes, bid/ask spread, and slippage are not modeled. Intraday trading uses currently listed contracts; it does not imply a daily expiry. Nothing here guarantees accuracy or profit or constitutes investment advice.
