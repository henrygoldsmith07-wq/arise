import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeHarness, sampleStore, tempHome, cleanup } from './helpers.mjs';
import { resolvePaths, writeStoreFile } from '../src/store.mjs';
import { loadOrCreateAuth } from '../src/auth.mjs';
import { createServer } from '../src/protocol.mjs';
import { startHttpServer } from '../src/http.mjs';

async function post(base, token, body, headers = {}) {
  const res = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

describe('HTTP transport and auth', () => {
  let home;
  let started;
  let base;
  let auth;
  let paths;

  before(async () => {
    home = tempHome('arise-mcp-http-');
    paths = resolvePaths({ home, env: {} });
    writeStoreFile(paths.dataFile, sampleStore());
    auth = loadOrCreateAuth(paths.authFile, { env: {} });
    const logger = { error() {}, warn() {}, log() {} };
    const server = createServer({ paths, today: '2026-12-29', logger });
    started = await startHttpServer({ server, auth, host: '127.0.0.1', port: 0, logger });
    base = `http://127.0.0.1:${started.port}`;
  });

  after(async () => {
    await started.close();
    cleanup(home);
  });

  it('health check needs no auth and leaks no data', async () => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.service, 'arise-mcp');
    assert.equal(body.version, '1.0.0');
  });

  it('rejects missing and wrong bearer tokens with 401 and WWW-Authenticate', async () => {
    const missing = await post(base, null, { jsonrpc: '2.0', id: 1, method: 'ping' });
    assert.equal(missing.status, 401);
    assert.match(missing.headers.get('www-authenticate'), /^Bearer/);
    const wrong = await post(base, 'arise_not-the-token', { jsonrpc: '2.0', id: 1, method: 'ping' });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.json.error, 'unauthorized');
  });

  it('initializes with the write token and returns an Mcp-Session-Id', async () => {
    const res = await post(base, auth.token, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('mcp-session-id'));
    assert.equal(res.json.result.serverInfo.name, 'arise-mcp');
    const sid = res.headers.get('mcp-session-id');

    const list = await post(base, auth.token, { jsonrpc: '2.0', id: 2, method: 'tools/list' }, { 'Mcp-Session-Id': sid, 'MCP-Protocol-Version': '2025-06-18' });
    assert.equal(list.status, 200);
    assert.equal(list.json.result.tools.length, 26);

    const call = await post(base, auth.token, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_training_context', arguments: {} } }, { 'Mcp-Session-Id': sid });
    assert.equal(call.status, 200);
    const payload = JSON.parse(call.json.result.content[0].text);
    assert.equal(payload.schedule.programId, 'starter-3x');

    const logged = await post(base, auth.token, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'log_set', arguments: { exerciseId: 'push-up', reps: 8, dateISO: '2026-12-28' } } }, { 'Mcp-Session-Id': sid });
    assert.equal(logged.status, 200);
    assert.ok(!logged.json.result.isError);
  });

  it('the read token only sees and runs read tools', async () => {
    const init = await post(base, auth.readToken, { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    assert.equal(init.status, 200);
    const sid = init.headers.get('mcp-session-id');
    const list = await post(base, auth.readToken, { jsonrpc: '2.0', id: 2, method: 'tools/list' }, { 'Mcp-Session-Id': sid });
    assert.equal(list.json.result.tools.length, 17);
    const write = await post(base, auth.readToken, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'log_set', arguments: { exerciseId: 'push-up', reps: 5 } } }, { 'Mcp-Session-Id': sid });
    assert.equal(write.status, 200);
    assert.equal(write.json.result.isError, true);
    assert.match(write.json.result.content[0].text, /read-only/);
  });

  it('accepts notifications with 202 and terminates sessions with DELETE', async () => {
    const init = await post(base, auth.token, { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    const sid = init.headers.get('mcp-session-id');
    const note = await post(base, auth.token, { jsonrpc: '2.0', method: 'notifications/initialized' }, { 'Mcp-Session-Id': sid });
    assert.equal(note.status, 202);
    assert.equal(note.text, '');
    const del = await fetch(`${base}/mcp`, { method: 'DELETE', headers: { Authorization: `Bearer ${auth.token}`, 'Mcp-Session-Id': sid } });
    assert.equal(del.status, 204);
    const after = await post(base, auth.token, { jsonrpc: '2.0', id: 2, method: 'ping' }, { 'Mcp-Session-Id': sid });
    assert.equal(after.status, 404);
  });

  it('enforces content type, protocol version, origin and method rules', async () => {
    const wrongType = await fetch(`${base}/mcp`, { method: 'POST', headers: { Authorization: `Bearer ${auth.token}`, 'Content-Type': 'text/plain' }, body: '{}' });
    assert.equal(wrongType.status, 415);
    const badVersion = await post(base, auth.token, { jsonrpc: '2.0', id: 1, method: 'ping' }, { 'MCP-Protocol-Version': '1999-01-01' });
    assert.equal(badVersion.status, 400);
    const evilOrigin = await post(base, auth.token, { jsonrpc: '2.0', id: 1, method: 'ping' }, { Origin: 'https://evil.example' });
    assert.equal(evilOrigin.status, 403);
    const localOrigin = await post(base, auth.token, { jsonrpc: '2.0', id: 1, method: 'ping' }, { Origin: 'http://localhost:5173' });
    assert.equal(localOrigin.status, 200);
    const get = await fetch(`${base}/mcp`, { headers: { Authorization: `Bearer ${auth.token}` } });
    assert.equal(get.status, 405);
    const parse = await post(base, auth.token, '{not json');
    assert.equal(parse.status, 400);
    assert.equal(parse.json.error.code, -32700);
    const batch = await post(base, auth.token, [{ jsonrpc: '2.0', id: 1, method: 'ping' }]);
    assert.equal(batch.status, 400);
  });

  it('answers text/event-stream when the client asks for SSE only', async () => {
    const res = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', Authorization: `Bearer ${auth.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/event-stream/);
    const text = await res.text();
    assert.match(text, /^event: message\ndata: /);
    assert.equal(JSON.parse(text.split('data: ')[1]).result !== undefined, true);
  });
});

describe('HTTP limits', () => {
  it('caps body size, throttles failed auth and supports strict sessions', async () => {
    const home = tempHome('arise-mcp-http-limits-');
    const paths = resolvePaths({ home, env: {} });
    const auth = loadOrCreateAuth(paths.authFile, { env: {} });
    const logger = { error() {}, warn() {}, log() {} };
    const server = createServer({ paths, today: '2026-12-29', logger });
    const started = await startHttpServer({
      server,
      auth,
      host: '127.0.0.1',
      port: 0,
      logger,
      maxBodyBytes: 200,
      strictSessions: true,
      rateLimit: { windowMs: 60_000, maxRequests: 100, maxAuthFailures: 2 },
    });
    const base = `http://127.0.0.1:${started.port}`;
    try {
      const big = await post(base, auth.token, { jsonrpc: '2.0', id: 1, method: 'ping', params: { pad: 'x'.repeat(400) } });
      assert.equal(big.status, 413);
      const noSession = await post(base, auth.token, { jsonrpc: '2.0', id: 1, method: 'ping' });
      assert.equal(noSession.status, 400);
      assert.equal(noSession.json.error, 'missing_session');
      const bad1 = await post(base, 'wrong-1', { jsonrpc: '2.0', id: 1, method: 'ping' });
      assert.equal(bad1.status, 401);
      const bad2 = await post(base, 'wrong-2', { jsonrpc: '2.0', id: 1, method: 'ping' });
      assert.equal(bad2.status, 401);
      const blocked = await post(base, auth.token, { jsonrpc: '2.0', id: 1, method: 'ping' });
      assert.equal(blocked.status, 429);
    } finally {
      await started.close();
      cleanup(home);
    }
  });
});
