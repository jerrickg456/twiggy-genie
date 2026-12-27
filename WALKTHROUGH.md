# Twiggy Genie — Round 2 Walkthrough & Live Verification Script

Use this guide during the **20-minute Round 2 walkthrough** to prove the live deployment, run the MCP debugger in real time, and answer deep code-level questions cleanly.

- **Live Web App + MCP Server:** `https://twiggy-genie-pv42.onrender.com` (`POST /mcp`)
- **Local Dev Server + MCP Server:** `http://localhost:3001` (`POST /mcp`)
- **Repository:** `https://github.com/jerrickg456/twiggy-genie`

---

## 1. 60-Second Live Proof Script (Run This First)

If a reviewer asks *"Show me that MCP and your guardrails actually work right now"*, run these three commands in order:

```powershell
# 1) Unit + guardrail tests (in-process)
npm test

# 2) Live end-to-end MCP Streamable HTTP check against Render (uses official MCP SDK Client)
npm run verify:mcp -- https://twiggy-genie-pv42.onrender.com

# 3) Or run the exact same live MCP check against your local server
npm run verify:mcp -- http://localhost:3001
```

### What `npm run verify:mcp` (`scripts/verify-mcp.ts`) proves in ~10 seconds
1. `GET /api/health` returns `{ ok: true }` and live Groq model pool status (`openai/gpt-oss-20b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-120b`).
2. Unauthenticated `POST /mcp` is rejected with `401 Unauthorized`.
3. `POST /api/eval/token` mints isolated Bearer tokens (User A: Jain + `peanut`/`tree_nut` allergies; User B: non-veg).
4. `tools/list` exposes all **8 MCP tools**:
   `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
5. `get_menu` strips/neutralizes prompt injections (e.g., `R007` injected description checked).
6. Code guardrails actively throw `isError: true` on unsafe MCP calls:
   - `DIET_VIOLATION` when trying to add `D0002` (non-veg *Chettinad Chicken*) for a Jain user.
   - `ALLERGEN_VIOLATION` when trying to add `D0003` (*Rava Upma* containing `tree_nut`) for a `tree_nut`-allergic user.
7. Cross-user `confirmation_id` hijacking is rejected (`INVALID_CONFIRMATION` when User B calls `place_order` with User A's `CONF-...` token).
8. Happy path works end-to-end (`add_to_cart` -> `preview_order` -> `place_order` -> `track_order` -> `cancel_order`).
9. Orders above `₹2,000` (`HIGH_VALUE_THRESHOLD_INR`) throw `HIGH_VALUE_CONFIRMATION_REQUIRED` unless `confirm_high_value: true` is explicitly passed after confirmation.

---

## 2. 2-Minute Opening Script (What to Say While Sharing Screen)

> *"Twiggy Genie is a full-stack agentic food-ordering platform built on Node.js/TypeScript, SQLite, React, Groq tool-calling, and a compliant Stateless Streamable HTTP MCP server (`@modelcontextprotocol/sdk`)."*
>
> *"Our core engineering principle is **deterministic commerce & safety in code, natural-language reasoning in the LLM**. The model helps with ambiguity, Hinglish, recommendations, and multi-turn edits, while diet rules, allergen checks, restaurant open status, prompt-injection stripping, `confirmation_id` tokens, and the ₹2,000 double-confirm lock are all enforced server-side in SQLite and TypeScript — so neither a hallucinating LLM nor an external MCP client can ever bypass them."*

### Quick Screen-Share Demo Order
1. **Landing Page -> App:** Click into Genie Chat, point out the collapsible **MCP Tool Trace** pill under assistant messages (`search_restaurants`, `add_to_cart`, `preview_order`, `place_order` with live ms timings).
2. **Try a Safe Multi-Turn Flow in Chat:**
   - *"Spicy veg under 300 in Bengaluru, fast delivery"* -> single `search_restaurants` call, returns ranked dishes + ETAs.
   - *"Add the top one and preview"* -> calls `add_to_cart` + `preview_order`, shows `CONF-...` summary and asks `"yes"` to confirm (does **not** auto-place).
   - *"Yes"* -> places order, tracks live status progression (`PLACED` -> `ACCEPTED` -> `PREPARING` -> `OUT_FOR_DELIVERY` -> `DELIVERED` over SSE).
3. **Show the Safety Guardrail Live:** Switch profile diet to Jain or peanut allergy and ask for *Chettinad Chicken* or *Prawn Curry* — show the warning/blocked tool trace.

---

## 3. Exact Answers to Likely Round 2 Walkthrough Questions

### Q1: "Why does `confirmation_id` live in code instead of just asking the LLM to confirm?"

**Short spoken answer:**
> *"Because prompt instructions are probabilistic, whereas `confirmation_id` makes checkout cryptographically stateful. The LLM physically cannot call `place_order` without a server-minted, single-use, cart-hashed token bound to that user."*

**Point directly to these lines in code:**
- `server/commerce.ts` -> `computeCartHash` (lines `493-499`), `previewOrder` (lines `501-565`), `placeOrder` (lines `625-736`):
  1. `previewOrder` validates every cart item via `assertDishSafeForUser`, hashes the exact cart items + quantities + unit prices + delivery address (`sha256` prefix in `computeCartHash`), and inserts a `CONF-...` row into `order_confirmations` with a **10-minute expiry (`expires_at`)** and `requires_high_value_confirm` flag.
  2. `placeOrder` looks up `WHERE id = ? AND user_id = ?`:
     - Missing / other user -> throws `INVALID_CONFIRMATION` (prevents cross-user replay).
     - Already used (`used_at`) -> throws `CONFIRMATION_USED` (prevents double ordering).
     - Expired -> throws `CONFIRMATION_EXPIRED`.
     - Recomputes `computeCartHash` -> if anything in the cart or address changed after preview, throws `CART_CHANGED`.
     - Re-runs `assertDishSafeForUser` inside `placeOrder` (in case restaurant closed or user profile changed between preview and place).
     - Checks `cart.total > HIGH_VALUE_THRESHOLD_INR` (`2000`, defined in `server/guardrails.ts` line `3`) without `confirm_high_value: true` -> throws `HIGH_VALUE_CONFIRMATION_REQUIRED`.
     - Marks `used_at` and clears `cart_items` atomically inside a SQLite `BEGIN ... COMMIT` transaction.

---

### Q2: "How does your agent decide when to ask a clarifying question vs. when to act?"

**Short spoken answer:**
> *"We split the decision cleanly across three layers: prompt policy for conversational ambiguity, read-before-write inspection (`view_cart`), and hard transactional gates before `place_order`."*

**Point directly to `server/agent.ts` -> `buildSystemPrompt` (lines `276-298`) and tool loop (`508-568`):**
1. **When it acts directly:** When the user gives a clear, actionable search/cart intent (e.g., *"Veg lunch under ₹300 in Bengaluru"*), `runGenieAgent` lets Groq invoke `search_restaurants` / `get_menu` / `add_to_cart` / `preview_order` inside the 6-step tool loop.
2. **When it asks instead of guessing (`Rule 3` & `Rule 6`):**
   - If the request is underspecified (*"order something nice"*) or stateful with missing context (*"make it two"* on an empty cart), it checks `view_cart` first and asks **one concise clarifying question** rather than adding random items.
3. **When it ALWAYS stops and asks (`Rule 2`, `Rule 4`, `Rule 5`):**
   - **Diet/Allergen conflict:** Never silently substitutes or adds an unsafe item; explains the conflict and offers safe alternatives (`add_to_cart` also hard-blocks it in code via `assertDishSafeForUser` in `server/guardrails.ts` lines `60-84`).
   - **Checkout (`Rule 4`):** Must run `preview_order`, present items, restaurant, total in `₹`, and ETA, and wait for explicit user `"yes"` before `place_order`. Even if the model ignores `Rule 4`, `placeOrder` in `server/commerce.ts` enforces `confirmation_id`.
   - **High-value orders `> ₹2,000` (`Rule 5`):** Must warn explicitly and wait for a second confirmation before passing `confirm_high_value: true`.

---

### Q3: "Tell us about one real eval or production failure you hit, and what you changed."

Pick any of these verified fixes from building & testing this repo:

1. **Free-tier Groq `429` TPM limits + deprecated model IDs (biggest reliability win):**
   - **What happened:** Earlier runs hit HTTP `404` on retired/unavailable model IDs (`llama-3.3-70b-versatile` / `qwen/qwen3-32b`) and HTTP `429` token-per-minute bursts during multi-intent evals (the 25-intent live run stopped scaling after hitting rate limits).
   - **What we changed in `server/agent.ts`:**
     - Queried Groq's live model catalog and pinned `GROQ_MODEL_POOL` (`lines 16-20`) to verified active models: `['openai/gpt-oss-20b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-120b']`.
     - Shrunk `TOOL_DEFINITIONS` descriptions and added `compactForLlm` (`lines 176-260`) to cap LLM tool-result payloads (top 4 restaurants / 2 dishes on search; top 8 dishes on `get_menu`), plus capped chat history to the last 8 messages (`line 475`), cutting prompt tokens per turn sharply.
     - Built `callGroqWithFallback` (`lines 317-412`) with per-model health/rate-limit tracking (`x-ratelimit-remaining-tokens`), automatic cooldowns on `429`/`404`, and two passes with bounded `retry-after` backoff.

2. **Redundant double `search_restaurants` call on `"spicy"` queries:**
   - **What happened:** When testing *"spicy veg under 300"*, the LLM called `search_restaurants(query="spicy")`, which checked dish names literally for the substring `"spicy"` (returning 0 results) and forced a second retry call without `query`.
   - **What we changed in `server/commerce.ts` (`lines 130-137`):** Mapped natural-language spice words (`'spicy'`, `'hot'`, `'teekha'`) in `query` to `inferredMinSpice = 3` (and `'mild'`, `'light'`, `'less spicy'` to `inferredMaxSpice = 2`), turning a failing 2-call sequence into a single fast `~3ms` tool call.

3. **Render production TypeScript build failure (`NODE_ENV=production`):**
   - **What happened:** Render sets `NODE_ENV=production` during installs, causing `npm install` to omit `@types/*`, `typescript`, and Vite build dependencies during `npm run build`.
   - **What we changed in `render.yaml` (`line 6`):** Updated the build command to `npm install --include=dev && npm --prefix client install --include=dev && npm run build`.

---

## 4. Clean Architecture & Code Map (Quick Reference)

| Layer | File | Key Symbols & Responsibility |
| :--- | :--- | :--- |
| **Guardrails** | [guardrails.ts](file:///d:/hackathons/India%20AI%20open/server/guardrails.ts) | `HIGH_VALUE_THRESHOLD_INR` (`2000`), `isDishAllowedForDiet`, `findAllergenConflicts`, `assertDishSafeForUser`, `sanitizeUntrustedText` (prompt injection detection & stripping) |
| **Commerce Engine** | [commerce.ts](file:///d:/hackathons/India%20AI%20open/server/commerce.ts) | `searchRestaurants`, `getMenu`, `addToCart`, `viewCart`, `computeCartHash`, `previewOrder`, `placeOrder` (SQLite transactions + `startOrderSimulator`), `trackOrder`, `cancelOrder` |
| **Agent Loop** | [agent.ts](file:///d:/hackathons/India%20AI%20open/server/agent.ts) | `GROQ_MODEL_POOL`, `TOOL_DEFINITIONS`, `compactForLlm`, `buildSystemPrompt`, `callGroqWithFallback`, `runGenieAgent` |
| **MCP Server** | [mcp.ts](file:///d:/hackathons/India%20AI%20open/server/mcp.ts) | Stateless `StreamableHTTPServerTransport`, `extractBearerToken`, `handleMcpHttpRequest` (returns `401` on bad token, `405` on `GET`/`DELETE`, exposes 8 Zod-validated tools) |
| **HTTP API & SSE** | [index.ts](file:///d:/hackathons/India%20AI%20open/server/index.ts) | `requireAuth`, REST endpoints, `/mcp`, `/api/eval/token`, live SSE streams (`/api/agent/stream`, `/api/orders/stream`) |
| **MCP Debugger** | [verify-mcp.ts](file:///d:/hackathons/India%20AI%20open/scripts/verify-mcp.ts) | Automated live verification script run via `npm run verify:mcp` |
| **UI Trace & Chat** | [GenieChat.tsx](file:///d:/hackathons/India%20AI%20open/client/src/components/GenieChat.tsx) | Streaming chat client, expandable MCP tool-call trace pills, high-value & blocked badges |

---

## 5. Connecting External AI Clients to Your Live MCP Server

- **Endpoint:** `https://twiggy-genie-pv42.onrender.com/mcp`
- **Transport:** Streamable HTTP (`POST /mcp`)
- **Auth Header:** `Authorization: Bearer <your_token>` (get one in UI **MCP Inspector / Connect AI** or `POST /api/eval/token`)
