# John Doe

Named after the first four characters of Bitcoin's genesis address, `1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa`.

Etch real Runes on Bitcoin. The etching is signed by a one-time key made in the browser, so the wallet that pays for it is never written on the rune.

## How an etching works

1. **Commit.** The browser makes a one-time key and a taproot address whose hidden script contains the rune's name. You pay that address once.
2. **Wait.** The protocol requires the commit to be six blocks deep.
3. **Reveal.** The one-time key spends the commit. The spend shows the script, which proves the name was committed to in advance, and carries the runestone that creates the rune.

Nothing is custodial. For etching, the server holds no keys and builds no transactions. It serves the site and relays public chain data (height, fees, an address's coins, broadcast).

## Layout

- `src/rune/name.ts` — rune names, spacers, the name-unlock schedule, the commitment bytes
- `src/rune/runestone.ts` — the runestone encoder
- `src/rune/etch.ts` — commit address and reveal transaction
- `src/pages` — the site
- `server/index.js` — static files and the chain relay
- `test/etch.test.ts` — see below
- `shared/seal.js`, `src/seal`, `server/seal.js` — sealed conversations (next section)

## Sealed conversations

A two-person encrypted chat at `/sealed` with a mark on Bitcoin at each end.

- **Open.** The opener gets a one-use invite link. The part after the `#` holds their public keys and a secret that never reaches the server. The joiner proves they held the link, so the server cannot swap in its own key.
- **Talk.** Each message is encrypted in the browser (AES-256-GCM, one key per direction, padded to 256-byte steps), signed by its sender's one-time key, and linked into a hash chain. The server relays ciphertext and refuses anything unsigned, repeated or out of order. Each browser re-checks everything the server sends back.
- **Seal.** Either person signs the final chain head and message count. The other countersigns. Nothing can be added after that.
- **Prove.** The transcript file holds everything needed to check the conversation without John Doe. `/sealed/verify` runs those checks in the browser and compares the file's claims with the chain.

Two commitments go on-chain: `open` (a hash of the session id) and `close` (session id, final head, message count). A commitment rides inside a runestone under odd tag 19013. The protocol ignores unknown odd tags, so the runestone stays valid and can mint or burn in the same transaction.

- **Batched (default).** The server folds every waiting commitment into a Merkle root and writes one transaction. Each conversation keeps its own proof path.
- **Own pair (optional).** The browser builds an opening transaction that mints one unit of the seal rune into its second output, and a closing transaction that spends exactly that output with nowhere for the unit to go, so it is burned. The payer funds a one-time address; its key is derived from the conversation's seed.

### Setting it up

| Variable | What it does |
| --- | --- |
| `SEAL_NET` | `mainnet` (default) or `signet` |
| `SEAL_RUNE` | Id of the seal rune as `block:tx`. Etch it here with a premine of 0, mint open, amount 1 and a large cap. Without it, own-pair seals still work but mint nothing |
| `SEAL_RUNE_NAME` | Its name, for display |
| `SEAL_ANCHOR_KEY` | 64 hex characters. The batch wallet's key. Fund its address (shown at `/api/seal/config`) with a few thousand sats. Without it, seals are recorded and wait |
| `SEAL_ANCHOR_MINUTES` | Time between batches. Default 360 |
| `SEAL_MAX_FEERATE` | Batches wait while fees are above this, in sat/vB. Default 25 |
| `SEAL_KEEP_DAYS` | Days the server keeps ciphertext after sealing. Default 30 |

Conversations are stored in Postgres when `DATABASE_URL` is set and in `data/seal.json` otherwise. On a host with no persistent disk, the file is lost on every deploy.

### Tests

`npm test` also runs `test/seal.test.ts`: the encryption, signatures, chain and Merkle proofs, and every marker transaction through the same reference checker as the etchings (valid spend, real runestone, the expected mint or pointer). `npm run test:e2e` starts the real server against a stand-in for mempool.space (`test/fakepool.mjs`) and runs two people through a whole conversation.

## Tests

`npm test` builds reveals and hands each one to a checker (`tools/runecheck`, build it with `cargo build --release`) written against the reference `ordinals` crate and Bitcoin's consensus library (`bitcoinconsensus`). Every reveal must be a valid taproot spend, decode as a runestone and not a cenotaph, and contain the name's commitment. The name-unlock schedule is compared with the reference at several heights. Set `RUNECHECK` to the checker binary's path.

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
- Sealed conversations: the marker transactions pass Bitcoin's consensus library and decode as runestones in the reference crate, but none has been broadcast on a real network yet. That the mint lands in output 1 and the close burns it follows from the reference indexer's rules and has not been observed on-chain.
- Sealed conversations are signed, so they are not deniable, and there is one key per conversation, so no forward secrecy. The server sees who talked to whom by IP, when, and roughly how much.
- A stuck batch transaction blocks the next one until it confirms. There is no fee bumping yet.
- The server now holds one key, if you set it: the batch wallet. It only ever holds what the operator sends it.
