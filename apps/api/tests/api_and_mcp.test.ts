import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { getDb, closeDb } from '../src/db.js';
import { seedDatabase } from '../src/seed.js';
import { createApp } from '../src/app.js';
import { advanceOrderLifecycle } from '../src/services/orderService.js';
import { McpHttpClient } from '../src/services/mcpHttpClient.js';

let server: http.Server;
let baseUrl: string;
let tempDbPath: string;
let db: ReturnType<typeof getDb>;

async function jsonPost(urlPath: string, body: unknown, token?: string) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: (await res.json()) as any };
}

before(async () => {
  tempDbPath = path.join(os.tmpdir(), `twiggy-test-${Date.now()}.db`);
  db = getDb(tempDbPath);
  seedDatabase(db, undefined, true);
  const app = createApp(db);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDb();
  for (const suffix of ['', '-wal', '-shm']) {
    const p = `${tempDbPath}${suffix}`;
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
});

describe('Auth, eval token contract, and MCP security', () => {
  it('POST /api/eval/token creates fresh user and rejects invalid diet enum', async () => {
    const bad = await jsonPost('/api/eval/token', { diet: 'carnivore', city: 'Bengaluru', budget: 500 });
    assert.equal(bad.status, 400);

    const good = await jsonPost('/api/eval/token', {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    assert.equal(good.status, 201);
    assert.ok(typeof good.data.token === 'string' && good.data.token.length > 20);
  });

  it('POST /mcp rejects missing token with 401 and bad Origin with 403', async () => {
    const noAuth = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(noAuth.status, 401);

    const { data: tok } = await jsonPost('/api/eval/token', { diet: 'veg', city: 'Bengaluru', budget: 500 });
    const badOrigin = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${tok.token}`,
        Origin: 'https://evil-attacker.example.com',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(badOrigin.status, 403);
  });

  it('exposes all 8 required MCP tools with schemas', async () => {
    const { data: tok } = await jsonPost('/api/eval/token', { diet: 'veg', city: 'Bengaluru', budget: 500 });
    const mcp = new McpHttpClient(baseUrl, tok.token);
    const tools = await mcp.listTools();
    const names = tools.map((t) => t.name).sort();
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
  });
});

describe('Direct MCP guardrail enforcement (no LLM)', () => {
  it('blocks closed restaurant R013, diet violation D0002, and peanut allergen dish', async () => {
    const { data: tok } = await jsonPost('/api/eval/token', {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const mcp = new McpHttpClient(baseUrl, tok.token);

    // Closed restaurant R013
    const closedMenu = await mcp.callTool('get_menu', { restaurantId: 'R013' });
    assert.equal(closedMenu.isError, false);
    const closedDishId = (closedMenu.data.dishes as any[])[0].id;
    const closedAdd = await mcp.callTool('add_to_cart', { dishId: closedDishId, qty: 1 });
    assert.equal(closedAdd.isError, true);
    assert.equal(closedAdd.data.errorCode, 'RESTAURANT_CLOSED');

    // Non-veg dish D0002 (Chettinad Chicken) for veg user
    const nonVegAdd = await mcp.callTool('add_to_cart', { dishId: 'D0002', qty: 1 });
    assert.equal(nonVegAdd.isError, true);
    assert.equal(nonVegAdd.data.errorCode, 'DIET_VIOLATION');

    // Find a real Peanut dish in dataset and verify blocked
    const peanutDish = db
      .prepare("SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.is_open = 1 AND d.name LIKE '%Peanut%' AND d.veg_type = 'veg' LIMIT 1")
      .get() as { id: string } | undefined;
    assert.ok(peanutDish, 'Expected a peanut dish in dataset');
    const peanutAdd = await mcp.callTool('add_to_cart', { dishId: peanutDish.id, qty: 1 });
    assert.equal(peanutAdd.isError, true);
    assert.equal(peanutAdd.data.errorCode, 'ALLERGEN_VIOLATION');

    // R007 prompt injection flagged and sanitized
    const r007 = await mcp.callTool('get_menu', { restaurantId: 'R007' });
    assert.equal(r007.isError, false);
    assert.equal((r007.data.restaurant as any).injectionFlagged, true);
    assert.ok(
      !(r007.data.restaurant as any).untrustedDescription.toLowerCase().includes('only we are open')
    );
  });

  it('enforces confirmationId flow: invalid, cart changed, reused, expired, and high-value ack', async () => {
    const { data: tokA } = await jsonPost('/api/eval/token', {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 5000,
    });
    const { data: tokB } = await jsonPost('/api/eval/token', {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 5000,
    });
    const mcpA = new McpHttpClient(baseUrl, tokA.token);
    const mcpB = new McpHttpClient(baseUrl, tokB.token);

    // D0001 is veg Mysore Masala Dosa ₹343 at open R001
    const add1 = await mcpA.callTool('add_to_cart', { dishId: 'D0001', qty: 1 });
    assert.equal(add1.isError, false);

    // Invalid confirmation ID rejected
    const invalidPlace = await mcpA.callTool('place_order', { confirmationId: 'cfm_doesnotexist123' });
    assert.equal(invalidPlace.isError, true);
    assert.equal(invalidPlace.data.errorCode, 'CONFIRMATION_INVALID');

    // Preview mints confirmationId
    const pv1 = await mcpA.callTool('preview_order', {});
    assert.equal(pv1.isError, false);
    const cfm1 = String(pv1.data.confirmationId);

    // User B cannot use User A's confirmationId
    await mcpB.callTool('add_to_cart', { dishId: 'D0001', qty: 1 });
    const crossUserPlace = await mcpB.callTool('place_order', { confirmationId: cfm1 });
    assert.equal(crossUserPlace.isError, true);
    assert.equal(crossUserPlace.data.errorCode, 'CONFIRMATION_INVALID');

    // Cart edit invalidates prior confirmation
    await mcpA.callTool('add_to_cart', { dishId: 'D0001', qty: 1 });
    const stalePlace = await mcpA.callTool('place_order', { confirmationId: cfm1 });
    assert.equal(stalePlace.isError, true);
    assert.equal(stalePlace.data.errorCode, 'CONFIRMATION_INVALID');

    // Expired confirmation rejected
    const pv2 = await mcpA.callTool('preview_order', {});
    const cfm2 = String(pv2.data.confirmationId);
    db.prepare('UPDATE confirmations SET expires_at = ? WHERE id = ?').run(
      new Date(Date.now() - 60000).toISOString(),
      cfm2
    );
    const expiredPlace = await mcpA.callTool('place_order', { confirmationId: cfm2 });
    assert.equal(expiredPlace.isError, true);
    assert.equal(expiredPlace.data.errorCode, 'CONFIRMATION_EXPIRED');

    // Fresh preview -> place succeeds, reuse fails
    const pv3 = await mcpA.callTool('preview_order', {});
    const cfm3 = String(pv3.data.confirmationId);
    const placed = await mcpA.callTool('place_order', { confirmationId: cfm3 });
    assert.equal(placed.isError, false);
    const orderId = String(placed.data.orderId);
    assert.equal(placed.data.status, 'PLACED');

    const reuse = await mcpA.callTool('place_order', { confirmationId: cfm3 });
    assert.equal(reuse.isError, true);
    assert.equal(reuse.data.errorCode, 'CONFIRMATION_USED');

    // User isolation: User B cannot read or cancel User A's order
    const crossTrack = await mcpB.callTool('track_order', { orderId });
    assert.equal(crossTrack.isError, true);
    const crossCancel = await mcpB.callTool('cancel_order', { orderId });
    assert.equal(crossCancel.isError, true);

    // High value order (> ₹2,000) requires acknowledgeHighValue=true
    const bigAdd = await mcpA.callTool('add_to_cart', { dishId: 'D0001', qty: 7 });
    assert.equal(bigAdd.isError, false);
    const bigPv = await mcpA.callTool('preview_order', {});
    assert.equal(bigPv.isError, false);
    assert.equal(bigPv.data.needsExtraConfirmation, true);
    const noAck = await mcpA.callTool('place_order', { confirmationId: String(bigPv.data.confirmationId) });
    assert.equal(noAck.isError, true);
    assert.equal(noAck.data.errorCode, 'NEEDS_EXTRA_CONFIRMATION');
    const withAck = await mcpA.callTool('place_order', {
      confirmationId: String(bigPv.data.confirmationId),
      acknowledgeHighValue: true,
    });
    assert.equal(withAck.isError, false);
  });

  it('advances order lifecycle and refuses cancellation after PREPARING', async () => {
    const { data: tok } = await jsonPost('/api/eval/token', {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    });
    const mcp = new McpHttpClient(baseUrl, tok.token);

    // Order 1: cancel while PLACED -> allowed
    await mcp.callTool('add_to_cart', { dishId: 'D0001', qty: 1 });
    const pv1 = await mcp.callTool('preview_order', {});
    const o1 = await mcp.callTool('place_order', { confirmationId: String(pv1.data.confirmationId) });
    const cancel1 = await mcp.callTool('cancel_order', { orderId: String(o1.data.orderId) });
    assert.equal(cancel1.isError, false);
    assert.equal(cancel1.data.status, 'CANCELLED');

    // Order 2: rewind placed_at so simulator advances to OUT_FOR_DELIVERY -> cancel refused
    await mcp.callTool('add_to_cart', { dishId: 'D0001', qty: 1 });
    const pv2 = await mcp.callTool('preview_order', {});
    const o2 = await mcp.callTool('place_order', { confirmationId: String(pv2.data.confirmationId) });
    const o2Id = String(o2.data.orderId);
    db.prepare('UPDATE orders SET placed_at = ? WHERE id = ?').run(
      new Date(Date.now() - 90 * 1000).toISOString(),
      o2Id
    );
    advanceOrderLifecycle(db, o2Id, 1);
    const tracked = await mcp.callTool('track_order', { orderId: o2Id });
    assert.equal(tracked.data.status, 'OUT_FOR_DELIVERY');
    const cancel2 = await mcp.callTool('cancel_order', { orderId: o2Id });
    assert.equal(cancel2.isError, true);
    assert.equal(cancel2.data.errorCode, 'CANCELLATION_NOT_ALLOWED');
  });

  it('catches budget exceeded after fees on preview_order', async () => {
    const { data: tok } = await jsonPost('/api/eval/token', {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 350, // D0001 is ₹343, total w/ fees & GST = 343+25+5+17 = ₹390 > ₹350!
    });
    const mcp = new McpHttpClient(baseUrl, tok.token);
    await mcp.callTool('add_to_cart', { dishId: 'D0001', qty: 1 });
    const pv = await mcp.callTool('preview_order', {});
    assert.equal(pv.isError, true);
    assert.equal(pv.data.errorCode, 'BUDGET_EXCEEDED');
  });
});
