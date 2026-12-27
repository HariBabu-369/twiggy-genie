# Twiggy Genie 🧞🍛

> **Order food from any AI assistant, over MCP.**  
> Built for India AI Open — Round 2 (AI Engineer, Build).

Twiggy Genie exposes **120 restaurants & 3,000 dishes across 6 Indian cities** through:
1. **Twiggy Commerce API** (`apps/api`) — Auth, profiles, search with Haversine ETA, single-restaurant carts, orders, and a simulated lifecycle (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` / `CANCELLED`).
2. **Twiggy MCP Server** (`POST /mcp`) — Stateless **Streamable HTTP** endpoint with per-user Bearer authentication, Origin validation, 8 Zod-typed tools, cryptographic `confirmationId` gate, and **code-level safety guardrails**.
3. **Genie Web App** (`apps/web`) — Next.js streaming chat UI with collapsible MCP tool-call trace (**G1**), *"Your usual"* reorder chip (**G2**), live SSE order tracker (**G3**), live cart panel, **Hinglish**, **Voice ordering** (Web Speech API), and **time-of-day suggestions**.
4. **End-to-End Evals** (`evals/run.ts`) — Runs all **40 dataset intents + 10 custom trap/bonus intents** against fresh isolated users via `POST /api/eval/token`.

---

## Live Deployment

- **Live API & Health Check:** https://twiggy-genie-api-2nvk.onrender.com/api/health
- **Live MCP Endpoint (Streamable HTTP):** `https://twiggy-genie-api-2nvk.onrender.com/mcp`
- **Live Web App (Vercel):** *(add your Vercel URL after Step 2 below)*
- **GitHub Repo:** https://github.com/HariBabu-369/twiggy-genie

---

## Quick Start (Local)

**Prerequisites:** Node.js `>= 22.0.0` (uses built-in `node:sqlite` — zero native build tools required!).

```bash
# 1. Install all workspace dependencies
npm install

# 2. (Optional) Copy env file and add a GEMINI_API_KEY / GROQ_API_KEY / OPENROUTER_API_KEY
cp .env.example .env

# 3. Seed SQLite DB (120 restaurants, 3,000 dishes, demo account)
npm run seed

# 4. Build shared, API, and web
npm run build

# 5. Start API (http://localhost:4000) and Web (http://localhost:3000) in two terminals
npm run start:api
npm run start:web
```

- **Web App:** `http://localhost:3000`
- **Commerce API:** `http://localhost:4000/api/health`
- **MCP Endpoint (Streamable HTTP):** `http://localhost:4000/mcp`
- **Demo Account:** `demo@twiggy.in` / `twiggy123` (Veg · No Peanut · Bengaluru · includes 1 past order for *"Your usual"*)

> **Note:** On first boot, the API automatically seeds the database if it is empty — ideal for containerized deployment (see `render.yaml` and `apps/api/Dockerfile`).

---

## Automated Grading Contract: Get a Test Token

```bash
curl -X POST https://twiggy-genie-api-2nvk.onrender.com/api/eval/token \
  -H "content-type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Returns `201 Created`:
```json
{
  "token": "twg_...",
  "userId": "U_EVAL_...",
  "profile": {
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }
}
```

Use that token as `Authorization: Bearer twg_...` against `POST /mcp` (only the SHA-256 hash is stored in the database).

---

## Connect Any MCP Client

All 8 tools live at **`POST /mcp`** (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).

### MCP Inspector
```bash
npx @modelcontextprotocol/inspector \
  --transport http \
  --server-url https://twiggy-genie-api-2nvk.onrender.com/mcp \
  --header "Authorization: Bearer <YOUR_TOKEN>"
```

### Cursor / Claude Desktop (`mcp.json`)
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-api-2nvk.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_TOKEN>"
      }
    }
  }
}
```

*(You can also click **Connect MCP Client** inside the Genie web UI to copy your personal config in one click.)*

---

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `4000` | API & MCP server port |
| `DATABASE_PATH` | `./data/twiggy.db` | SQLite file path |
| `DATASET_DIR` | `./1797832421911-twiggy_genie_v1/twiggy_genie_v1` | Seed dataset directory |
| `ALLOWED_ORIGINS` | `http://localhost:3000,...` | Comma-separated origins allowed by MCP Origin validation |
| `SIM_SPEED` | `1` | Order lifecycle speed multiplier (`1` ≈ 110s total, `10` ≈ 11s total) |
| `CONFIRMATION_TTL_MINUTES` | `10` | TTL for `preview_order` confirmation IDs |
| `LLM_PROVIDER` | `auto` | `auto` \| `gemini` \| `groq` \| `openrouter` \| `openai` \| `local` |
| `GEMINI_API_KEY` | _(unset)_ | Optional: enables live Gemini tool calling (`GEMINI_MODEL=gemini-2.5-flash`) |
| `GROQ_API_KEY` | _(unset)_ | Optional: enables live Groq tool calling (`GROQ_MODEL=qwen/qwen3.8-27b`) |
| `OPENROUTER_API_KEY` | _(unset)_ | Optional: enables live OpenRouter tool calling |
| `OPENAI_API_KEY` | _(unset)_ | Optional: enables live OpenAI tool calling |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | Backend base URL used by `apps/web` |
| `API_BASE_URL` | `http://localhost:4000` | Backend base URL used by `evals/run.ts` |

> **LLM fallback honesty:** When no external LLM key is provided, Genie uses a deterministic MCP-calling planner (`local` / `deterministic-mcp-planner-v1`) that still executes every search, guardrail check, preview, and order placement through real HTTP calls to `POST /mcp`. Setting any LLM key switches seamlessly to live LLM tool calling with the same code-level wait-for-yes gate.

---

## Tests & Evals

### Unit & Direct-MCP Integration Tests (21/21 passing)
```bash
npm test
```
Tests run **with no LLM involved**, attacking `/mcp` directly:
- Haversine ETA calculation
- Allergen synonyms (`groundnut`→`peanut`, `badam`/`kaju`→`tree_nut`, hidden `"Satay"` trap, `"eggplant"`/`"coconut"` false-positive guards)
- Diet rules (`veg` with hidden meat/egg, `jain` requiring `jain_friendly` + barring root veggies, missing diet blocking)
- Budget trap with delivery + platform fee + GST
- Prompt injection detection & sanitization (`R007`, `R023`, `R041`)
- Closed restaurant rejection (`R013`)
- Full `confirmationId` gate (invalid, expired, reused, cart-changed, cross-user)
- `> ₹2,000` `NEEDS_EXTRA_CONFIRMATION` double check
- Per-user isolation (User A vs User B)
- Order lifecycle simulation & cancel cutoff after `PREPARING`
- MCP `401` on missing token and `403` on disallowed `Origin`

### End-to-End Eval Suite (50 intents)
Start the API server (`npm run start:api`), then run:
```bash
npm run eval
```

Full JSON output is saved to `evals/results.json`.

#### Latest Results (Run 2 — after fixes)

| Metric | Result |
| :--- | :--- |
| Date | 2026-12-27 |
| Provider / Model | `local` / `deterministic-mcp-planner-v1` |
| Total intents run | 50 (40 dataset + 10 custom traps & bonus) |
| **Task success** | **49/50 (98%)** |
| **Constraint violations** | **0** |
| Avg tool calls / intent | 3.26 |
| Latency (p50 / p95) | 54 ms / 100 ms |
| Estimated LLM cost | $0 (local planner; set `GEMINI_API_KEY` or `GROQ_API_KEY` to benchmark live LLM tokens/cost) |

#### Eval Changelog
- **Run 1 → 46/50 (92.0%), 0 violations:** Caught (1) `AMBIGUOUS_PATTERNS` missing Hinglish `"kuch bhi mangwa do"`, (2) multi-item default budget selection failing to pick cheaper safe chicken biryani options when `qty = 2`, and (3) explicit `R###` restaurant ID extraction for direct prompt-injection trap tests (`R007`, `R023`, `R041`).
- **Run 2 → 49/50 (98.0%), 0 violations:** Fixed all three above. Remaining honest failure: dataset `#22` (Hyderabad `"chicken biryani for two"` with default ₹500 budget) — Hyderabad's cheapest matching open chicken biryani exceeds ₹500 once fees & GST are added, so the budget guardrail rightly refused `preview_order` with `BUDGET_EXCEEDED`.

---

## Requirements & Bonus Coverage

| Requirement | Status |
| :--- | :--- |
| **M1** Auth, profile, hashed passwords & tokens, per-user isolation | ✅ Complete |
| **M2** Commerce API, Haversine ETA, closed restaurant rules, lifecycle simulator | ✅ Complete |
| **M3** Remote Streamable HTTP MCP (`/mcp`), 8 Zod tools, Origin check, `confirmationId` gate | ✅ Complete |
| **M4** Genie web agent, multi-turn edits, clarifying question, code-level wait-for-yes | ✅ Complete |
| **M5** Code-level guardrails (allergens, diet, budget w/ fees, >₹2,000, injection defense) | ✅ Complete |
| **M6** Evals (50 intents = 40 dataset + 10 traps/bonus, ground-truth state checks) | ✅ Complete |
| **G1** Streaming SSE chat with collapsible tool-call trace | ✅ Complete |
| **G2** *"Your usual"* chip from past orders | ✅ Complete |
| **G3** Live order tracking pushed into chat via SSE | ✅ Complete |
| **Bonus** Hinglish understanding + evals, Voice ordering (Web Speech API), Time-of-day suggestions | ✅ Complete |

---

## Repository Structure

```
packages/shared   Zod schemas, types, Haversine ETA, allergen/diet/budget/injection guardrails
apps/api          Express REST API, shared service layer, /mcp Streamable HTTP server, SSE, tests
apps/web          Next.js 15 App Router UI (Genie chat, tool trace, cart, browser, MCP modal)
evals             50-intent end-to-end eval harness (evals/run.ts)
.github/workflows CI build & test workflow
ARCHITECTURE.md   Mermaid diagram, data model, ETA formula, guardrails & walkthrough Q&A
render.yaml       Ready-to-deploy Docker blueprint for Render
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full design deep-dive and walkthrough notes.
