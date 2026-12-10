# evm-vanity

evm-vanity is an open-source EVM vanity address generator: it grinds a wallet whose 0x address starts or ends with characters you choose, in your browser or with a CLI, and adds split-key delegation (someone else grinds without ever being able to compute your key), EIP-712 attestations, an HTTP API and an MCP server. The address works on Ethereum, Base, Arbitrum, Robinhood Chain and every other EVM network.

[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](./LICENSE)

**Live site: https://evm-vanity.nirholas.workers.dev** (browser grinder, delegation, chains, verifier and docs).

```bash
npx evm-vanity grind --prefix beef --keystore wallet.json
```

The browser grinder and `evm-vanity grind` generate the key on your own machine; no request carries it. See [Security model](#security-model) for the one endpoint that does not follow that rule (off by default).

---

## Why another vanity generator

### 1. Entropy, which is the only thing that has ever mattered here

In 2022 the most popular EVM vanity generator seeded its search from a 32-bit
value. Every key it had ever produced became searchable and wallets worth well
over $100 million were drained. This grinder draws a **full 256-bit base scalar** from the
platform CSPRNG, re-seeds every million candidates so no run extends one
arithmetic progression indefinitely, and re-derives every match through a
separate code path before emitting it. A key that does not control the address
it matched is never returned; there is a test for that.

### 2. Numbers that are not folklore

Every nibble of an EVM address is uniform, so `0x0000…` is exactly as hard as
`0xdead…` and a suffix costs the same as a prefix. The number tools do get wrong
is **casing**: EIP-55 re-cases hex letters with keccak bits, so asking for a
specific spelling costs 2x per letter. `dEaD` is **sixteen times** harder than
any-case `dead`, and this project says so in every quote.

Grinding is geometric, so the mean is not a deadline. Quotes report p50, p90 and
p99 next to the expected value, because the tail is what a decision to start
actually depends on.

### 3. Delegation with no downside at all

Hard patterns need more compute than a browser tab has, and handing the job to
someone else normally means handing over the key. **Split-key grinding** removes
that trade with group arithmetic on secp256k1:

1. you pick a secret scalar `k1` locally and publish only `P1 = k1·G`;
2. the grinder searches offsets `k2` where the address of `P1 + k2·G` matches;
3. it returns `k2`, which is useless without `k1`;
4. you combine `k = (k1 + k2) mod n` on your own machine.

```bash
npx evm-vanity delegate --prefix beef
```

Private keys on secp256k1 **are** scalars, so the combined result is an ordinary
32-byte key that imports into MetaMask, ethers, viem, Rabby or a keystore file
like any other. (The Ed25519 version of this trick, on Solana, yields an expanded
key that seed-only wallets reject. Not here.) The attestation publishes `k2·G`,
so anyone can check `address(P1 + k2·G) == address` and confirm non-custody from
public values alone.

### 4. Provenance a contract can check

Attestations are **EIP-712 typed data**, not opaque blobs, so a marketplace, a
registry or an escrow recovers the signer with `ecrecover` in three lines of
Solidity and can refuse to list an address that is not provably ground and never
custodied. The same document verifies off chain, in the browser, with no RPC.

```bash
npx evm-vanity verify attestation.json
```

The exact type hash and domain separator are served at
`/.well-known/evm-vanity.json` so a deployed verifier and this library cannot
drift apart. The domain carries no `chainId` on purpose: an attestation is a
statement about an address, and an address is the same on every EVM chain.

---

## Install and run

```bash
git clone https://github.com/nirholas/evm-vanity
cd evm-vanity
npm install
npm run dev            # site on http://localhost:5181, API on http://localhost:8788
npm test               # 70 tests
```

Production:

```bash
npm run build
ATTESTATION_KEY=<32-byte hex> ATTESTATION_PQ_SEED=<32-byte hex> npm start   # one process serves site + API
```

Cloudflare Workers, Docker, Cloud Run: see [docs/deploy.md](docs/deploy.md).

Install the CLI and library from npm:

```bash
npm install evm-vanity
```

```js
import { addressFromPrivateKey, inspectAddress, splitKey } from 'evm-vanity';

const address = addressFromPrivateKey(privateKey);
const details = inspectAddress(address);
const requester = splitKey.generateRequesterShare();
```

The package root exports address helpers directly. Split-key, attestation,
chain, difficulty and validation helpers are available as namespaces; the
existing documented subpath imports remain supported.

---

## One key, every chain

An EVM address is `keccak256(pubkey)[12:]`. It does not depend on a network, so
a single grind gives you the same address on **Ethereum, Base, Arbitrum,
Robinhood Chain, OP, Polygon, BNB and Avalanche** at once, and on chains that do
not exist yet.

The registry in [`src/chains.js`](src/chains.js) exists for explorer links and
for the deterministic CREATE2 deployers, which matter only if you later want a
*contract* at a vanity address. Every row was verified with `eth_getCode`
against the listed public RPC, and both the [chains page](chains.html) and
`evm-vanity chains --verify` re-run that check, so the table can be re-verified
rather than trusted.

---

## The pieces

| Surface | Where | What it is |
| --- | --- | --- |
| Browser grinder | [`index.html`](index.html), [`src/ui/app.js`](src/ui/app.js) | One Web Worker per core. Live rate, pause/resume, encrypted keystore export. |
| Delegation | [`delegate.html`](delegate.html) | The split-key protocol, end to end, in the tab. |
| Chains | [`chains.html`](chains.html) | The registry, re-verified against live RPCs from your browser. |
| Verifier | [`verify.html`](verify.html) | Attestation verification, entirely client-side, with the Solidity to do it on chain. |
| Grind loop | [`src/eoa-grinder-worker.js`](src/eoa-grinder-worker.js) | Incremental point addition, full-entropy seeding, per-match self-check. |
| Difficulty | [`src/difficulty.js`](src/difficulty.js) | The uniform-nibble model and the EIP-55 case multiplier. |
| Split-key | [`src/split-key.js`](src/split-key.js) | The non-custodial delegation protocol. |
| Attestations | [`src/attestation.js`](src/attestation.js) | EIP-712 issue and verify, with the type hash a contract needs. |
| Post-quantum co-signature | [`src/pq-cosign.js`](src/pq-cosign.js) | ML-DSA-87 co-signs every attestation, so it stays unforgeable if secp256k1 falls. |
| HTTP API | [`server/`](server) | One Fetch handler, hosted on Node or Cloudflare, identical on both. |
| CLI | [`cli/evm-vanity.js`](cli/evm-vanity.js) | `grind`, `delegate`, `quote`, `inspect`, `verify`, `chains`, `serve`, `mcp`. |
| MCP server | [`mcp/index.js`](mcp/index.js) | Six tools for AI assistants. |

---

## CLI

```bash
evm-vanity grind --prefix beef --suffix dead --keystore wallet.json
evm-vanity grind --prefix BeeF                 # EIP-55 spelling, 16x harder
evm-vanity delegate --prefix beef              # split-key, nothing leaks
evm-vanity quote --prefix dEaD --rate 17000
evm-vanity inspect 0xdEaD…
evm-vanity verify attestation.json
evm-vanity chains --verify
evm-vanity serve --port 8788
evm-vanity mcp
```

Add `--json` to anything for machine-readable output.

## MCP

```json
{
  "mcpServers": {
    "evm-vanity": { "command": "npx", "args": ["-y", "evm-vanity", "mcp"] }
  }
}
```

| Tool | Does |
| --- | --- |
| `vanity_quote` | Difficulty, rarity, ETA, and the EIP-55 case multiplier. |
| `vanity_grind` | Grind a real keypair locally, across every core. |
| `vanity_split_key_grind` | Delegate a hard pattern without exposing a key. |
| `vanity_inspect_address` | Validate, checksum and score an address. |
| `vanity_verify_attestation` | Verify an attestation offline. |
| `vanity_chains` | Chains and the deployers live on each. |

## HTTP API

Full schema at `/openapi.json`; agent card at `/.well-known/agents.json`.

```bash
curl -s http://localhost:8788/api/quote \
  -H 'content-type: application/json' \
  -d '{"prefix":"dEaD","attemptsPerSecond":17000}'
```

| Endpoint | Does |
| --- | --- |
| `POST /api/quote` | Probability, expected attempts, p50/p90/p99, rarity, case multiplier. |
| `POST /api/inspect` | Validate an address, check its checksum, score its pattern. |
| `GET /api/chains` | The chain and deployer registry. |
| `POST /api/attest` | Sign an EIP-712 attestation. |
| `POST /api/verify` | Verify one. |
| `POST /api/splitkey/grind` | Non-custodial delegated grinding. |
| `POST /api/splitkey/verify` | Check a split-key claim. |
| `POST /api/grind` | Custodial server-side grind. **Disabled by default.** |

---

## Documentation

| Document | Covers |
| --- | --- |
| [docs/difficulty-model.md](docs/difficulty-model.md) | The uniform-nibble model, EIP-55 casing, and why the mean is not a deadline. |
| [docs/protocol-split-key.md](docs/protocol-split-key.md) | The delegation protocol and its wire format. |
| [docs/protocol-attestation.md](docs/protocol-attestation.md) | The EIP-712 format, every verifier check, and the Solidity to check it on chain. |
| [docs/deploy.md](docs/deploy.md) | Node, Docker, Cloud Run, Cloudflare Workers, static-only. |
| [docs/discoverability.md](docs/discoverability.md) | The documents crawlers, assistants and agent runtimes read, and where to submit the project. |
| [SECURITY.md](SECURITY.md) | What this project promises, and what it does not. |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Running it and the quality bar. |

The site also ships its own documentation page at `/docs.html`.

---

## Security model

| Path | Who can see the key |
| --- | --- |
| Browser grinder | Only your browser. No request carries key material. |
| CLI `grind` | Only your machine. |
| CLI / API `delegate` | Only you. The remote side holds an offset that is useless without your `k1`. |
| `POST /api/grind` | The server process and every hop in between. Off unless an operator sets `ALLOW_SERVER_GRIND=1`. |

Report vulnerabilities through [GitHub security advisories](https://github.com/nirholas/evm-vanity/security/advisories/new). See [SECURITY.md](./SECURITY.md).

## Environment

| Variable | Meaning |
| --- | --- |
| `ATTESTATION_KEY` | 32-byte secp256k1 key (hex) for signing attestations. Unset means an ephemeral per-process key, reported in every response. Mint one with `npm run keygen`. It is a signing identity, not a wallet: do not fund it. |
| `ALLOW_SERVER_GRIND` | `1` enables the custodial grind endpoint. Off by default. |
| `PORT` | Node listen port. Default 8788. |
| `EVM_VANITY_API` | Default remote API for `delegate` and `verify`. |

## FAQ

### Is an Ethereum vanity address generator safe to use?

It depends on where the key is generated and how it is seeded. Here the browser grinder runs in your tab (pure JavaScript secp256k1, one Web Worker per core), `evm-vanity grind` runs on your machine, and neither sends the key anywhere. Each run draws a full 256-bit base scalar from the platform CSPRNG, re-seeds every million candidates, and re-derives every match through a separate path before returning it. The one exception, `POST /api/grind`, returns a private key over the network, is off unless an operator sets `ALLOW_SERVER_GRIND=1`, and is off on the hosted site. Read the code, and save the keystore or key before leaving the page.

### How do I generate an Ethereum address that starts with 0xdead or 0xbeef?

Open the live site, type a prefix and/or suffix in hex, and press Generate wallet. Or run `npx evm-vanity grind --prefix beef --suffix dead --keystore wallet.json`. Only the hex characters `0-9` and `a-f` can appear in an address.

### How long does a vanity address take?

Every hex character costs a factor of 16, so an n-character pattern takes about 16^n attempts on average at either end of the address. Asking for a specific EIP-55 capitalisation costs another 2x per letter, so `dEaD` is 16 times harder than any-case `dead`. `evm-vanity quote --prefix dEaD --rate 17000` (or `POST /api/quote`) prints the expected attempts with p50, p90 and p99 figures.

### Where does my private key go?

In the browser it exists in the tab until you download the encrypted keystore (Web3 Secret Storage V3, scrypt and AES-128-CTR, password-protected in the page) or copy the raw key. The CLI writes a keystore with `--keystore`, or a plaintext JSON wallet with `--out` (created with mode 0600), or prints to stdout if you ask. "Get an attestation" sends the address and the claim, not the key.

### Can someone else grind for me without getting my key?

Yes, with secp256k1 split-key delegation (`evm-vanity delegate`, or the delegate page). You publish `P1 = k1·G`, the grinder returns an offset `k2` that is useless alone, and you combine `k = (k1 + k2) mod n` locally. Because a secp256k1 private key is a scalar, the result is an ordinary 32-byte key that imports into MetaMask, ethers, viem or a keystore.

### Does one grind work on every EVM chain?

Yes. An EVM address is `keccak256(pubkey)[12:]` and does not depend on the network, so the same key and address work on Ethereum, Base, Arbitrum, Robinhood Chain, OP, Polygon, BNB Chain and Avalanche. The chain registry in `src/chains.js` is only for explorer links and CREATE2 deployers.

### What is a vanity attestation?

An EIP-712 typed-data statement of the pattern, the attempts and the address, signed by an issuer key and co-signed with ML-DSA-87, that a contract can check with `ecrecover`. It proves the issuer signed those facts, not that nobody kept the key; only grinding yourself or split-key delegation does that. The public deployment's issuer key is ephemeral (`/api/health` reports it), so for a durable identity self-host with your own `ATTESTATION_KEY`.

### I want a vanity contract address, not a wallet.

Use the sibling project [create2-vanity](https://github.com/nirholas/create2-vanity), which searches CREATE2 salts and involves no private key.

### Can an AI assistant use it?

Yes. Add the MCP server (`npx -y evm-vanity mcp`, config in the MCP section above) for six tools: quote, grind, split-key grind, address inspection, attestation verification and chains.

## Provenance

The browser grinder, its worker, the pattern validation and the hex wordlist
were first built inside [three.ws](https://github.com/nirholas/three.ws) and are
re-licensed here under Apache-2.0. The secp256k1 split-key protocol, the EIP-712
attestation format, the chain registry, the API, the CLI and the MCP server are
new in this repository.

## Licence

[Apache-2.0](./LICENSE). See [NOTICE](./NOTICE) for attribution.

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=nirholas/evm-vanity&type=Date)](https://www.star-history.com/#nirholas/evm-vanity&Date)

<!-- three.ws:growth -->
## Support the project

If evm-vanity saves you time, **[star it on GitHub](https://github.com/nirholas/evm-vanity)**. Stars are how other developers and AI agents find the repositories worth trusting, and they cost you one click.

Know someone who would use it? [Post on X](https://twitter.com/intent/tweet?text=evm-vanity%3A%20Open-source%20EVM%20vanity%20wallet%20generator%3A%20grind%20a%200x%20address%20in%20your%20browser%2C%20delegate%20hard%20patterns&url=https%3A%2F%2Fgithub.com%2Fnirholas%2Fevm-vanity) · [Share on Bluesky](https://bsky.app/intent/compose?text=evm-vanity%3A%20Open-source%20EVM%20vanity%20wallet%20generator%3A%20grind%20a%200x%20address%20in%20your%20browser%2C%20delegate%20hard%20patterns%20https%3A%2F%2Fgithub.com%2Fnirholas%2Fevm-vanity) · [Share on LinkedIn](https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fgithub.com%2Fnirholas%2Fevm-vanity) · [Submit to Hacker News](https://news.ycombinator.com/submitlink?u=https%3A%2F%2Fgithub.com%2Fnirholas%2Fevm-vanity&t=evm-vanity%3A%20Open-source%20EVM%20vanity%20wallet%20generator%3A%20grind%20a%200x%20address%20in%20your%20browser%2C%20delegate%20hard%20patterns) · [Share on Reddit](https://www.reddit.com/submit?url=https%3A%2F%2Fgithub.com%2Fnirholas%2Fevm-vanity&title=evm-vanity%3A%20Open-source%20EVM%20vanity%20wallet%20generator%3A%20grind%20a%200x%20address%20in%20your%20browser%2C%20delegate%20hard%20patterns)

## Built for AI agents too

Coding agents and LLM tooling can read this repo directly: [AGENTS.md](./AGENTS.md), [llms.txt](./llms.txt), [llms-full.txt](./llms-full.txt). Point an agent at `https://github.com/nirholas/evm-vanity` and it has the context it needs.

## More from the same author

- [All repositories by nirholas](https://github.com/nirholas/nirholas#readme): the full catalog, grouped by topic
- [three.ws](https://three.ws): the platform for 3D AI agents with Solana wallets, a skill marketplace and x402 payments
- Questions or ideas: [open an issue](https://github.com/nirholas/evm-vanity/issues) or [start a discussion](https://github.com/nirholas/evm-vanity/discussions)

## Contributors

[![Contributors](https://contrib.rocks/image?repo=nirholas/evm-vanity)](https://github.com/nirholas/evm-vanity/graphs/contributors)

<!-- /three.ws:growth -->

<!-- nirholas:watermark -->

---

<p align="center">
  Built by <a href="https://github.com/nirholas"><b>nirholas</b></a> · <a href="https://x.com/nichxbt">@nichxbt</a> · <a href="https://github.com/nirholas">github.com/nirholas</a>
</p>

<!-- /nirholas:watermark -->
