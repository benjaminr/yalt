# Positioning

How yalt fits into the LLM-chat rendering stack, what it's faster than
(and by how much), and what makes it different from everything else in
the space.

Every number in this document comes from `npm run bench` against Node
v23 on an Apple Silicon dev machine. Re-run it yourself.

---

## 1. Position in the stack

yalt is a **push-based math tokeniser** that sits between the raw LLM
token stream and whatever renders the math. It is **not** a markdown
parser, a React component, or a KaTeX wrapper.

```
                  ┌───────────────────────────────┐
LLM stream ──────▶│       AI SDK (useChat, …)     │
                  └──────────────┬────────────────┘
                                 │ chunks of string
                                 ▼
                  ┌───────────────────────────────┐
                  │            yalt               │
                  │   write(chunk) / end()        │
                  │                               │
                  │   text events ──┐             │
                  │   math events ──┤             │
                  │                 │             │
                  └─────────────────┼─────────────┘
                                    │
            ┌───────────────────────┴───────────────────┐
            │                                           │
            ▼                                           ▼
  ┌───────────────────┐                  ┌──────────────────────────┐
  │ Markdown renderer │                  │ Math renderer            │
  │ (Streamdown,      │                  │ (KaTeX, Temml, MathJax)  │
  │  react-markdown,  │                  │                          │
  │  marked, …)       │                  │                          │
  └─────────┬─────────┘                  └──────────────┬───────────┘
            │                                           │
            └─────────────────────┬─────────────────────┘
                                  ▼
                                 DOM
```

Two idiomatic ways to wire yalt into an existing stack:

1. **Alongside a markdown renderer.** yalt handles math, your existing
   markdown renderer handles everything else. Typical flow: feed the
   raw stream to yalt, pipe `text` events into your markdown renderer's
   write queue, and render `math` events directly through
   KaTeX/Temml/MathJax at the positions where they occurred.

2. **Standalone.** For chat UIs that only need text + math (no lists,
   headings, tables), skip the markdown parser entirely. yalt's events
   are enough.

yalt is deliberately one layer below the markdown parser because the
libraries that already live there (`remark-math`,
`micromark-extension-math`, `markdown-it-texmath`, Streamdown's
`remend`) all have the same two problems: they don't stream, and most
of them only recognise `$` / `$$`.

---

## 2. Performance

### 2.1 Methodology

All benchmarks run via `vitest bench`. Four scenarios:

- **dollar-only**  - inputs use only `$…$` / `$$…$$`, the intersection
  of delimiters every library supports. Apples-to-apples parse cost.
- **full-mix**  - inputs use every delimiter LLMs actually emit
  (`\(…\)`, `\[…\]`, `\begin{env}…\end{env}`). Exposes coverage gaps.
- **streaming**  - a realistic 12.5k-char response fed in 394 × 32-char
  chunks (typical token size). Measures end-to-end stream cost.
- **scaling**  - same 627-char payload fed in 2, 5, 20, and 79 chunks.
  Isolates per-chunk overhead to distinguish linear from quadratic
  scaling.

Competitors:

| Library | Streaming API? | Delimiters it parses |
|---|---|---|
| **yalt** | ✅ push | `$`, `$$`, `\(…\)`, `\[…\]`, `\begin{env}…\end{env}` |
| **streaming-markdown** | ✅ push | `$`, `$$`, `\(…\)`, `\[…\]` (no environments) |
| **markdown-it + texmath** | ❌ document | `$`, `$$` (optionally brackets + `beg_end`) |
| **micromark-extension-math** | ❌ document | `$`, `$$` only |
| **regex baseline** (naïve) | ❌ | all four, with many false positives |

Competitors with no streaming API are tested two ways in the streaming
scenarios: (a) one-shot on the full buffer, and (b) re-parsing the
accumulated buffer on every chunk, which is what a naïve progressive
renderer (including Streamdown's `remend`) actually does.

### 2.2 One-shot throughput, dollar-only (ops/sec)

| fixture | yalt | streaming-markdown | markdown-it + texmath | micromark | regex |
|---|---:|---:|---:|---:|---:|
| tiny (50 c) | **3,879,377** | 280,645 | 942,646 | 19,211 | 1,643,907 |
| small (168 c) | **1,558,269** | 77,555 | 266,989 | 7,815 | 984,435 |
| medium (627 c) | **383,392** | 22,866 | 63,785 | 2,182 | 476,323 |
| large (12,578 c) | **20,011** | 1,167 | 3,207 | 90 | 29,919 |

yalt is the fastest *correct* parser in every row  - faster than the
raw regex on the smaller inputs, within 1.5× on the larger ones:

- **vs streaming-markdown** (the only other push-based streaming
  parser): **13–20× faster** one-shot. streaming-markdown pays
  the cost of tracking every markdown construct (paragraphs, lists,
  headings, links, code); yalt only looks for math.
- **vs markdown-it + texmath**: **4–6× faster**.
- **vs micromark**: **175–220× faster**.

### 2.3 Coverage gap, full-mix (ops/sec)

On inputs that use `\(…\)`, `\[…\]`, and `\begin{align}…\end{align}`:

| fixture | yalt | markdown-it + texmath | micromark |
|---|---:|---:|---:|
| medium (731 c) | **372,972** | 37,766 ❌ *drops delims* | 1,509 ❌ *drops delims* |
| large (14,658 c) | **19,089** | - |  - |

micromark-extension-math and markdown-it-texmath's default configuration
both **parse successfully but emit zero math events** for these
delimiters  - they literally pass through `\(a+b\)` as text. This is the
exact behaviour behind vercel/streamdown#194. yalt and the regex
baseline are the only entrants that extract the math.

### 2.4 Streaming  - the scenario that matters for chat (ops/sec)

12,578 chars, fed in 394 × 32-char chunks:

| approach | ops/sec | relative |
|---|---:|---:|
| **yalt** (push-based) | **7,311** | baseline |
| streaming-markdown (push-based) | 1,089 | 6× slower |
| markdown-it + texmath (re-parse each chunk) | 15.60 | **460× slower** |
| micromark (re-parse each chunk) | 0.47 | **15,000× slower** |

### 2.5 Scaling  - linear vs quadratic

Same 627-char payload; only the chunk granularity changes.

| chunks × size | yalt | streaming-markdown | markdown-it + texmath (re-parse) |
|---|---:|---:|---:|
| 2 × 512 | 182,638 | 22,483 | 32,658 |
| 5 × 128 | 176,787 | 22,435 | 18,460 |
| 20 × 32 | 139,768 | 21,802 | 5,076 |
| 79 × 8 | 107,320 | 22,444 | **1,382** |

Reading the columns top-to-bottom:

- **yalt** drops from 183k to 107k (~41%) across a 40× increase in
  chunk count. Near-constant per-chunk overhead. **O(n)** in total
  input.
- **streaming-markdown** is effectively flat (~22k across all four).
  Also **O(n)** (as expected of a streaming parser) but bundles a
  full markdown parse, so ~5-8× slower in absolute terms.
- **markdown-it + texmath** (re-parse each chunk) drops from 33k to
  1.4k  - a 23× throughput loss as chunk count increases from 2 to 79.
  This is **O(n²)** behaviour in total input, and it's what every
  non-streaming library exhibits when wired into a progressive
  renderer that re-parses the accumulated buffer on each chunk.

At 8-char chunks yalt is **77× faster** than the re-parse approach for
the *exact same total payload*. Push that out to a 10k-char LLM
response and the quadratic cost grows: the streaming bench shows
460× at 32-char chunks over 12.5k chars.

**Verdict**: yalt is linear where the mainstream markdown pipeline is
quadratic, and within a small constant factor of streaming-markdown
while doing less work per chunk.

---

## 3. USP

> **yalt is, to our knowledge, the only push-based streaming tokeniser
> that extracts every LaTeX delimiter LLMs actually emit  - `$`, `$$`,
> `\(…\)`, `\[…\]`, and `\begin{env}…\end{env}`  - with progressive
> `mathStart` / `mathAppend` / `mathEnd` events, currency
> disambiguation, and zero runtime dependencies. It is
> renderer-agnostic, has no markdown parser baked in, and scales
> linearly with the stream where the standard markdown-first pipelines
> scale quadratically.**

Broken out into individually verifiable claims:

| # | Claim | Who else does this? |
|---|---|---|
| 1 | Push-based streaming API (`write` / `end`) | streaming-markdown |
| 2 | All four delimiter families *and* environments | **none**  - streaming-markdown omits environments; markdown-it-texmath covers them but is document-oriented |
| 3 | Progressive `mathStart` / `mathAppend` / `mathEnd` events, suitable for feeding partial TeX to KaTeX with `throwOnError: false` | **none** found  - other parsers emit math on close only |
| 4 | First-class currency disambiguation (`canOpenDollar` / `canCloseDollar`), not "disable single-`$`" | pymdownx.arithmatex (Python), markdown-it-mathjax3  - neither streams |
| 5 | Handles `\begin{al` + `ign}` split across chunk boundaries | **none** found |
| 6 | Standalone  - not a plugin for any specific markdown parser | **none**  - remark-math requires remark, texmath requires markdown-it |
| 7 | Zero runtime dependencies, < 10 KB | streaming-markdown is comparable in size |
| 8 | Linear scaling in streaming chat UIs | streaming-markdown (yalt is 5–7× faster); remark/markdown-it pipelines are quadratic |

The single sentence that survives all of the above:

> **yalt is a streaming math tokeniser  - not a markdown parser  - that
> turns an LLM token stream into progressive math events fast enough
> to feed straight into KaTeX without re-parsing.**

---

## 4. What yalt deliberately doesn't do

Scope discipline is part of the positioning. yalt does **not**:

- Render math. Pair it with KaTeX, Temml, or MathJax.
- Parse markdown. Pair it with Streamdown, react-markdown, marked, or
  similar if you need lists, tables, code fences, etc. (yalt does know
  how to *skip* code fences so it doesn't emit false positives, but it
  doesn't emit code events of its own.)
- Normalise TeX or fix broken LaTeX. Output is byte-for-byte the same
  substring that appeared in the input.
- Sanitise. If your LLM emits `\input{/etc/passwd}`, yalt will happily
  emit the math event; sanitising is the renderer's job.

yalt is designed to be a small composable primitive that fits into
the stack you already have. See the [`examples/`](./examples/) directory
for integration code covering React, Vue, the Vercel AI SDK, and the
three major math renderers (KaTeX, MathJax, Temml), plus a
[live browser demo](./examples/chat/) comparing yalt against the
standard markdown pipeline side by side.
