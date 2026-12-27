import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import type { DatabaseSync } from 'node:sqlite';
import {
  AddToCartInputSchema,
  ChatMessageSchema,
  PreviewOrderInputSchema,
  PlaceOrderInputSchema,
  UserProfile,
} from '@twiggy/shared';
import { config, resolveActiveLlm } from './config.js';
import { getDb } from './db.js';
import { AppError } from './errors.js';
import { handleMcpRequest } from './mcpServer.js';
import {
  createEvalToken,
  issueApiToken,
  login,
  resolveBearerToken,
  revokeToken,
  signup,
  updateProfile,
} from './services/authService.js';
import {
  addToCart,
  clearCart,
  getCart,
  removeCartItem,
  updateCartItemQty,
} from './services/cartService.js';
import { getMenu, searchRestaurants } from './services/catalogService.js';
import { runGenieAgentTurn } from './services/genieAgent.js';
import {
  advanceOrderLifecycle,
  cancelOrder,
  getOrder,
  getUsualOrderSuggestion,
  listOrders,
  orderEmitter,
  placeOrder,
  previewOrder,
} from './services/orderService.js';

interface AuthedRequest extends Request {
  user?: UserProfile;
  rawToken?: string;
}

function getTimeOfDaySuggestions(diet: string): {
  greeting: string;
  slot: string;
  chips: string[];
} {
  // Compute IST hour (UTC + 5:30)
  const istNow = new Date(Date.now() + 5.5 * 3600 * 1000);
  const hour = istNow.getUTCHours();
  const isJain = diet === 'jain';

  if (hour >= 5 && hour < 11) {
    return {
      greeting: 'Good morning! Ready for breakfast?',
      slot: 'Breakfast',
      chips: [
        isJain ? 'Light Jain breakfast under ₹300' : 'South Indian breakfast under ₹300',
        'Something spicy under ₹300 in 30 minutes',
        'Crispy dosa under ₹250',
      ],
    };
  }
  if (hour >= 11 && hour < 16) {
    return {
      greeting: 'Lunchtime cravings? Let Genie pick fast & safe.',
      slot: 'Lunch',
      chips: [
        isJain ? 'Get me a light Jain lunch' : 'Spicy lunch under ₹350 in 30 minutes',
        'Healthy lunch bowl under ₹400',
        'Kuch teekha 350 ke andar chahiye',
      ],
    };
  }
  if (hour >= 16 && hour < 19) {
    return {
      greeting: 'Evening snack o’clock!',
      slot: 'Evening Snacks',
      chips: [
        'Street food snack under ₹250',
        'Dessert under ₹180',
        'Something spicy and fast in 30 minutes',
      ],
    };
  }
  if (hour >= 19 && hour < 23) {
    return {
      greeting: 'Dinner sorted in seconds.',
      slot: 'Dinner',
      chips: [
        diet === 'nonveg' ? 'Chicken biryani for two' : 'Spicy dinner under ₹350 in 30 minutes',
        isJain ? 'Jain dinner under ₹400' : 'North Indian dinner under ₹400',
        'Something nice',
      ],
    };
  }
  return {
    greeting: 'Late-night hunger? Let’s find an open kitchen.',
    slot: 'Late Night',
    chips: [
      'Something spicy under ₹300 in 30 minutes',
      'Quick dessert under ₹200',
      'Biryani under ₹400',
    ],
  };
}

export function createApp(db: DatabaseSync = getDb()) {
  const app = express();
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (config.allowedOrigins.includes('*')) return cb(null, true);
        const norm = origin.replace(/\/$/, '').toLowerCase();
        const ok = config.allowedOrigins.some(
          (a) => a.replace(/\/$/, '').toLowerCase() === norm
        );
        return cb(null, ok);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  const requireAuth = (req: AuthedRequest, _res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization ?? '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim() || (typeof req.query.token === 'string' ? req.query.token.trim() : '');
    const user = token ? resolveBearerToken(db, token) : null;
    if (!user) {
      return next(new AppError('UNAUTHORIZED', 'Missing or invalid Bearer token.', 401));
    }
    req.user = user;
    req.rawToken = token;
    next();
  };

  // === Health & Meta ===
  app.get('/api/health', (_req, res) => {
    const llm = resolveActiveLlm();
    const restaurantCount = (db.prepare('SELECT COUNT(*) AS c FROM restaurants').get() as { c: number }).c;
    const dishCount = (db.prepare('SELECT COUNT(*) AS c FROM dishes').get() as { c: number }).c;
    res.json({
      ok: true,
      service: 'twiggy-genie-api',
      restaurants: restaurantCount,
      dishes: dishCount,
      simSpeed: config.simSpeed,
      llm: { provider: llm.provider, model: llm.model },
    });
  });

  // === Required Automated Grading Contract ===
  app.post('/api/eval/token', (req, res, next) => {
    try {
      const { token, user } = createEvalToken(db, req.body);
      res.status(201).json({
        token,
        userId: user.id,
        profile: {
          diet: user.diet,
          allergens: user.allergens,
          city: user.city,
          budget: user.defaultBudget,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // === Auth & Profile (M1) ===
  app.post('/api/auth/signup', (req, res, next) => {
    try {
      const result = signup(db, req.body);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/login', (req, res, next) => {
    try {
      const result = login(db, req.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.rawToken) revokeToken(db, req.rawToken);
    res.json({ ok: true });
  });

  app.post('/api/auth/token', requireAuth, (req: AuthedRequest, res) => {
    const label = typeof req.body?.label === 'string' ? req.body.label.slice(0, 60) : 'mcp-client';
    const token = issueApiToken(db, req.user!.id, { label, ttlHours: 24 * 30 });
    res.status(201).json({ token, label });
  });

  app.get('/api/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.user });
  });

  app.patch('/api/me', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const user = updateProfile(db, req.user!.id, req.body);
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  // === Bonus: Time-of-day suggestions + G2 "Your usual" ===
  app.get('/api/suggestions', requireAuth, (req: AuthedRequest, res) => {
    const timeSuggestions = getTimeOfDaySuggestions(req.user!.diet);
    const usual = getUsualOrderSuggestion(db, req.user!.id);
    res.json({ ...timeSuggestions, usual });
  });

  // === Commerce Catalog (M2) ===
  app.get('/api/restaurants', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const q = req.query;
      const result = searchRestaurants(db, req.user!, {
        cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
        veg: q.veg === 'true' || q.veg === '1',
        maxPrice: q.maxPrice !== undefined ? Number(q.maxPrice) : undefined,
        minRating: q.minRating !== undefined ? Number(q.minRating) : undefined,
        maxEta: q.maxEta !== undefined ? Number(q.maxEta) : undefined,
        city: typeof q.city === 'string' ? q.city : undefined,
        spice: q.spice !== undefined ? Number(q.spice) : undefined,
        query: typeof q.q === 'string' ? q.q : undefined,
        limit: q.limit !== undefined ? Number(q.limit) : undefined,
        includeClosed: q.includeClosed === 'true' || q.includeClosed === '1',
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/restaurants/:id/menu', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const q = req.query;
      const result = getMenu(db, req.user!, String(req.params.id), {
        vegOnly: q.vegOnly === 'true',
        jainOnly: q.jainOnly === 'true',
        maxPrice: q.maxPrice !== undefined ? Number(q.maxPrice) : undefined,
        minSpice: q.minSpice !== undefined ? Number(q.minSpice) : undefined,
        maxSpice: q.maxSpice !== undefined ? Number(q.maxSpice) : undefined,
        query: typeof q.q === 'string' ? q.q : undefined,
        safeOnly: q.safeOnly === 'true',
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // === Cart (M2 + M5) ===
  app.get('/api/cart', requireAuth, (req: AuthedRequest, res) => {
    res.json({ cart: getCart(db, req.user!) });
  });

  app.post('/api/cart/items', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const parsed = AddToCartInputSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(new AppError('VALIDATION_ERROR', 'Invalid cart item payload.', 400, { issues: parsed.error.flatten() }));
      }
      const cart = addToCart(db, req.user!, parsed.data);
      res.status(201).json({ cart });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/cart/items/:id', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const qty = Number(req.body?.qty);
      if (!Number.isFinite(qty)) {
        return next(new AppError('VALIDATION_ERROR', 'Valid numeric qty is required.', 400));
      }
      const cart = updateCartItemQty(db, req.user!, String(req.params.id), Math.round(qty));
      res.json({ cart });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/cart/items/:id', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const cart = removeCartItem(db, req.user!, String(req.params.id));
      res.json({ cart });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/cart', requireAuth, (req: AuthedRequest, res) => {
    clearCart(db, req.user!.id);
    res.json({ cart: getCart(db, req.user!) });
  });

  // === Orders & Confirmation Gate (M2 + M3 + M5) ===
  app.post('/api/orders/preview', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const parsed = PreviewOrderInputSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return next(new AppError('VALIDATION_ERROR', 'Invalid preview payload.', 400, { issues: parsed.error.flatten() }));
      }
      const preview = previewOrder(db, req.user!, parsed.data);
      res.json(preview);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/orders', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const parsed = PlaceOrderInputSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(new AppError('VALIDATION_ERROR', 'confirmationId is required to place an order.', 400, { issues: parsed.error.flatten() }));
      }
      const order = placeOrder(db, req.user!, parsed.data);
      res.status(201).json({ order });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/orders', requireAuth, (req: AuthedRequest, res) => {
    res.json({ orders: listOrders(db, req.user!.id) });
  });

  app.get('/api/orders/:id', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const order = getOrder(db, req.user!.id, String(req.params.id));
      res.json({ order });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/orders/:id/cancel', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      const result = cancelOrder(db, req.user!.id, String(req.params.id), reason);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // === G3: Live Order Tracking SSE ===
  app.get('/api/orders/:id/stream', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const orderId = String(req.params.id);
      const userId = req.user!.id;
      const initial = getOrder(db, userId, orderId);

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();

      const sendOrder = (o: unknown) => {
        res.write(`event: order\ndata: ${JSON.stringify(o)}\n\n`);
      };

      sendOrder(initial);

      const onUpdate = (updated: any) => {
        if (updated?.userId === userId) {
          sendOrder(updated);
        }
      };

      orderEmitter.on(`order:${initial.id}`, onUpdate);

      // Periodic tick to drive lazy simulator while stream is open
      const interval = setInterval(() => {
        try {
          advanceOrderLifecycle(db, initial.id);
        } catch {
          // ignore
        }
      }, 2000);

      req.on('close', () => {
        clearInterval(interval);
        orderEmitter.off(`order:${initial.id}`, onUpdate);
      });
    } catch (err) {
      next(err);
    }
  });

  // === Security audit events (for prompt injection & guardrail inspection) ===
  app.get('/api/security/events', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare('SELECT id, event_type, source_id, summary, matches_json, created_at FROM security_events WHERE user_id = ? ORDER BY id DESC LIMIT 30')
      .all(req.user!.id);
    res.json({ events: rows });
  });

  // === Genie Chat Agent SSE (M4 + G1) ===
  app.post('/api/chat/stream', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = ChatMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid chat message.' } });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const baseUrl = `http://127.0.0.1:${(req.socket?.localPort || config.port)}`;
    const emit = (ev: { type: string; data: Record<string, unknown> }) => {
      if (!res.writableEnded) {
        res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev.data)}\n\n`);
      }
    };

    try {
      await runGenieAgentTurn(db, {
        baseUrl,
        bearerToken: req.rawToken!,
        user: req.user!,
        sessionId: parsed.data.sessionId,
        message: parsed.data.message,
        confirmAction: parsed.data.confirmAction,
        acknowledgeHighValue: parsed.data.acknowledgeHighValue,
        emit,
      });
    } catch (err) {
      emit({
        type: 'error',
        data: { message: err instanceof Error ? err.message : 'Agent error' },
      });
    } finally {
      if (!res.writableEnded) res.end();
    }
  });

  // Non-streaming chat convenience endpoint (used by evals or simple API callers)
  app.post('/api/chat', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const parsed = ChatMessageSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(new AppError('VALIDATION_ERROR', 'Invalid chat message.', 400));
      }
      const baseUrl = `http://127.0.0.1:${(req.socket?.localPort || config.port)}`;
      const result = await runGenieAgentTurn(db, {
        baseUrl,
        bearerToken: req.rawToken!,
        user: req.user!,
        sessionId: parsed.data.sessionId,
        message: parsed.data.message,
        confirmAction: parsed.data.confirmAction,
        acknowledgeHighValue: parsed.data.acknowledgeHighValue,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // === MCP Streamable HTTP Endpoint (M3) ===
  app.all('/mcp', async (req, res) => {
    await handleMcpRequest(db, req, res);
  });

  // === Global Error Handler ===
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.status).json(err.toJSON());
      return;
    }
    console.error('Unhandled error:', err);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: err instanceof Error ? err.message : 'Unexpected error',
      },
    });
  });

  return app;
}
