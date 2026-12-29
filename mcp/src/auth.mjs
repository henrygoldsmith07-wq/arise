// auth.mjs — bearer tokens for the HTTP transport.
//
// Two tokens are generated on first use and stored together in
// ~/.arise/mcp-auth.json (mode 0600):
//   token     — read + write
//   readToken — read-only tools only
// The environment variable ARISE_MCP_TOKEN overrides the write token (useful
// for containers and tests) and ARISE_MCP_READ_TOKEN overrides the read token.
// Verification hashes both sides with SHA-256 and compares with
// crypto.timingSafeEqual so response timing does not leak token bytes.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function generateToken() {
  return `arise_${crypto.randomBytes(24).toString('base64url')}`;
}

export function loadOrCreateAuth(authFile, { rotate = false, env = process.env } = {}) {
  let stored = null;
  try {
    stored = JSON.parse(fs.readFileSync(authFile, 'utf8'));
  } catch {
    stored = null;
  }
  const valid = stored && typeof stored.token === 'string' && stored.token.length >= 24 && typeof stored.readToken === 'string' && stored.readToken.length >= 24;
  if (rotate || !valid) {
    stored = {
      token: generateToken(),
      readToken: generateToken(),
      createdAt: new Date().toISOString(),
      ...(rotate ? { rotatedAt: new Date().toISOString() } : {}),
    };
    fs.mkdirSync(path.dirname(authFile), { recursive: true, mode: 0o700 });
    fs.writeFileSync(authFile, `${JSON.stringify(stored, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    try {
      fs.chmodSync(authFile, 0o600);
    } catch {
      // chmod is a no-op on some filesystems.
    }
  }
  return {
    token: env.ARISE_MCP_TOKEN || stored.token,
    readToken: env.ARISE_MCP_READ_TOKEN || stored.readToken,
    createdAt: stored.createdAt,
    ...(stored.rotatedAt ? { rotatedAt: stored.rotatedAt } : {}),
    file: authFile,
    envOverride: Boolean(env.ARISE_MCP_TOKEN || env.ARISE_MCP_READ_TOKEN),
  };
}

function digest(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

/** Constant-time comparison of a presented token against a stored token. */
export function tokenEquals(presented, expected) {
  if (typeof presented !== 'string' || typeof expected !== 'string' || !presented || !expected) return false;
  return crypto.timingSafeEqual(digest(presented), digest(expected));
}

/**
 * Resolve the Authorization header to a scope.
 * Returns { ok: true, scope: 'write' | 'read' } or { ok: false, reason }.
 */
export function authenticateHeader(header, auth) {
  if (!header || typeof header !== 'string') return { ok: false, reason: 'missing' };
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return { ok: false, reason: 'malformed' };
  const presented = match[1].trim();
  if (tokenEquals(presented, auth.token)) return { ok: true, scope: 'write' };
  if (tokenEquals(presented, auth.readToken)) return { ok: true, scope: 'read' };
  return { ok: false, reason: 'invalid' };
}
