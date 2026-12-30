<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/banner-light.png">
    <img src="docs/assets/banner-light.png" width="680" alt="Agent Search Gateway">
  </picture>

  <h3>Stop limiting your agent to a single web search box</h3>

  <p>
    One self-hosted MCP connection uniting <strong>SearXNG meta-search, Exa, Tavily, Firecrawl, Zhihu, CNKI, reverse image search</strong>, <a href="https://github.com/djasdh/asg-adapters/tree/main/catalog"><strong>nearly 700 vertical adapters</strong></a> (papers, weather, housing, finance, docs, video…), and a local Python runtime.<br>
    Configure sources once across every AI client; crunch heavy data locally and save context for reasoning.
  </p>

  <p>
    <a href="README.md">简体中文</a> · <strong>English</strong>
    &nbsp;&nbsp;|&nbsp;&nbsp;
    <a href="https://github.com/djasdh/agent-search-gateway/releases/latest"><img alt="release" src="https://img.shields.io/github/v/release/djasdh/agent-search-gateway?style=flat-square&label=release&color=0d9488"></a>
    <a href="https://github.com/djasdh/agent-search-gateway/actions/workflows/release.yml"><img alt="build &amp; E2E" src="https://img.shields.io/github/actions/workflow/status/djasdh/agent-search-gateway/release.yml?branch=dev&style=flat-square&label=build%20%26%20E2E"></a>
    <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/github/license/djasdh/agent-search-gateway?style=flat-square&color=475569"></a>
  </p>

  <p>
    <a href="#same-agent-before-and-after-asg">Before &amp; After</a> ·
    <a href="#one-connection-every-source">Multi-Source</a> ·
    <a href="#quick-start">Quick Start</a> ·
    <a href="#connect-your-client">Connect Client</a> ·
    <a href="https://github.com/djasdh/asg-adapters/tree/main/catalog">Browse ~700 Adapters</a>
  </p>
</div>

<p align="center">
  <img src="docs/assets/demo-en.gif" width="100%" alt="Agent Search Gateway side-by-side demo">
</p>

## Same Agent, Before and After ASG

Standard agents only have keyword web search and basic HTML fetching. With ASG, the same agent orchestrates multi-source engines, vertical adapters, and local Python:

| Real task for your agent | Plain web search & fetch | With ASG |
| --- | --- | --- |
| Find a deep technical benchmark on Zhihu / gated communities | Hits 403s and captchas, burns 120K+ context across dozens of retries and fails | Queries the **vertical source directly** — 1–2 calls, ~8s, verified table and URL |
| Trace the original artwork & artist from a cropped wallpaper | Forced to guess keywords describing the image; cannot submit pixels | Sends the crop to **TinEye / SauceNAO reverse image search**, then opens candidates to verify credit |
| Search CNKI academic literature on urban cooling | Only sees whatever generic web engines happened to index | Targets the **CNKI academic index** directly and reads abstracts/full text with provenance |
| Count how many Tue/Thu 8am & 6pm bike commutes rained last year | Can only find annual rainy-day totals; 8,760 hourly rows blow up context | Pulls hourly data via **Open-Meteo adapter** and filters in **local Python** — returns only the exact counts |
| Compare Beijing vs. Shanghai housing trends & summer heat in Excel | Reads scattered articles, cannot align datasets or generate a workbook | **One Python call** combines `China Macro` + `Open-Meteo`, cross-aggregates, and exports Excel |
| Continue paging through yesterday's search results without re-paying | Re-running changes ranking and burns upstream search quota again | Resumes from the **7-day local snapshot** by search ID — survives restarts, zero extra upstream calls |

## One Connection, Every Source

Unifies **multi-source retrieval, vertical adapters, structured fetching, and local compute** behind one self-hosted gateway:

| Layer | How ASG handles it |
| --- | --- |
| **Multi-source meta-search** | Starts with local **SearXNG** (zero commercial API keys required); layer on **Exa, Tavily, Firecrawl**, or existing external MCP search servers. Merges duplicates, fuses rankings with provenance, and supports per-category routing, rotation, fallbacks, and quota caps. |
| **Vertical & reverse-image** | Search by category (papers, video, images), target specialized indexes (**CNKI / Zhihu**), or run **TinEye / SauceNAO** reverse image lookups. |
| **~700 on-demand adapters** | Papers, weather, finance, macroeconomics, housing, docs, model pricing, and more. Agents discover and install from the [official catalog](https://github.com/djasdh/asg-adapters/tree/main/catalog), third-party repos, or your own private adapters. |
| **Unified fetch & object refs** | Open webpages, extract PDFs, and render dynamic pages via one `fetch()`. Structured results expose `ref` addresses and `links`, plus `fields` for lightweight triage and `scope` for in-document search. |
| **Local Python runtime** | Agents write Python and ASG executes it locally (release builds bundle Polars & XlsxWriter). Combine multiple adapters in one call to filter, join, and export files—**keeping raw payloads out of context**. |

### Object References & Cross-Source Python

Reading a webpage, checking model pricing, or fetching weather for Cambridge, UK (by coordinates, not ambiguous city names) all use the same `fetch()`—follow `ref` and `links` directly instead of re-searching:

```python
model = fetch("ai-pricing-guru-3151bb54@model=gpt-5.5")
price = fetch(model["links"]["price"])
print(price["data"])
```

A year of hourly weather is **8,760 records**—instead of flooding the prompt, let the agent process across multiple adapters locally in `python` and return only the summary and file reference:

<details>
<summary>Example: combine two vertical adapters in one call and publish raw data to disk</summary>

Compare housing indices and summer hourly temperatures across Beijing and Shanghai ([China Macro](https://github.com/djasdh/asg-adapters/tree/main/adapters/china-macro-849efd14) calls a remote service; [Open-Meteo](https://github.com/djasdh/asg-adapters/tree/main/adapters/open-meteo-cmer81) requires `npx` on the host):

```python
import json

prices, weather = "china-macro-849efd14", "open-meteo-cmer81"
for name in (prices, weather):
    adapter = install(f"official:{name}")
    if adapter["availability"] != "full":
        raise RuntimeError((name, adapter.get("missing")))

records = {}
for city, coords in [("Beijing", "39.90,116.41"), ("Shanghai", "31.23,121.47")]:
    records[city] = {
        "housing": fetch(f"{prices}@house-price=city:{city}")["data"],
        "weather": fetch(f"{weather}@weather_archive={coords},2025-07-01,2025-07-07")["data"],
    }

# Return only city keys and the file ref; keep full payloads out of context
with open("cities.json", "w", encoding="utf-8") as file:
    json.dump(records, file, ensure_ascii=False)
print(list(records), publish("cities.json")["ref"])
```

Use `discover("Open-Meteo", repository=True, group_by="adapter")` to search the catalog and pass a record to `install()`. Call `publish()` before the script exits to keep generated files. See [Python Guide](docs/python.md).

</details>

## Quick Start

### Option 1: Ask your agent to install ASG

Give this prompt to an agent that can run shell commands and edit client configs:

> Follow the README at https://github.com/djasdh/agent-search-gateway to install Agent Search Gateway and connect it to my AI client. Check for an existing installation first. Keep my configuration and credentials. Start with free search providers. Verify the connection by searching for a question and reading a result through the client. Report the source URL and installation path, but never print my token.

### Option 2: Install manually

[Stable builds](https://github.com/djasdh/agent-search-gateway/releases/latest) support **Linux x64 / ARM64** (local SearXNG requires Python 3.11+ with `venv`) and **Windows x64**. The installer sets up Node.js, SearXNG, browser components, and a user service.

```bash
# Linux
curl -fsSL https://raw.githubusercontent.com/djasdh/agent-search-gateway/master/scripts/install.sh | bash

# Linux (with an existing SearXNG instance)
curl -fsSL https://raw.githubusercontent.com/djasdh/agent-search-gateway/master/scripts/install.sh | bash -s -- --searxng-url http://127.0.0.1:8888
```

```powershell
# Windows PowerShell
irm https://raw.githubusercontent.com/djasdh/agent-search-gateway/master/scripts/install.ps1 | iex
```

Defaults to `~/agent-search-gateway` (reuses an existing legacy `agent_search_gateway` directory if present). Check the installer's final output for exact paths and endpoint.

## Connect Your Client

Add an MCP server to your client:

| Setting | Value |
| --- | --- |
| Name | `asg` |
| Transport | Streamable HTTP |
| URL | `http://127.0.0.1:3000/mcp` (local) |
| Header | `Authorization: Bearer <token>` (`gateway.token` in `secrets.yaml`) |

For Claude Code:

```bash
claude mcp add --transport http asg http://127.0.0.1:3000/mcp --header "Authorization: Bearer <token>"
```

> ASG listens on localhost by default. Its `python` tool executes code with the gateway user's privileges—only share the token with trusted clients.

Reconnect your client and verify by asking it to search for the official Python tutorial and read the first two chapter titles. Programmatically: call `search` with `{"query":"Python official tutorial","limit":5,"fields":["title","url","ref"]}`, pass a result's `ref` to `fetch`, and run `print(discover(tool="search")["total"])` in `python`.

## Self-Hosting & Data Flow

- **Routing & budgets**: Configure per-category source preferences, rotation, fallbacks, and quota caps.
- **Local storage**: Configs and secrets stay on your host; search snapshots live locally for 7 days and downloads default to `data/downloads/`.
- **Outbound requests**: Selected providers receive queries and target sites receive fetch requests. TinEye reverse search requires a public image URL; set `search.reverse_image.publish.enabled: false` in `gateway.yaml` to disable uploading local images to a public host.

## CLI & Troubleshooting

Run from the installation directory (if `node` is not on `PATH`, use `./data/toolchain/node/bin/node` on Linux or `.\data\toolchain\node\node.exe` on Windows):

```sh
node bin/asg.mjs status
node bin/asg.mjs search "urban heat island" --categories science --num-results 5
node bin/asg.mjs fetch https://docs.python.org/3/tutorial/ --max-chars 1500
```

| Issue | Check |
| --- | --- |
| Cannot connect | Open `http://127.0.0.1:3000/health`; run `node bin/asg.mjs start` if stopped. For HTTP `401` on `/mcp`, verify the bearer token. |
| No results | Run `node bin/asg.mjs engines status` to check sources and quotas, or call `search_capabilities`. |
| Change providers | Edit configs per [gateway.yaml.example](gateway.yaml.example) and [secrets.yaml.example](secrets.yaml.example), then run `node bin/asg.mjs config validate && node bin/asg.mjs restart`. |

---

[Usage Guide](docs/usage.md) · [Python Guide](docs/python.md) · [Changelog](CHANGELOG.md) · [Issues](https://github.com/djasdh/agent-search-gateway/issues) · [MIT License](LICENSE) · [Third-party notices](THIRD_PARTY_LICENSES.md)
