# Indexstr

<p align="center">
  <img src="public/brand/logo.png" alt="Indexstr — a spider sitting in its web" width="192" height="192">
</p>

**Indexstr — the decentralized web indexing network.** Turn spare browser, mobile and desktop capacity into a censorship-resistant, Nostr-powered web index. A fork/evolution of [Crawlstr](https://github.com/NostrDanish/Crwalstr) that lets anyone **import URL datasets, organize them with shared topic tags, and contribute indexed observations** while coordinating crawl work across nodes **without any central server**. No backend. No tracking. No accounts required.

Drop a link manifest, choose topics, press **Index now** and **Start Crawling**, and every fetched page becomes a **kind 39697 web index observation** on the shared [SIP-01](https://github.com/NostrDanish/SIP-01) index — instantly searchable by [0xSearchstr](https://0xsearchstr.shakespeare.wtf), [0xPresearchstr](https://presearchstr.shakespeare.wtf), [UNCAGED](https://uncaged.shakespeare.wtf), and any future SIP-01 compatible client. The original curated SQLite collections remain available under **Built-in Packs**.

## A Network, Not Just a Crawler

Crawlstr = *"let your browser crawl the web."*
Indexstr = *"turn the community into a distributed indexing network."*

```
                INDEXSTR NETWORK
                      │
        ┌─────────────┼─────────────┐
        │                           │
   Seed sources               Nostr index
   (modular providers)        (SIP-01 observations)
        │                           │
        ▼                           ▼
  ┌───────────┐              ┌─────────────┐
  │ Sharded   │              │  Search     │
  │ work queue│              │  engines    │
  └─────┬─────┘              └─────────────┘
        │
   ┌────┴─────┬──────────┐
   ▼          ▼          ▼
 Browser   Mobile     Desktop
 node A    node B     node C
 (shard C4)(shard 19)(shard A7)
```

- **Deterministic sharding** — every URL belongs to one of 256 shards; every node has a home shard derived from its indexer pubkey. Nodes prefer their own shard, so the community splits the crawl space instead of duplicating it. No coordinator, no registration — same seeds in, same assignment out.
- **Node heartbeats (kind 16919)** — running nodes publish a small signed, privacy-minimal heartbeat (shard, coarse platform/network, counters). Querying recent heartbeats gives a local estimate of active indexers and shard coverage.
- **Offline-first** — observations that can't reach any relay wait in a persistent outbox and flush on reconnect. Going offline loses nothing.
- **Modular discovery** — seed sources implement a small `SeedProvider` interface (`src/crawler/providers.ts`). User-imported URL datasets and the bundled collections both feed the same crawl queue; RSS watchers and community seed lists can join without touching the crawler.
- **Enrichment layer** — every crawled page is classified deterministically: topics (controlled vocabulary, evidence-weighted, ≤8 per page) ride SIP-01 `t` tags, document type rides the `type` extension. No AI required; any node replaying the algorithm reproduces the tags, so classification agreement is verifiable.
- **Network discovery intake** — while running, a node reads *other* indexers' kind 39697 observations and queues URLs it has never seen. Every crawler on the network becomes every other node's discovery sensor.
- **Freshness scheduling** — crawled URLs recrawl on adaptive intervals (24h → doubling → 30d cap; change resets). Unchanged recrawls republish the same `d`/`x` with fresh `created_at`: the network's "still alive" signal.
- **Abuse guards** — crawl-trap heuristics, per-domain discovery caps, per-indexer intake caps (Sybil guard), 150k queue ceiling, per-domain rate limits, robots.txt.
- **SSRF guard** — private/loopback/link-local/CGNAT/mapped-IPv6 targets are refused before any request, direct *or* proxied; redirect targets re-checked. The proxy is never asked to reach inward.
- **Hard resource limits** — session bandwidth cap and a global pages/hour sliding window are actually enforced in the crawl loop (not just settings-page decoration), plus per-domain delays and a serial-by-design crawl loop.

Full protocol details: [NIP.md](NIP.md).

---

## Import & Index

The default dashboard tab is **Import & Index**. Drag and drop or choose a text-based URL manifest (`.txt`, `.csv`, `.json`, `.md`, `.tsv`), or paste links directly. The importer previews normalized unique URLs, duplicates, malformed candidates and a sample before saving anything.

- **Local-first imports** — URL lists and tags are stored in this browser's IndexedDB. The original file bytes are read locally and are not uploaded or published.
- **Shared topic taxonomy** — choose canonical suggestions or add custom lowercase/hyphenated IDs. Each dataset can contribute up to eight manual topic tags per observation; deterministic page classification fills remaining slots.
- **Library management** — filter saved datasets by topic and sort by newest, largest or name. Remove a saved list without deleting observations already published to SIP-01.
- **Explicit indexing** — `Save dataset locally` does not queue or publish anything. Press `Index now` for a selected dataset, then start the crawler. The regular robots.txt, rate, queue and public-address safety gates still apply.
- **Protocol compatibility** — topics use the existing SIP-01 v1.3 `t` tags on kind 39697. No custom event kind or protocol fork is introduced.

## Built-in Packs

Eight curated link packs ship inside the app as SQLite databases, parsed locally in your browser (see `src/crawler/sqlite.ts` — a tiny read-only SQLite reader written for this purpose):

| Collection | Contents | Size |
|------------|----------|------|
| **Top Sites** | High-traffic websites, news aggregators, community threads | ~26 MB |
| **Awesome Lists** | Curated awesome-* lists — the best tools and resources per topic | ~20 MB |
| **RSS Feeds** | RSS and Atom feeds across tech, science, news and culture | ~19 MB |
| **Music** | Artists, labels, streaming pages, music communities | ~10 MB |
| **Books** | Digital libraries, book search engines, reading platforms | ~1.3 MB |
| **Movies** | Film databases, streaming indexes, cinema resources | ~1.2 MB |
| **Memes** | Meme archives, humor sites, internet culture | ~1 MB |
| **Video Games** | Game databases, stores, mods, gaming communities | ~0.9 MB |

Databases download on demand (only the collection you load), parse in a couple of seconds, and the extracted URL list is cached in IndexedDB — reloading a collection later is instant. Collection URLs are indexed **exactly as listed** (`followLinks: false`): the collection IS the crawl plan.

The databases ship in `public/collections/` **and** are mirrored as content-addressed [Blossom](https://github.com/hzrd149/blossom) blobs (`blossom.primal.net/<sha256>`). The loader tries the local file first, then Blossom, then Blossom via CORS proxy — downloaded bytes are always verified against their SHA-256 (the Blossom blob id), so any transport is safe. Hosts that can't serve large static binaries (some dev sandboxes) transparently fall back to Blossom.

---

## How It Works

```
You import a URL dataset (or load a built-in collection / seed URLs manually)
       │
       ▼
┌─────────────┐
│   Crawler   │  IndexedDB queue, persistent across sessions
│   Engine    │  Battery/WiFi/bandwidth aware
└──────┬──────┘
       │
       ▼
   Fetch page (respects robots.txt, rate-limited per domain)
       │
       ▼
   Parse HTML (title, description, text, links, language)
       │
       ▼
   SHA-256 content hash (dedup across the network)
       │
       ▼
   Sign kind 39697 event with per-device indexer key
       │
       ▼
   Publish to Nostr relays (SIP-01)
       │
       ▼
┌──────────────────────────────────────┐
│        Shared SIP-01 Index           │
│                                      │
│  0xSearchstr reads it                │
│  0xPresearchstr reads it             │
│  UNCAGED reads it                    │
│  Your fork reads it                  │
│  Any SIP-01 client reads it          │
└──────────────────────────────────────┘
```

---

## What Makes This Different

Crawlstr made every browser a potential crawler. Indexstr answers the next question: *"crawl what, exactly?"* — with thousands of curated URLs loaded and ready.

| Feature | Description |
|---------|-------------|
| **Import & Index** | Drag-and-drop or paste URL manifests, preview and deduplicate, then queue on demand |
| **Topic taxonomy** | Shared canonical topic IDs, custom tags, filtering and deterministic enrichment |
| **Bundled collections** | 8 curated URL packs, from top sites to memes (kept under Built-in Packs) |
| **In-browser SQLite** | Collection databases parsed client-side by a purpose-built reader |
| **Opt-in only** | Nothing runs without explicitly pressing "Start Crawling" |
| **SIP-01 native** | Same protocol as 0xSearchstr, 0xPresearchstr, UNCAGED — one shared index |
| **Per-device identity** | Anonymous indexer keypair, separate from your Nostr identity |
| **No query leakage** | Events contain page metadata only — never what anyone searched for |
| **Resource aware** | Battery, WiFi, bandwidth limits. Eco mode. Charging-only mode. |
| **robots.txt** | Respected by default (configurable) |
| **Rate limited** | Seconds between requests per domain — slow, respectful, unstoppable |
| **Persistent queue** | IndexedDB-backed, survives browser restarts |
| **PWA** | Installable, works on mobile and desktop |

---

## Quick Start

```bash
git clone <this-repo>
cd indexstr
npm install
npm run dev
```

Open the printed URL, drop a URL manifest in **Import & Index** (or choose **Built-in Packs**), save it, press **Index now**, then **Start Crawling**.

---

## Usage

### Built-in Packs

The **Built-in Packs** tab shows the eight bundled packs with URL counts and samples. **Load into queue** downloads the database, extracts every URL (normalized per SIP-01 §7, deduped, already-crawled pages skipped), and enqueues them at depth 0 — each URL is indexed as-is, no link following.

Large collections take days to work through at a respectful per-domain pace. That is by design: the queue persists across restarts and churns steadily whenever the crawler is on.

### Seed a URL manually

The **Seed URLs** tab still works exactly like Crawlstr: enter any URL and the crawler follows links up to depth 3.

```
https://bitcoin.org
```

### Crawler Settings

| Setting | Default | Description |
|---------|---------|-------------|
| **WiFi Only** | Off | Only crawl on WiFi networks |
| **Charging Only** | Off | Only crawl while device is charging |
| **Respect robots.txt** | On | Follow website crawling policies |
| **Eco Mode** | On | Slower crawling, less resource usage |

### Indexer Identity

Each browser gets its own anonymous indexer keypair (visible in the dashboard). This key signs all kind 39697 observations. It is:

- **Pseudonymous** — not linked to your personal Nostr identity
- **Replaceable** — regenerating creates a new indexer
- **Local** — the secret key never leaves your browser
- **Exportable** — for backup or migration

---

## Protocol

Indexstr publishes **SIP-01 (Search Index Protocol)** events — the same protocol used by the entire Searchstr ecosystem.

### Kind 39697 — Web Index Observation

```json
{
  "kind": 39697,
  "pubkey": "<device indexer pubkey>",
  "created_at": 1786250000,
  "content": "{\"title\":\"Example Page\",\"description\":\"A page about...\"}",
  "tags": [
    ["d", "widx:3641c5f2274c5471278ab5bf1df6d185"],
    ["u", "https://example.com/page"],
    ["l", "en"],
    ["x", "13c3940b2829e9397d43d54f0145c6b3f792ebbe13674ac6e5de1b354a1b3e7a"],
    ["v", "1"],
    ["source", "indexstr/1"],
    ["network", "clearnet"],
    ["type", "page"],
    ["t", "bitcoin"],
    ["t", "opensource"],
    ["alt", "Web index observation: Example Page"]
  ]
}
```

| Tag | Meaning |
|-----|---------|
| `d` | `"widx:" + sha256(normalized_url)[0:32]` — URL identity, identical across all indexers |
| `u` | Canonical URL (normalized per SIP-01 §7) |
| `x` | Content hash: `sha256(title + "\n" + description)` |
| `v` | Schema version `"1"` |
| `l` | ISO 639-1 language code |
| `source` | `"indexstr/1"` |
| `network` | Extension registry (§9.2) — always `clearnet` for a browser crawler |
| `type` | Extension registry — `repository` for GitHub/GitLab, else the classified document type |
| `t` | Up to eight normalized topic IDs; manual dataset tags are emitted first, deterministic page topics fill remaining slots |
| `alt` | Human-readable description (the `alt` convention, spec §12.3) |

Full schema documentation: [NIP.md](NIP.md) · Canonical spec: [SIP-01 v1.3](https://github.com/SIP-01/SIP-01/blob/main/public/spec/SIP-01.md)

### Relay Pool

Observations and heartbeats are pushed to every relay in the publish set — SIP-01 index relays first, then NIP-50 search relays, then broad-propagation relays:

- `wss://relay-na1.metanomalist.com/`
- `wss://test-sip-relay.sip-01test.workers.dev/` (SIP-01)
- `wss://sip-relay-2.sip-booster-relay.workers.dev/` (SIP-01)
- `wss://sip-relay-3.uncaged-sip.workers.dev/` (SIP-01)
- `wss://sip-relay-4.sip-relay-4.workers.dev/` (SIP-01)
- `wss://relay.nostr.band/` (NIP-50 search)
- `wss://relay.ditto.pub/` (NIP-50 search)
- `wss://relay.noswhere.com/` (NIP-50 search)
- `wss://jskitty.cat/nostr`
- `wss://relay.primal.net/`
- `wss://relay.damus.io/`
- `wss://nostr.hifish.org/`
- `ws://acuy3mjnv26tkyaaucndlxmg2ocntz4rtebhavk57vgruozm42iaznqd.onion/` (Tor only — reachable from Tor Browser; clearnet browsers auto-skip it after repeated failures)

(`wss://search.nos.today/` is read-only — "blocked: writes disabled" — so it is read from but never published to.)

**The pool is yours.** Settings → Relay pool: add custom relays (persisted on this device, applied on the next publish cycle), probe any relay's live capabilities (NIP-11: latency, NIP-50, SIP-01 `uncaged_index`), or auto-discover new ones — public NIP-66 monitor data is scanned for relays advertising NIP-50 or kind 39697, then each candidate is verified against its own NIP-11 document before being offered. Built-ins can't be removed (they keep every node functional). Per-relay health is tracked during publishing; a relay that fails 8+ times with zero successes is skipped for the rest of the session.

---

## Federation: One Index, Many Crawlers

Indexstr is **one more independent indexer** in the SIP-01 ecosystem:

```
Indexstr (browser indexer w/ importable datasets, topic taxonomy + curated packs)
    │
    ▼ kind 39697, signed by device indexer key
Nostr Relays
    │
    ├──→ 0xSearchstr (search engine) reads it
    ├──→ 0xPresearchstr (search engine) reads it
    ├──→ UNCAGED (search engine template) reads it
    └──→ Any SIP-01 client reads it
```

Multiple crawlers observing the same URL produce events with the **same `d` tag** and different pubkeys — search nodes group by `d` and count distinct authors ("7 independent indexers saw this page").

---

## Browser Limitations

Indexstr is honest about what a browser can and cannot do:

- **CORS** — A browser cannot read cross-origin responses unless the site sends CORS headers, and most don't. Indexstr tries a direct fetch first, then falls back to a **CORS proxy** so real websites can actually be crawled. The trade-off is honest: when the proxy is used, the proxy operator sees which URL was fetched (never a search query, never a user identity). The dashboard shows the direct/proxy split per session.
- **JavaScript rendering** — Indexstr parses static HTML. Single-page apps that require JavaScript rendering won't have their full content extracted.
- **Background execution** — Mobile browsers may throttle or kill background tabs. The crawler is most effective when the tab is active.
- **Rate limits** — Per-domain rate limiting is built-in. This is respectful by design, and why bundled collections are curated rather than endless.

For unrestricted crawling, run a desktop/CLI SIP-01 crawler alongside Indexstr.

---

## Tech Stack

- **React 19** + TypeScript + Vite
- **TailwindCSS 4** + shadcn/ui
- **Nostrify** — Nostr relay pool
- **nostr-tools** — Event signing (`finalizeEvent`)
- **idb** — IndexedDB wrapper for the crawl queue + collection cache
- **Custom SQLite reader** (`src/crawler/sqlite.ts`) — parses collection databases in-browser, no WASM
- **TanStack Query** — Data fetching + caching
- **PWA** — Service worker, manifest, installable

---

## Project Structure

```
src/
├── crawler/
│   ├── engine.ts           ← Node orchestrator (crawl loop, heartbeats, outbox, intake)
│   ├── queue.ts            ← IndexedDB queue + shard index + observation outbox
│   ├── sharding.ts         ← Deterministic crawl-space sharding (FNV-1a, 256 shards)
│   ├── capabilities.ts     ← Coarse, privacy-minimal node capability profile
│   ├── heartbeat.ts        ← Kind 16919 node heartbeat (build/sign/parse)
│   ├── enrich.ts           ← Enrichment: canonical topic derivation + doc-type classification
│   ├── imports.ts          ← Local URL manifest parsing, topic tags + IndexedDB lists
│   ├── freshness.ts        ← Adaptive recrawl scheduling (change-driven intervals)
│   ├── traps.ts            ← Crawl-trap heuristics + per-domain intake guards
│   ├── providers.ts        ← SeedProvider abstraction (modular discovery sources)
│   ├── collections.ts      ← Bundled collection registry + loader/cache
│   ├── sqlite.ts           ← Minimal read-only SQLite parser (b-tree, records, overflow)
│   ├── fetcher.ts          ← HTTP fetcher (CORS, timeout, size limits)
│   ├── parser.ts           ← HTML parser (title, description, text, links, language)
│   ├── hasher.ts           ← SHA-256 content hashing for local dedup
│   ├── webIndex.ts         ← SIP-01: URL normalization, event build/parse (byte-compatible)
│   ├── indexerIdentity.ts  ← Per-device anonymous indexer keypair
│   ├── publisher.ts        ← Kind 39697 signing/publishing + relay health
│   ├── relays.ts           ← Ecosystem relay pool configuration
│   ├── robots.ts           ← robots.txt parser with caching
│   ├── limits.ts           ← Per-domain rate limiting
│   └── types.ts            ← TypeScript interfaces
├── components/
│   └── crawler/
│       ├── CrawlerDashboard.tsx   ← Node UI (toggle, shard, stats, relay health, tabs)
│       ├── ImportPanel.tsx        ← URL manifest dropzone, topic picker + local import library
│       ├── CollectionsPanel.tsx   ← Built-in SQLite packs + load/progress
│       └── IndexstrLogo.tsx       ← Brand mark
├── hooks/
│   ├── useCrawler.ts       ← React hook wiring engine to Nostr
│   └── useNetworkNodes.ts  ← Active-indexer estimate from kind 16919 heartbeats
├── pages/
│   └── Index.tsx           ← Landing page + dashboard
└── NIP.md                  ← Protocol documentation (39697 + 16919 + sharding)

public/
└── collections/            ← Bundled SQLite URL collections (loaded on demand)
```

## Roadmap

Live today: deterministic sharding, node heartbeats, offline outbox, enrichment (topics + doc types), network discovery intake, freshness scheduling, trap guards.

Next phases, in order of value:

1. **Reputation derivation** — search-side scoring from signed observations (independent count, freshness, agreement). Heartbeats stay self-reported health metadata, never a trust input.
2. **Sitemap-first discovery** — a `SeedProvider` that expands `robots.txt` → `sitemap.xml` → URL sets for cheap structured discovery.
3. **Community seed lists over Nostr** — a `SeedProvider` that loads curated URL lists published as Nostr events, so the community extends discovery without shipping app updates.
4. **Headless core extraction** — the `src/crawler` module is already UI-free; packaging it for CLI/VPS nodes (with a real fetch stack instead of the CORS proxy) multiplies network capacity.
5. **Domain profiles** — aggregate per-domain metadata (topics, languages, feed presence) from this node's own observation history.
6. **Shard leases** — if sparse-network coverage proves patchy, heartbeat-mediated shard claiming can sharpen the current statistical assignment. Preferential sharding already tolerates node churn without it.

---

## Ecosystem

| Project | Role | URL |
|---------|------|-----|
| **Indexstr** (this) | Browser indexer w/ collections → SIP-01 publisher | [github.com/NostrDanish/indexstr](https://github.com/NostrDanish/indexstr) |
| [SIP-01](https://github.com/NostrDanish/SIP-01) | Canonical spec + explorer (consumes our kind 16919 heartbeats) | — |
| [Crawlstr](https://github.com/NostrDanish/Crwalstr) | The original browser crawler | [crawlstr.shakespeare.wtf](https://crawlstr.shakespeare.wtf) |
| [0xSearchstr](https://github.com/NostrDanish/0xSearchstr) | Search engine → SIP-01 reader | [0xsearchstr.shakespeare.wtf](https://0xsearchstr.shakespeare.wtf) |
| [0xPresearchstr](https://github.com/NostrDanish/0xPresearchstr) | Community fork with keyword staking | [presearchstr.shakespeare.wtf](https://presearchstr.shakespeare.wtf) |
| [UNCAGED-ENGINE](https://github.com/NostrDanish/UNCAGED-ENGINE) | Minimal search engine template | [uncaged.shakespeare.wtf](https://uncaged.shakespeare.wtf) |

---

## Privacy, Honestly

- **No login required** to index. No account. No tracking.
- Observations are signed by a **per-device anonymous keypair**, never your personal Nostr identity.
- Events contain **page metadata only** — never search queries, never browsing history.
- Your crawl history and the collection cache stay in your browser (IndexedDB). Clearing browser data removes them.
- Relay operators see the observation event and your IP address — that's how Nostr works. Key separation is guaranteed; network anonymity is not.
- Use a VPN or Tor — we recommend [NymVPN](https://nym.com).

**Support us:** [https://nym.com/pricing?ref=aYPKAFmGpJi](https://nym.com/pricing?ref=aYPKAFmGpJi)

---

## License

MIT

---

*Vibed with [Shakespeare](https://shakespeare.diy)*
