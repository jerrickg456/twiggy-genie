import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import cors from 'cors';
import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  clearChatHistory,
  getChatHistory,
  getGroqPoolStatus,
  GROQ_MODEL_POOL,
  runGenieAgent,
} from './agent.js';
import {
  createEvalUserAndToken,
  getUserByToken,
  loginUser,
  signupUser,
  updateUserProfile,
} from './auth.js';
import {
  addToCart,
  cancelOrder,
  clearCart,
  getMenu,
  getUserOrderMemory,
  listOrders,
  orderEvents,
  placeOrder,
  previewOrder,
  searchRestaurants,
  setCartQuantity,
  trackOrder,
  viewCart,
} from './commerce.js';
import './db.js';
import {
  addItemToGroupOrder,
  createGroupOrder,
  getGroupOrder,
  importGroupOrderToHostCart,
} from './groupOrders.js';
import { GuardrailError } from './guardrails.js';
import { extractBearerToken, handleMcpHttpRequest } from './mcp.js';
import type { OrderRecord, UserProfile } from './types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = fs.existsSync(path.resolve(__dirname, '..', 'twiggy_genie_v1'))
  ? path.resolve(__dirname, '..')
  : path.resolve(__dirname, '..', '..');

declare global {
  namespace Express {
    interface Request {
      user?: UserProfile;
    }
  }
}

const app = express();
app.use(
  cors({
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()) : true,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'mcp-session-id', 'mcp-protocol-version'],
    exposedHeaders: ['mcp-session-id', 'Mcp-Session-Id'],
  }),
);
app.use(express.json({ limit: '6mb' }));

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token =
    extractBearerToken(req) ||
    (typeof req.query.token === 'string' ? req.query.token : null);
  const user = token ? getUserByToken(token) : null;
  if (!user) {
    res.status(401).json({ error: 'Unauthorized', message: 'Valid Bearer token required.' });
    return;
  }
  req.user = user;
  next();
}

function sendError(res: Response, err: unknown): void {
  if (err instanceof GuardrailError) {
    const status =
      err.code === 'NOT_FOUND'
        ? 404
        : err.code === 'RESTAURANT_CLOSED' || err.code === 'ALLERGEN_VIOLATION' || err.code === 'DIET_VIOLATION'
          ? 422
          : 400;
    res.status(status).json({ error: err.code, message: err.message, details: err.details });
    return;
  }
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  res.status(400).json({ error: 'BAD_REQUEST', message });
}

// Health & system info
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'twiggy-genie',
    models: GROQ_MODEL_POOL,
    pool_status: getGroqPoolStatus(),
  });
});

// REQUIRED CONTRACT: POST /api/eval/token
app.post('/api/eval/token', (req, res) => {
  try {
    const { diet, allergens, city, budget, address, name } = req.body || {};
    const { user, token } = createEvalUserAndToken({ diet, allergens, city, budget, address, name });
    res.status(201).json({ token, user });
  } catch (err) {
    sendError(res, err);
  }
});

// M1: Auth & Profile
app.post('/api/auth/signup', (req, res) => {
  try {
    const { email, password, name, address, city, diet, allergens, budget } = req.body || {};
    if (!email || !password) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Email and password are required.' });
      return;
    }
    const result = signupUser({ email, password, name: name || 'Twiggy User', address, city, diet, allergens, budget });
    res.status(201).json(result);
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Email and password are required.' });
      return;
    }
    const result = loginUser(email, password);
    res.json(result);
  } catch (err) {
    res.status(401).json({ error: 'INVALID_CREDENTIALS', message: err instanceof Error ? err.message : 'Login failed' });
  }
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({
    user: req.user,
    memory: getUserOrderMemory(req.user!.id),
  });
});

app.put('/api/profile', requireAuth, (req, res) => {
  try {
    const updated = updateUserProfile(req.user!.id, req.body || {});
    res.json({ user: updated });
  } catch (err) {
    sendError(res, err);
  }
});

// M2: Commerce API
app.get('/api/restaurants', requireAuth, (req, res) => {
  try {
    const q = req.query;
    const result = searchRestaurants(req.user!, {
      city: typeof q.city === 'string' ? q.city : undefined,
      cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
      query: typeof q.query === 'string' ? q.query : undefined,
      veg_only: q.veg_only === 'true',
      jain_only: q.jain_only === 'true',
      max_price: q.max_price ? Number(q.max_price) : undefined,
      min_rating: q.min_rating ? Number(q.min_rating) : undefined,
      max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
      min_spice: q.min_spice ? Number(q.min_spice) : undefined,
      max_spice: q.max_spice ? Number(q.max_spice) : undefined,
      open_only: q.open_only === 'true',
      limit: q.limit ? Number(q.limit) : 24,
    });
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/restaurants/:id/menu', requireAuth, (req, res) => {
  try {
    const q = req.query;
    const result = getMenu(req.user!, String(req.params.id), {
      include_unsafe: q.include_unsafe === 'true',
      max_price: q.max_price ? Number(q.max_price) : undefined,
      max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
      query: typeof q.query === 'string' ? q.query : undefined,
    });
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/cart', requireAuth, (req, res) => {
  res.json(viewCart(req.user!));
});

app.post('/api/cart', requireAuth, (req, res) => {
  try {
    const { dish_id, quantity, replace_cart } = req.body || {};
    const result = addToCart(req.user!, String(dish_id), Number(quantity ?? 1), Boolean(replace_cart));
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

app.patch('/api/cart/:dishId', requireAuth, (req, res) => {
  try {
    const { quantity } = req.body || {};
    const cart = setCartQuantity(req.user!, String(req.params.dishId), Number(quantity));
    res.json(cart);
  } catch (err) {
    sendError(res, err);
  }
});

app.delete('/api/cart', requireAuth, (req, res) => {
  clearCart(req.user!.id);
  res.json(viewCart(req.user!));
});

app.post('/api/orders/preview', requireAuth, (req, res) => {
  try {
    const preview = previewOrder(req.user!, req.body?.delivery_address);
    res.json(preview);
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/orders', requireAuth, (req, res) => {
  try {
    const { confirmation_id, confirm_high_value, delivery_address } = req.body || {};
    const order = placeOrder(req.user!, String(confirmation_id || ''), {
      confirm_high_value: Boolean(confirm_high_value),
      delivery_address,
    });
    res.status(201).json({ order });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/orders', requireAuth, (req, res) => {
  res.json({ orders: listOrders(req.user!.id) });
});

// G3: Live order tracking SSE stream (pushed in real time)
app.get('/api/orders/stream', requireAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const userId = req.user!.id;
  const onUpdate = (order: OrderRecord) => {
    res.write(`event: order_update\ndata: ${JSON.stringify(order)}\n\n`);
  };

  orderEvents.on(`user:${userId}`, onUpdate);
  const keepAlive = setInterval(() => {
    res.write(': ping\n\n');
  }, 15000);

  req.on('close', () => {
    clearInterval(keepAlive);
    orderEvents.off(`user:${userId}`, onUpdate);
  });
});

app.get('/api/orders/:id', requireAuth, (req, res) => {
  try {
    const order = trackOrder(req.user!, String(req.params.id));
    res.json({ order });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/orders/:id/cancel', requireAuth, (req, res) => {
  try {
    const order = cancelOrder(req.user!, String(req.params.id), req.body?.reason);
    res.json({ order });
  } catch (err) {
    sendError(res, err);
  }
});

// M3: Streamable HTTP MCP endpoint at /mcp
app.all('/mcp', handleMcpHttpRequest);

// M4 + G1: Genie Agent chat (SSE streaming or JSON)
app.get('/api/agent/history', requireAuth, (req, res) => {
  const sessionId = typeof req.query.session_id === 'string' ? req.query.session_id : 'default';
  res.json({ messages: getChatHistory(req.user!.id, sessionId) });
});

app.delete('/api/agent/history', requireAuth, (req, res) => {
  const sessionId = typeof req.query.session_id === 'string' ? req.query.session_id : 'default';
  clearChatHistory(req.user!.id, sessionId);
  res.json({ ok: true });
});

app.post('/api/agent/chat', requireAuth, async (req, res) => {
  const { message, session_id, stream } = req.body || {};

  if (!message || typeof message !== 'string') {
    res.status(400).json({ error: 'VALIDATION_ERROR', message: 'message string is required.' });
    return;
  }

  if (stream) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const writeEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const result = await runGenieAgent(req.user!, message, {
        sessionId: session_id || 'default',
        callbacks: {
          onToolStart: (tool) => writeEvent('tool_start', tool),
          onToolEnd: (tool) => writeEvent('tool_end', tool),
          onTextChunk: (chunk) => writeEvent('text_delta', { chunk }),
        },
      });
      writeEvent('done', {
        ...result,
        cart: viewCart(req.user!),
      });
      res.end();
    } catch (err) {
      writeEvent('error', {
        error: err instanceof GuardrailError ? err.code : 'AGENT_ERROR',
        message: err instanceof Error ? err.message : String(err),
      });
      res.end();
    }
    return;
  }

  try {
    const result = await runGenieAgent(req.user!, message, {
      sessionId: session_id || 'default',
    });
    res.json({ ...result, cart: viewCart(req.user!) });
  } catch (err) {
    sendError(res, err);
  }
});

// Bonus: Voice transcription via Groq Whisper-large-v3-turbo (accepts base64 audio)
app.post('/api/voice/transcribe', requireAuth, async (req, res) => {
  try {
    const { audio_base64, mime_type } = req.body || {};
    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey || apiKey === 'your_groq_api_key_here') {
      res.status(400).json({ error: 'MISSING_API_KEY', message: 'Groq API key required for Whisper transcription.' });
      return;
    }
    if (!audio_base64 || typeof audio_base64 !== 'string') {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'audio_base64 is required.' });
      return;
    }
    const buffer = Buffer.from(audio_base64, 'base64');
    const ext = mime_type?.includes('mp4') ? 'm4a' : mime_type?.includes('wav') ? 'wav' : 'webm';
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mime_type || 'audio/webm' }), `voice.${ext}`);
    form.append('model', 'whisper-large-v3-turbo');
    form.append('prompt', 'Indian food order in English or Hinglish: biryani, dosa, paneer, jain, spicy, rupees.');

    const resp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    if (!resp.ok) {
      const txt = await resp.text();
      res.status(resp.status).json({ error: 'WHISPER_ERROR', message: txt });
      return;
    }
    const data = (await resp.json()) as { text?: string };
    res.json({ text: data.text || '' });
  } catch (err) {
    sendError(res, err);
  }
});

// Bonus: Shared Group Orders
app.post('/api/group-orders', requireAuth, (req, res) => {
  try {
    const grp = createGroupOrder(req.user!, req.body?.restaurant_id);
    res.status(201).json({ group: grp });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/group-orders/:code', (req, res) => {
  try {
    const grp = getGroupOrder(String(req.params.code));
    res.json({ group: grp });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/group-orders/:code/items', (req, res) => {
  try {
    const { participant_name, dish_id, quantity } = req.body || {};
    const grp = addItemToGroupOrder(String(req.params.code), String(participant_name || 'Friend'), String(dish_id), Number(quantity ?? 1));
    res.json({ group: grp });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/group-orders/:code/import', requireAuth, (req, res) => {
  try {
    const result = importGroupOrderToHostCart(req.user!, String(req.params.code));
    res.json({ ...result, cart: viewCart(req.user!) });
  } catch (err) {
    sendError(res, err);
  }
});

// Serve built client SPA in production
const clientDist = path.join(ROOT_DIR, 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/^\/(?!api|mcp).*/, (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

const PORT = Number(process.env.PORT || 3001);
const isDirectEntry =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();

if (isDirectEntry && process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`Twiggy Genie server running at http://localhost:${PORT}`);
    console.log(`Streamable HTTP MCP endpoint: http://localhost:${PORT}/mcp`);
  });
}

export { app };
