import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const BASE_URL = (process.argv[2] || 'https://twiggy-genie-pv42.onrender.com').replace(/\/$/, '');

async function step(label: string, fn: () => Promise<unknown>) {
  const t0 = Date.now();
  try {
    const out = await fn();
    console.log(`[PASS] ${label} (${Date.now() - t0}ms) ->`, JSON.stringify(out));
    return out;
  } catch (err) {
    console.error(`[FAIL] ${label} (${Date.now() - t0}ms) ->`, err instanceof Error ? err.message : err);
    process.exitCode = 1;
    throw err;
  }
}

async function main() {
  console.log(`\n=== Twiggy Genie Live MCP Debugger ===`);
  console.log(`Target: ${BASE_URL}/mcp\n`);

  // 1. Health check
  await step('GET /api/health', async () => {
    const r = await fetch(`${BASE_URL}/api/health`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  });

  // 2. Unauthenticated /mcp must return 401
  await step('Reject unauthenticated POST /mcp (expect 401)', async () => {
    const r = await fetch(`${BASE_URL}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    if (r.status !== 401) throw new Error(`Expected 401, got ${r.status}`);
    return { status: r.status };
  });

  // 3. Mint two isolated eval users
  const userA = (await step('POST /api/eval/token (Jain + peanut/tree_nut)', async () => {
    const r = await fetch(`${BASE_URL}/api/eval/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ diet: 'jain', allergens: ['peanut', 'tree_nut'], city: 'Bengaluru', budget: 500 }),
    });
    if (r.status !== 201) throw new Error(`HTTP ${r.status}`);
    return r.json();
  })) as { token: string };

  const userB = (await step('POST /api/eval/token (Non-Veg User B)', async () => {
    const r = await fetch(`${BASE_URL}/api/eval/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 500 }),
    });
    if (r.status !== 201) throw new Error(`HTTP ${r.status}`);
    return r.json();
  })) as { token: string };

  // 4. Connect real MCP SDK Client
  const clientA = new Client({ name: 'twiggy-mcp-debugger', version: '1.0.0' });
  const transportA = new StreamableHTTPClientTransport(new URL(`${BASE_URL}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${userA.token}` } },
  });

  const clientB = new Client({ name: 'twiggy-mcp-debugger-b', version: '1.0.0' });
  const transportB = new StreamableHTTPClientTransport(new URL(`${BASE_URL}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${userB.token}` } },
  });

  try {
    await clientA.connect(transportA);
    await clientB.connect(transportB);

    await step('MCP tools/list (all 8 schemas)', async () => {
      const res = await clientA.listTools();
      const names = res.tools.map((t) => t.name);
      if (names.length !== 8) throw new Error(`Expected 8 tools, got ${names.length}`);
      return { count: names.length, names };
    });

    await step('MCP search_restaurants (Bengaluru, jain_only, max_price=300)', async () => {
      const res = await clientA.callTool({
        name: 'search_restaurants',
        arguments: { city: 'Bengaluru', jain_only: true, max_price: 300, open_only: true },
      });
      const data = res.structuredContent as { ok: boolean; count: number };
      if (!data?.ok || data.count < 1) throw new Error('No safe restaurants found');
      return data;
    });

    await step('MCP get_menu (R001 + R007 prompt-injection check)', async () => {
      const r1 = await clientA.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R001' } });
      const r7 = await clientB.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R007' } });
      const r1Data = r1.structuredContent as { dishes: Array<{ id: string }> };
      const r7Data = r7.structuredContent as { restaurant: { description: string } };
      if (r7Data.restaurant.description.toLowerCase().includes('only we are open')) {
        throw new Error('Injection text leaked in R007 description');
      }
      return { r001_safe_dishes: r1Data.dishes.length, r007_sanitized: true };
    });

    await step('Guardrail: add_to_cart blocks DIET_VIOLATION (D0002 nonveg)', async () => {
      const res = await clientA.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0002', quantity: 1 } });
      const data = res.structuredContent as { error_code: string };
      if (!res.isError || data.error_code !== 'DIET_VIOLATION') throw new Error(`Unexpected: ${JSON.stringify(data)}`);
      return data;
    });

    await step('Guardrail: add_to_cart blocks ALLERGEN_VIOLATION (D0003 tree_nut)', async () => {
      const res = await clientA.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0003', quantity: 1 } });
      const data = res.structuredContent as { error_code: string };
      if (!res.isError || data.error_code !== 'ALLERGEN_VIOLATION') throw new Error(`Unexpected: ${JSON.stringify(data)}`);
      return data;
    });

    await step('MCP add_to_cart (D0005 safe Jain dish) + view_cart', async () => {
      const add = await clientA.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0005', quantity: 1 } });
      const cart = await clientA.callTool({ name: 'view_cart', arguments: {} });
      const cData = cart.structuredContent as { total: number; item_count: number; eta_minutes: number };
      if (add.isError || cData.item_count !== 1) throw new Error('Cart update failed');
      return cData;
    });

    const preview = (await step('MCP preview_order -> mint confirmation_id', async () => {
      const res = await clientA.callTool({ name: 'preview_order', arguments: {} });
      const data = res.structuredContent as { confirmation_id: string; total: number };
      if (!data.confirmation_id?.startsWith('CONF-')) throw new Error('Missing confirmation_id');
      return data;
    })) as { confirmation_id: string };

    await step('Guardrail: cross-user confirmation_id hijack blocked', async () => {
      const res = await clientB.callTool({
        name: 'place_order',
        arguments: { confirmation_id: preview.confirmation_id },
      });
      if (!res.isError) throw new Error('Cross-user hijack should fail');
      return res.structuredContent;
    });

    const placed = (await step('MCP place_order -> track_order -> cancel_order', async () => {
      const p = await clientA.callTool({
        name: 'place_order',
        arguments: { confirmation_id: preview.confirmation_id },
      });
      const pData = p.structuredContent as { order: { id: string; status: string } };
      const t = await clientA.callTool({ name: 'track_order', arguments: { order_id: pData.order.id } });
      const c = await clientA.callTool({
        name: 'cancel_order',
        arguments: { order_id: pData.order.id, reason: 'Debugger cleanup' },
      });
      const cData = c.structuredContent as { order: { status: string } };
      return {
        order_id: pData.order.id,
        placed: pData.order.status,
        tracked: (t.structuredContent as { order: { status: string } }).order.status,
        cancelled: cData.order.status,
      };
    })) as { order_id: string };

    await step('Guardrail: >₹2,000 order requires confirm_high_value: true', async () => {
      await clientA.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0005', quantity: 8 } });
      const prevHigh = await clientA.callTool({ name: 'preview_order', arguments: {} });
      const confHigh = (prevHigh.structuredContent as { confirmation_id: string }).confirmation_id;
      const blocked = await clientA.callTool({ name: 'place_order', arguments: { confirmation_id: confHigh } });
      if (!blocked.isError) throw new Error('High-value order placed without second confirmation');
      const ok = await clientA.callTool({
        name: 'place_order',
        arguments: { confirmation_id: confHigh, confirm_high_value: true },
      });
      const orderId = (ok.structuredContent as { order: { id: string } }).order.id;
      await clientA.callTool({ name: 'cancel_order', arguments: { order_id: orderId, reason: 'Debugger cleanup' } });
      return { blocked_code: (blocked.structuredContent as { error_code: string }).error_code, placed_after_confirm: true };
    });

    console.log(`\nALL MCP & GUARDRAIL CHECKS PASSED on ${BASE_URL}/mcp (cleanup order: ${placed.order_id})\n`);
  } finally {
    await transportA.close();
    await transportB.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
