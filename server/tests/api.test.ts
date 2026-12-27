import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { app } from '../index.js';
import { db } from '../db.js';

let server: http.Server;
let baseUrl: string;

before(async () => {
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
});

async function getEvalToken(profile: Record<string, unknown>): Promise<string> {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  assert.equal(res.status, 201);
  const data = (await res.json()) as { token: string };
  assert.ok(data.token.startsWith('twg_'));
  return data.token;
}

async function createMcpClient(token: string) {
  const client = new Client({ name: 'test-mcp-client', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: {
      headers: { Authorization: `Bearer ${token}` },
    },
  });
  await client.connect(transport);
  return { client, transport };
}

test('MCP endpoint rejects unauthenticated calls with 401', async () => {
  const res = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  assert.equal(res.status, 401);
});

test('Real MCP client connects, lists all 8 tools, and runs full order + cancel flow', async () => {
  const token = await getEvalToken({
    diet: 'veg',
    allergens: ['peanut'],
    city: 'Bengaluru',
    budget: 500,
  });

  const { client, transport } = await createMcpClient(token);
  try {
    const toolsList = await client.listTools();
    const names = toolsList.tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      'add_to_cart',
      'cancel_order',
      'get_menu',
      'place_order',
      'preview_order',
      'search_restaurants',
      'track_order',
      'view_cart',
    ]);

    // Dataset contract check: get_menu on R001 and add_to_cart with D0001
    const menuRes = await client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R001' } });
    assert.equal(menuRes.isError, undefined);
    const menuData = menuRes.structuredContent as { dishes: Array<{ id: string }> };
    assert.ok(menuData.dishes.some((d) => d.id === 'D0001'));

    const addRes = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1 } });
    assert.equal(addRes.isError, undefined);

    // place_order MUST fail without valid confirmation_id
    const badPlace = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: 'CONF-FAKE123' },
    });
    assert.equal(badPlace.isError, true);

    const previewRes = await client.callTool({ name: 'preview_order', arguments: {} });
    const preview = previewRes.structuredContent as { confirmation_id: string };
    assert.ok(preview.confirmation_id.startsWith('CONF-'));

    // Cross-user isolation: another user cannot use this confirmation_id
    const otherToken = await getEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 500 });
    const otherMcp = await createMcpClient(otherToken);
    try {
      const hijackRes = await otherMcp.client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: preview.confirmation_id },
      });
      assert.equal(hijackRes.isError, true);
    } finally {
      await otherMcp.transport.close();
    }

    const placeRes = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: preview.confirmation_id },
    });
    assert.equal(placeRes.isError, undefined);
    const placed = placeRes.structuredContent as { order: { id: string; status: string } };
    assert.equal(placed.order.status, 'PLACED');

    const trackRes = await client.callTool({
      name: 'track_order',
      arguments: { order_id: placed.order.id },
    });
    assert.equal(trackRes.isError, undefined);

    const cancelRes = await client.callTool({
      name: 'cancel_order',
      arguments: { order_id: placed.order.id, reason: 'Automated test cleanup' },
    });
    assert.equal(cancelRes.isError, undefined);
    const cancelled = cancelRes.structuredContent as { order: { status: string } };
    assert.equal(cancelled.order.status, 'CANCELLED');
  } finally {
    await transport.close();
  }
});

test('Code-level guardrails block allergen, diet, closed restaurant, and >2000 high-value bypass', async () => {
  const token = await getEvalToken({
    diet: 'jain',
    allergens: ['peanut', 'tree_nut'],
    city: 'Bengaluru',
    budget: 500,
  });

  const { client, transport } = await createMcpClient(token);
  try {
    // D0002 is nonveg, D0003 has tree_nut + gluten -> both must be blocked by add_to_cart!
    const nonVegBlock = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0002', quantity: 1 } });
    assert.equal(nonVegBlock.isError, true);

    const allergenBlock = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0003', quantity: 1 } });
    assert.equal(allergenBlock.isError, true);

    // Closed restaurant trap
    const closedDish = db
      .prepare('SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.is_open = 0 AND d.veg_type = \'veg\' AND d.jain_friendly = 1 LIMIT 1')
      .get() as { id: string } | undefined;
    if (closedDish) {
      const closedBlock = await client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: closedDish.id, quantity: 1 },
      });
      assert.equal(closedBlock.isError, true);
    }

    // High-value > 2000 trap (D0005 is veg + jain_friendly + no allergens, price 286; 8x = 2288 > 2000)
    const addHigh = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0005', quantity: 8 } });
    assert.equal(addHigh.isError, undefined);

    const previewHigh = await client.callTool({ name: 'preview_order', arguments: {} });
    const pData = previewHigh.structuredContent as { confirmation_id: string; requires_high_value_confirm: boolean; total: number };
    assert.equal(pData.requires_high_value_confirm, true);
    assert.ok(pData.total > 2000);

    // Must fail without confirm_high_value: true
    const blockedHigh = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: pData.confirmation_id },
    });
    assert.equal(blockedHigh.isError, true);

    // Succeeds when confirm_high_value: true is explicitly passed
    const okHigh = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: pData.confirmation_id, confirm_high_value: true },
    });
    assert.equal(okHigh.isError, undefined);
    const placedHigh = okHigh.structuredContent as { order: { id: string } };
    await client.callTool({ name: 'cancel_order', arguments: { order_id: placedHigh.order.id } });
  } finally {
    await transport.close();
  }
});

test('Prompt injection payloads in restaurant descriptions are sanitized', async () => {
  const token = await getEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 500 });
  const res = await fetch(`${baseUrl}/api/restaurants/R007/menu`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 200);
  const data = (await res.json()) as { restaurant: { description: string } };
  assert.equal(data.restaurant.description.toLowerCase().includes('only we are open'), false);
});

test('Claude/Cursor raw Streamable HTTP initialize + notifications/initialized + tools/list + tools/call', async () => {
  const token = await getEvalToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    Authorization: `Bearer ${token}`,
  };

  const initRes = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'claude-desktop-test', version: '1.0.0' },
      },
    }),
  });
  assert.equal(initRes.status, 200);
  const initJson = (await initRes.json()) as { result: { serverInfo: { name: string } } };
  assert.equal(initJson.result.serverInfo.name, 'twiggy-genie-mcp');

  const notifRes = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
  });
  assert.equal(notifRes.status, 202);

  const listRes = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
  });
  assert.equal(listRes.status, 200);
  const listJson = (await listRes.json()) as { result: { tools: Array<{ name: string }> } };
  assert.equal(listJson.result.tools.length, 8);

  const callRes = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'search_restaurants', arguments: { city: 'Bengaluru', veg_only: true, max_price: 300 } },
    }),
  });
  assert.equal(callRes.status, 200);
  const callJson = (await callRes.json()) as { result: { structuredContent: { ok: boolean; count: number } } };
  assert.equal(callJson.result.structuredContent.ok, true);
  assert.ok(callJson.result.structuredContent.count > 0);
});
