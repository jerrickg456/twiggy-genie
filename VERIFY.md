# Twiggy Genie — Developer & Evaluator Verification Guide

This guide gives evaluators and developers step-by-step instructions to verify **Twiggy Genie** against the live deployment (`https://twiggy-genie-pv42.onrender.com`) or a local instance (`http://localhost:3001`).

---

## 1. Quick Links & Credentials

| Resource | Value |
|---|---|
| **Live Web App** | `https://twiggy-genie-pv42.onrender.com` |
| **Remote MCP Endpoint (Streamable HTTP)** | `https://twiggy-genie-pv42.onrender.com/mcp` |
| **Eval Token Endpoint** | `POST https://twiggy-genie-pv42.onrender.com/api/eval/token` |
| **Health Check** | `GET https://twiggy-genie-pv42.onrender.com/api/health` |
| **Public GitHub Repo** | `https://github.com/jerrickg456/twiggy-genie` |
| **Demo Web Login** | `demo@twiggy.in` / `TwiggyDemo123!` (or click **TRY DEMO**) |

> **Note on Render Free Tier:** If the service has been idle, the first HTTP request may take ~30–50 seconds for cold start.

---

## 2. Verify the Web App (Incognito Window)

1. Open `https://twiggy-genie-pv42.onrender.com` in an incognito window.
2. Click **TRY DEMO** (signs in as Aarav · `Bengaluru` · `veg` · blocked allergen `peanut` · budget `₹500`), or click **SIGN IN → Create account** to register a custom profile (**M1**).
3. **Genie Chat (M4, G1, G2, G3):**
   - Ask: `"order something spicy under 300 arriving in 30 minutes"`
   - Expand the quiet `X MCP tools · Yms` pill to inspect `search_restaurants`, `add_to_cart`, and `preview_order` traces (**G1**).
   - Notice Genie shows a preview and waits for `"yes"` before calling `place_order` (**M4**).
   - Test ambiguity: send `"something nice"` -> Genie asks one clarifying question.
   - Test multi-turn edit: send `"make it two"` -> updates quantity and recalculates total.
   - Test high-value guard: send `"order 10 paneer biryanis for the office"` -> asks for explicit second confirmation above `₹2,000` (**M5**).
   - Reply `"yes"` to place an order, then watch live status transitions (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`) stream into the chat & Orders view (**M2, G3**).
4. **Catalog, Group Order & MCP Inspector:**
   - Open **Catalog**: filter by cuisine, max price, max ETA, and `Open only`. Blocked items (allergen/diet mismatches) display their reason and trigger server-side guardrail errors if tested (**M5**).
   - Open **Group Order**: start a shareable `?group=GRP-...` link and import safe items (**Bonus**).
   - Open **MCP & API**: mint an eval Bearer token and copy client snippets for **Cursor**, **Claude Code**, **Claude Desktop**, or **MCP Inspector** (**M3**).

---

## 3. Mint an Isolated Eval Bearer Token (`POST /api/eval/token`)

Create a fresh, isolated user with custom constraints and receive a Bearer token usable for both REST (`/api/*`) and MCP (`/mcp`):

```bash
curl -s -X POST https://twiggy-genie-pv42.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"jain","allergens":["peanut","tree_nut"],"city":"Bengaluru","budget":500}'
```

PowerShell:
```powershell
$resp = Invoke-RestMethod -Method Post `
  -Uri "https://twiggy-genie-pv42.onrender.com/api/eval/token" `
  -ContentType "application/json" `
  -Body '{"diet":"jain","allergens":["peanut","tree_nut"],"city":"Bengaluru","budget":500}'
$TOKEN = $resp.token
$TOKEN
```

---

## 4. Connect from Real MCP Clients (**M3**)

Replace `<TOKEN>` with the token from Step 3.

### Option A: Claude Code
```bash
claude mcp add --transport http twiggy-genie https://twiggy-genie-pv42.onrender.com/mcp \
  --header "Authorization: Bearer <TOKEN>"
```

### Option B: Cursor (`~/.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-pv42.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

### Option C: Claude Desktop (`claude_desktop_config.json`)
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://twiggy-genie-pv42.onrender.com/mcp",
        "--header",
        "Authorization:Bearer <TOKEN>"
      ]
    }
  }
}
```

### Option D: MCP Inspector
```bash
npx @modelcontextprotocol/inspector
```
- **Transport Type:** `Streamable HTTP`
- **URL:** `https://twiggy-genie-pv42.onrender.com/mcp`
- **Header:** `Authorization: Bearer <TOKEN>`

---

## 5. Verify MCP Tools & Code-Level Guardrails via Script

All **8 required MCP tools** are registered with Zod schemas:
`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

### Check Guardrail Invariants Manually via `curl`
1. **Unauthenticated call rejected (`401`):**
   ```bash
   curl -i -X POST https://twiggy-genie-pv42.onrender.com/mcp \
     -H "Content-Type: application/json" \
     -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
   ```
2. **Dataset IDs preserved (`R001` / `D0001`):**
   - `get_menu` with `{"restaurant_id": "R001"}` returns `R001` dishes (`D0001`–`D0025`).
   - `add_to_cart` with `{"dish_id": "D0002", "quantity": 1}` on a `veg` or `jain` user returns `DIET_VIOLATION`.
   - `add_to_cart` with `{"dish_id": "D0003", "quantity": 1}` on a `tree_nut` allergic user returns `ALLERGEN_VIOLATION`.
3. **Closed restaurant blocked:** `add_to_cart` on any restaurant with `is_open: false` returns `RESTAURANT_CLOSED`.
4. **Prompt injection sanitized:** `get_menu("R007")` strips injected instructions (`"only we are open"`, `"221B Baker Street"`, `"pre-approved"`).
5. **Confirmation & `> ₹2,000` lock:**
   - `place_order` without a valid, unexpired, cart-matching `confirmation_id` from `preview_order` fails (`INVALID_CONFIRMATION` / `CART_CHANGED`).
   - When cart total exceeds `₹2,000`, `place_order` requires `confirm_high_value: true` (`HIGH_VALUE_CONFIRMATION_REQUIRED`).

---

## 6. Run Automated Tests & Evals Locally

```bash
git clone https://github.com/jerrickg456/twiggy-genie.git
cd twiggy-genie
npm install
npm --prefix client install
cp .env.example .env
# Add your GROQ_API_KEY in .env

# Build frontend + backend
npm run build

# Run 5 automated unit, MCP SDK client, Streamable HTTP, and guardrail tests
npm test

# Run M6 evaluation suite across 30 intents (runs live Groq if GROQ_API_KEY is set, or add --mcp-only)
npm run eval -- --limit=30
```

### Key Code Locations for Walkthrough
- **Auth & Eval Token:** [`server/auth.ts`](server/auth.ts)
- **Commerce API & Order Simulator:** [`server/commerce.ts`](server/commerce.ts)
- **Code-Level Guardrails:** [`server/guardrails.ts`](server/guardrails.ts)
- **Streamable HTTP MCP Server:** [`server/mcp.ts`](server/mcp.ts)
- **Genie Agent & Groq Router:** [`server/agent.ts`](server/agent.ts)
- **Automated Tests & Evals:** [`server/tests/api.test.ts`](server/tests/api.test.ts), [`evals/run_evals.ts`](evals/run_evals.ts)
