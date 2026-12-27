# Twiggy Genie — AI Food Ordering over MCP

Twiggy Genie is an MCP-native food commerce platform, remote Streamable HTTP MCP server, and streaming AI ordering assistant built for **India AI Open Round 2 (AI Engineer · Build)**.

- **Live App:** `https://twiggy-genie-pv42.onrender.com`
- **Remote MCP:** `https://twiggy-genie-pv42.onrender.com/mcp`
- **Developer & Evaluator Guide:** See [VERIFY.md](VERIFY.md) for step-by-step testing, MCP client setup (`Claude`, `Cursor`, `MCP Inspector`), and guardrail checks.

## Quick Start

### 1. Prerequisites
- Node.js `>= 22.5` (uses built-in `node:sqlite`, zero native compilation required)
- A free Groq API key from [console.groq.com/keys](https://console.groq.com/keys)

### 2. Install & Configure
```bash
npm install
npm --prefix client install
cp .env.example .env
# Add your GROQ_API_KEY inside .env
```

### 3. Run Development or Production
```bash
# Development (API + MCP on :3001, Vite React UI on :5173)
npm run dev

# Production build & start (single server on :3001)
npm run build
npm start
```

## Deploying Backend API + Frontend

### Option A: Single-Service Deploy (Render / Railway / Docker — Recommended)
The Express backend serves the API (`/api/*`), Streamable HTTP MCP (`/mcp`), and the built Vite SPA (`client/dist`) from one Node process:
- Included configs: `render.yaml` and `Dockerfile` (requires Node `>= 22.5`).
- Set `GROQ_API_KEY` in the host's environment variables (strictly server-side; never shipped to the client).

### Option B: Split Deploy (Backend API on Render/Railway + Frontend on Vercel/Netlify)
1. Deploy the root repo (`npm install && npm run build && npm start`) as your backend API service with `GROQ_API_KEY` and `CORS_ORIGIN=https://your-frontend.vercel.app`.
2. Deploy `client/` (`npm run build`, output `dist/`) with `VITE_API_URL=https://your-backend.onrender.com`.

## Test Logins & Eval Bearer Token

### Demo Account (Web UI)
- **Email:** `demo@twiggy.in`
- **Password:** `TwiggyDemo123!`
- **Profile:** Aarav Sharma · Bengaluru · `veg` · blocked allergen: `peanut` · budget: `₹500`
- Or click **"One-Click Demo Login"** on the sign-in card.

### Automated Test / MCP Bearer Token (`POST /api/eval/token`)
Create a fresh isolated user with custom constraints and receive a Bearer token usable for both REST and `/mcp`:

```bash
curl -X POST http://localhost:3001/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response:
```json
{
  "token": "twg_...",
  "user": { "id": "eval_...", "diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500 }
}
```

### Connecting External MCP Clients (Claude Desktop / Cursor / MCP Inspector)
Use the Streamable HTTP endpoint at `http://localhost:3001/mcp` (or `<your-live-url>/mcp`) with header `Authorization: Bearer <token>`:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:3001/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_TOKEN>"
      }
    }
  }
}
```

## Feature Status

| Requirement | Status | Implementation |
|---|---|---|
| **M1** Auth & Profile | Done | Signup, login, profile editor (city, address, diet, allergens, budget), per-user isolation |
| **M2** Commerce API | Done | 120 restaurants, 3,000 dishes auto-seeded; distance + prep ETA; closed-restaurant blocking; order simulator (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`) |
| **M3** Remote MCP Server (`/mcp`) | Done | Streamable HTTP transport (`@modelcontextprotocol/sdk`), Zod schemas, Bearer auth, all 8 tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) |
| **M4** Genie Agent | Done | Multi-turn cart edits, clarifying questions on ambiguous prompts, mandatory preview + confirmation before placing |
| **M5** Code-Level Guardrails | Done | Allergen blocking, diet enforcement (`veg`, `jain`, `eggetarian`, `nonveg`), `is_open` check, `> ₹2,000` double confirmation, prompt-injection sanitization |
| **M6** Eval Suite | Done | `npm run eval` runs 30+ intents from `twiggy_genie_v1/intents.json` |
| **G1** Streaming + Tool Trace | Done | SSE streaming responses with expandable MCP tool-call trace cards |
| **G2** Preference Memory | Done | Past order memory ("Your usual from ...?") injected into agent context |
| **G3** Live Order Tracking in Chat | Done | Real-time SSE `/api/orders/stream` pushes simulator updates straight into chat |
| **Bonus** Voice, Hinglish, Group Orders | Done | Groq Whisper (`whisper-large-v3-turbo`) + Web Speech voice ordering, TTS toggle, Hinglish support, shareable Group Order links (`/api/group-orders`) |

## Groq Free-Tier Smart Router
To maximize availability on Groq's free tier without hitting single-model rate-limit walls, `server/agent.ts` routes across Groq's active tool-calling models (`openai/gpt-oss-20b` -> `qwen/qwen3-32b` -> `openai/gpt-oss-120b` -> `llama-3.3-70b-versatile` -> `llama-3.1-8b-instant`), trims tool payloads for low TPM usage, tracks `x-ratelimit-remaining-*` headers, and automatically rotates on `429` cooldowns.

## Tests & Evaluations

```bash
# Run unit, MCP protocol, and guardrail integration tests
npm test

# Run M6 eval suite (uses Groq when GROQ_API_KEY is set, or deterministic MCP verification)
npm run eval -- --limit=30
```

Latest verified eval run (`evals/results.json`):
- **Intents run:** 30
- **Task success:** 30 / 30 (100.0%)
- **Constraint violations:** 0
- **Avg tool calls:** 1.9
- **Avg latency:** 20 ms (deterministic MCP mode)
- **Estimated cost:** `$0.00` (Groq free tier)

## AI Usage Log
- Architecture, backend API, Streamable HTTP MCP server, Groq fallback router, ReactBits light UI, tests, and eval harness were built using Antigravity AI coding assistant, with all dataset schemas, contracts, and guardrails verified against `twiggy_genie_v1` and automated tests.
