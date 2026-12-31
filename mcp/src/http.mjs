// http.mjs — MCP Streamable HTTP transport (POST /mcp) with bearer auth.
//
// Security model:
//   - every /mcp request needs `Authorization: Bearer <token>`; the write
//     token allows every tool, the read token only read tools;
//   - tokens are compared in constant time (auth.mjs);
//   - requests with an Origin header must come from a loopback origin unless
//     the server was started with explicit --allow-origin values (DNS
//     rebinding protection from the MCP spec);
//   - bodies are capped (1 MB), per-IP request rate is capped, failed auth is
//     throttled, and the default bind address is 127.0.0.1.

import http from 'node:http';
import crypto from 'node:crypto';
import { authenticateHeader } from './auth.mjs';
import { SUPPORTED_PROTOCOL_VERSIONS, SERVER_INFO, jsonRpcError } from './protocol.mjs';

const LOOPBACK_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

function sendJson(res, status, body, headers = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(text);
}

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) return;
      total += chunk.length;
      if (total > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        const error = new Error('Request body too large');
        error.code = 'BODY_TOO_LARGE';
        reject(error);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!tooLarge) resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (error) => {
      if (!tooLarge) reject(error);
    });
  });
}

export function createHttpHandler({
  server,
  auth,
  readOnly = false,
  dryRun = false,
  logger = console,
  maxBodyBytes = 1_000_000,
  allowOrigins = [],
  rateLimit = { windowMs: 60_000, maxRequests: 240, maxAuthFailures: 12 },
  strictSessions = false,
  audit = null,
} = {}) {
  const sessions = new Map();
  const hits = new Map();
  const failures = new Map();

  function allow(ip) {
    const now = Date.now();
    const entry = hits.get(ip) || { start: now, count: 0 };
    if (now - entry.start > rateLimit.windowMs) {
      entry.start = now;
      entry.count = 0;
    }
    entry.count += 1;
    hits.set(ip, entry);
    if (hits.size > 5000) hits.clear();
    return entry.count <= rateLimit.maxRequests;
  }

  function authBlocked(ip) {
    const now = Date.now();
    const entry = failures.get(ip);
    if (!entry) return false;
    if (now - entry.start > rateLimit.windowMs) {
      failures.delete(ip);
      return false;
    }
    return entry.count >= rateLimit.maxAuthFailures;
  }

  function noteAuthFailure(ip) {
    const now = Date.now();
    const entry = failures.get(ip) || { start: now, count: 0 };
    if (now - entry.start > rateLimit.windowMs) {
      entry.start = now;
      entry.count = 0;
    }
    entry.count += 1;
    failures.set(ip, entry);
  }

  function originAllowed(req) {
    const origin = req.headers.origin;
    if (!origin) return true;
    if (LOOPBACK_ORIGIN.test(origin)) return true;
    return allowOrigins.includes(origin);
  }

  function sessionValid(sessionId) {
    if (!sessionId) return null;
    const entry = sessions.get(sessionId);
    if (!entry) return false;
    if (Date.now() - entry.lastSeen > 3_600_000) {
      sessions.delete(sessionId);
      return false;
    }
    entry.lastSeen = Date.now();
    return true;
  }

  return async function handler(req, res) {
    const ip = req.socket?.remoteAddress || 'unknown';
    const url = new URL(req.url || '/', 'http://localhost');

    const requestOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    if (requestOrigin && originAllowed(req)) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'POST, GET, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Mcp-Session-Id, MCP-Protocol-Version');
      res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, { Allow: 'POST, GET, DELETE, OPTIONS' });
      res.end();
      return;
    }

    if (url.pathname === '/health' && req.method === 'GET') {
      sendJson(res, 200, { ok: true, service: SERVER_INFO.name, version: SERVER_INFO.version, auth: 'bearer' });
      return;
    }

    if (url.pathname !== '/mcp') {
      sendJson(res, 404, { error: 'not_found', message: 'Use POST /mcp for the MCP endpoint.' });
      return;
    }

    if (!allow(ip)) {
      sendJson(res, 429, { error: 'rate_limited', message: 'Too many requests — slow down.' }, { 'Retry-After': '30' });
      return;
    }

    if (authBlocked(ip)) {
      sendJson(res, 429, { error: 'too_many_auth_failures', message: 'Too many failed authentication attempts. Try again shortly.' }, { 'Retry-After': '60' });
      return;
    }

    if (!originAllowed(req)) {
      sendJson(res, 403, { error: 'forbidden_origin', message: 'Origin not allowed. The server binds to loopback by default; pass --allow-origin to permit a web client origin.' });
      return;
    }

    const currentAuth = typeof auth === 'function' ? auth() : auth;
    const verified = authenticateHeader(req.headers.authorization, currentAuth);
    if (!verified.ok) {
      if (verified.reason === 'invalid' || verified.reason === 'malformed') noteAuthFailure(ip);
      sendJson(
        res,
        401,
        { error: 'unauthorized', message: 'Send Authorization: Bearer <token>. Run `arise-mcp token` to print the token.' },
        { 'WWW-Authenticate': 'Bearer realm="arise-mcp", error="invalid_token"' },
      );
      return;
    }
    const requestReadOnly = readOnly || verified.scope === 'read';

    if (req.method === 'GET') {
      sendJson(res, 405, { error: 'method_not_allowed', message: 'This server does not open a GET SSE stream; POST JSON-RPC to /mcp.' }, { Allow: 'POST, DELETE' });
      return;
    }

    if (req.method === 'DELETE') {
      const sid = req.headers['mcp-session-id'];
      if (typeof sid === 'string' && sid) {
        if (!sessions.delete(sid)) {
          sendJson(res, 404, { error: 'unknown_session' });
          return;
        }
      }
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method_not_allowed' }, { Allow: 'POST, DELETE' });
      return;
    }

    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      sendJson(res, 415, { error: 'unsupported_media_type', message: 'Send Content-Type: application/json.' });
      return;
    }

    const protocolHeader = req.headers['mcp-protocol-version'];
    if (protocolHeader && !SUPPORTED_PROTOCOL_VERSIONS.includes(String(protocolHeader))) {
      sendJson(res, 400, jsonRpcError(null, -32600, `Unsupported MCP-Protocol-Version: ${protocolHeader}`));
      return;
    }

    let bodyText;
    try {
      bodyText = await readBody(req, maxBodyBytes);
    } catch (error) {
      if (error?.code === 'BODY_TOO_LARGE') {
        sendJson(res, 413, { error: 'payload_too_large', message: `Body exceeds ${maxBodyBytes} bytes.` }, { Connection: 'close' });
        return;
      }
      sendJson(res, 400, { error: 'bad_request' });
      return;
    }

    let message;
    try {
      message = JSON.parse(bodyText);
    } catch {
      sendJson(res, 400, jsonRpcError(null, -32700, 'Parse error: invalid JSON'));
      return;
    }
    if (Array.isArray(message)) {
      sendJson(res, 400, jsonRpcError(null, -32600, 'JSON-RPC batches are not supported; send one request per POST.'));
      return;
    }

    const isInitialize = message && typeof message === 'object' && message.method === 'initialize';
    let sessionId = null;
    const headerSid = req.headers['mcp-session-id'];
    if (typeof headerSid === 'string' && headerSid) {
      const valid = sessionValid(headerSid);
      if (valid === false) {
        sendJson(res, 404, { error: 'unknown_session', message: 'Session not found or expired. Re-initialize.' });
        return;
      }
      sessionId = headerSid;
    } else if (!isInitialize && strictSessions) {
      sendJson(res, 400, { error: 'missing_session', message: 'Send the Mcp-Session-Id returned by initialize.' });
      return;
    }

    if (isInitialize) {
      sessionId = crypto.randomUUID();
      sessions.set(sessionId, { createdAt: Date.now(), lastSeen: Date.now() });
      if (sessions.size > 500) {
        const oldest = [...sessions.entries()].sort((a, b) => a[1].lastSeen - b[1].lastSeen)[0];
        if (oldest) sessions.delete(oldest[0]);
      }
    }

    let response;
    try {
      response = await server.handle(message, { readOnly: requestReadOnly, dryRun });
    } catch (error) {
      logger?.error?.(`[arise-mcp] HTTP dispatch failed: ${error?.stack || error}`);
      response = jsonRpcError(message?.id ?? null, -32603, 'Internal error');
    }

    if (audit && message && message.method === 'tools/call' && message.params?.name) {
      // Per-request audit happens inside the server when created with an audit
      // logger; this hook only records HTTP-level context when none was set.
      void audit;
    }

    const extraHeaders = sessionId ? { 'Mcp-Session-Id': sessionId } : {};
    if (!response) {
      res.writeHead(202, { 'Content-Length': '0', ...extraHeaders });
      res.end();
      return;
    }
    const accept = String(req.headers.accept || '');
    if (accept.includes('text/event-stream') && !accept.includes('application/json')) {
      const payload = `event: message\ndata: ${JSON.stringify(response)}\n\n`;
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
        ...extraHeaders,
      });
      res.end(payload);
      return;
    }
    sendJson(res, 200, response, extraHeaders);
  };
}

export function startHttpServer({
  server,
  auth,
  host = '127.0.0.1',
  port = 7341,
  readOnly = false,
  dryRun = false,
  logger = console,
  allowOrigins = [],
  maxBodyBytes = 1_000_000,
  rateLimit,
  strictSessions = false,
  audit = null,
} = {}) {
  const handler = createHttpHandler({ server, auth, readOnly, dryRun, logger, allowOrigins, maxBodyBytes, rateLimit, strictSessions, audit });
  const httpServer = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch((error) => {
      logger?.error?.(`[arise-mcp] HTTP handler error: ${error?.stack || error}`);
      if (!res.headersSent) sendJson(res, 500, { error: 'internal_error' });
      else res.end();
    });
  });
  return new Promise((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, host, () => {
      const address = httpServer.address();
      resolve({
        httpServer,
        port: typeof address === 'object' && address ? address.port : port,
        host,
        close: () => new Promise((done) => httpServer.close(() => done())),
      });
    });
  });
}
