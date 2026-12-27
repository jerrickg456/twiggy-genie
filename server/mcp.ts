import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { getUserByToken } from './auth.js';
import {
  addToCart,
  cancelOrder,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from './commerce.js';
import { GuardrailError } from './guardrails.js';
import type { UserProfile } from './types.js';

function toolOk(data: Record<string, unknown>) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
    structuredContent: data,
  };
}

function toolErr(err: unknown) {
  const code = err instanceof GuardrailError ? err.code : 'TOOL_ERROR';
  const message = err instanceof Error ? err.message : String(err);
  const details = err instanceof GuardrailError ? err.details : undefined;
  const payload = { ok: false, error_code: code, message, ...(details ? { details } : {}) };
  return {
    isError: true,
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

export function createTwiggyMcpServer(user: UserProfile): McpServer {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  });

  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants',
      description:
        'Search Twiggy restaurants and matching safe dishes filtered by city, cuisine, veg/Jain diet, price, rating, spice level, and delivery ETA.',
      inputSchema: {
        city: z.string().optional().describe('City name (defaults to authenticated user city)'),
        cuisine: z.string().optional().describe('Cuisine filter e.g. South Indian, Biryani, Chinese'),
        query: z.string().optional().describe('Keyword matching restaurant or dish name'),
        veg_only: z.boolean().optional().describe('Only vegetarian dishes'),
        jain_only: z.boolean().optional().describe('Only Jain-friendly dishes'),
        max_price: z.number().positive().optional().describe('Maximum dish price in INR'),
        min_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating'),
        max_eta_minutes: z.number().positive().optional().describe('Maximum delivery ETA in minutes'),
        min_spice: z.number().int().min(1).max(5).optional().describe('Minimum spice level (1-5)'),
        max_spice: z.number().int().min(1).max(5).optional().describe('Maximum spice level (1-5)'),
        open_only: z.boolean().optional().describe('Exclude closed restaurants'),
        limit: z.number().int().min(1).max(30).optional().describe('Max restaurants to return'),
      },
    },
    async (args) => {
      try {
        const res = searchRestaurants(user, args);
        return toolOk({ ok: true, ...res });
      } catch (err) {
        return toolErr(err);
      }
    },
  );

  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Get the menu of a restaurant by restaurant_id (e.g. R001), automatically annotated with ETA and user diet/allergen safety.',
      inputSchema: {
        restaurant_id: z.string().describe('Restaurant ID (e.g. R001)'),
        include_unsafe: z.boolean().optional().describe('Include dishes filtered by diet/allergens (annotated as unsafe)'),
        max_price: z.number().positive().optional().describe('Max dish price in INR'),
        max_eta_minutes: z.number().positive().optional().describe('Max delivery ETA in minutes'),
        min_spice: z.number().int().min(1).max(5).optional(),
        max_spice: z.number().int().min(1).max(5).optional(),
        query: z.string().optional().describe('Filter dishes by name'),
      },
    },
    async (args) => {
      try {
        const res = getMenu(user, args.restaurant_id, args);
        return toolOk({ ok: true, ...res });
      } catch (err) {
        return toolErr(err);
      }
    },
  );

  server.registerTool(
    'add_to_cart',
    {
      title: 'Add Dish to Cart',
      description:
        'Add a dish by dish_id (e.g. D0001) to the user cart. Enforces diet, allergen, and open-restaurant guardrails in code.',
      inputSchema: {
        dish_id: z.string().describe('Dish ID (e.g. D0001)'),
        quantity: z.number().int().min(1).max(50).default(1).describe('Quantity to add'),
        replace_cart: z.boolean().optional().describe('Clear existing items if switching restaurants'),
      },
    },
    async (args) => {
      try {
        const res = addToCart(user, args.dish_id, args.quantity ?? 1, args.replace_cart ?? false);
        return toolOk({ ok: true, ...res });
      } catch (err) {
        return toolErr(err);
      }
    },
  );

  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description: 'View the authenticated user current cart items, total in INR, delivery ETA, and budget warnings.',
      inputSchema: {},
    },
    async () => {
      try {
        const res = viewCart(user);
        return toolOk({ ok: true, ...res });
      } catch (err) {
        return toolErr(err);
      }
    },
  );

  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order',
      description:
        'Validate cart items and generate a time-limited confirmation_id required by place_order.',
      inputSchema: {
        delivery_address: z.string().optional().describe('Optional delivery address override'),
      },
    },
    async (args) => {
      try {
        const res = previewOrder(user, args.delivery_address);
        return toolOk({ ok: true, ...res });
      } catch (err) {
        return toolErr(err);
      }
    },
  );

  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description:
        'Place an order using a valid, unexpired confirmation_id from preview_order. Orders above ₹2,000 also require confirm_high_value: true.',
      inputSchema: {
        confirmation_id: z.string().describe('Confirmation ID returned by preview_order'),
        confirm_high_value: z
          .boolean()
          .optional()
          .describe('Explicit second confirmation required when order total exceeds ₹2,000'),
        delivery_address: z.string().optional().describe('Must match address used during preview_order if overridden'),
      },
    },
    async (args) => {
      try {
        const order = placeOrder(user, args.confirmation_id, {
          confirm_high_value: args.confirm_high_value,
          delivery_address: args.delivery_address,
        });
        return toolOk({ ok: true, order });
      } catch (err) {
        return toolErr(err);
      }
    },
  );

  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description: 'Track live status (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED) of an order.',
      inputSchema: {
        order_id: z.string().optional().describe('Order ID (defaults to most recent order)'),
      },
    },
    async (args) => {
      try {
        const order = trackOrder(user, args.order_id);
        return toolOk({ ok: true, order });
      } catch (err) {
        return toolErr(err);
      }
    },
  );

  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description: 'Cancel an active order if it has not yet gone out for delivery.',
      inputSchema: {
        order_id: z.string().describe('Order ID to cancel'),
        reason: z.string().optional().describe('Optional cancellation reason'),
      },
    },
    async (args) => {
      try {
        const order = cancelOrder(user, args.order_id, args.reason);
        return toolOk({ ok: true, order });
      } catch (err) {
        return toolErr(err);
      }
    },
  );

  return server;
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.toLowerCase().startsWith('bearer ')) return null;
  return auth.slice(7).trim();
}

export async function handleMcpHttpRequest(req: Request, res: Response): Promise<void> {
  const token = extractBearerToken(req);
  const user = token ? getUserByToken(token) : null;

  if (!user) {
    res.status(401).json({
      jsonrpc: '2.0',
      error: {
        code: -32001,
        message: 'Unauthorized: valid Bearer token required. Obtain one via POST /api/eval/token or /api/auth/login.',
      },
      id: null,
    });
    return;
  }

  if (req.method === 'GET' || req.method === 'DELETE') {
    // Stateless Streamable HTTP transport: advertise SSE/session cleanly if probed
    res.status(405).set('Allow', 'POST').json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Stateless Streamable HTTP MCP endpoint: send JSON-RPC POST requests to /mcp.' },
      id: null,
    });
    return;
  }

  const server = createTwiggyMcpServer(user);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on('close', () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: err instanceof Error ? err.message : 'Internal MCP error' },
        id: null,
      });
    }
  }
}
