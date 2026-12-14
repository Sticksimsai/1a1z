# John Doe

Named after the first four characters of Bitcoin's genesis address, `1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa`.

Etch real Runes on Bitcoin. The etching is signed by a one-time key made in the browser, so the wallet that pays for it is never written on the rune.

## How an etching works

1. **Commit.** The browser makes a one-time key and a taproot address whose hidden script contains the rune's name. You pay that address once.
2. **Wait.** The protocol requires the commit to be six blocks deep.
3. **Reveal.** The one-time key spends the commit. The spend shows the script, which proves the name was committed to in advance, and carries the runestone that creates the rune.

Nothing is custodial. The server holds no keys and builds no transactions. It serves the site and relays public chain data (height, fees, an address's coins, broadcast).

## Layout

- `src/rune/name.ts` — rune names, spacers, the name-unlock schedule, the commitment bytes
- `src/rune/runestone.ts` — the runestone encoder
- `src/rune/etch.ts` — commit address and reveal transaction
- `src/pages` — the site
- `server/index.js` — static files and the chain relay
- `test/etch.test.ts` — see below

## Tests

`npm test` builds reveals and hands each one to a checker written against the reference `ordinals` crate and Bitcoin's consensus library (`bitcoinconsensus`). Every reveal must be a valid taproot spend, decode as a runestone and not a cenotaph, and contain the name's commitment. The name-unlock schedule is compared with the reference at several heights. Set `RUNECHECK` to the checker binary's path.

## Run

```
npm install
npm run build
npm start
```

## Honest limits

- Not a mixer and not anonymous. Paying the commit from your own wallet links that wallet to the payment.
- The one-time key lives in the browser until the reveal. Lose it and the commit is stuck. The site makes you download a backup first.
- Mainnet etching has not been run end to end yet. Use Signet first.
