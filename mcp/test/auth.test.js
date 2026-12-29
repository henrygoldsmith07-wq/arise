import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { generateToken, loadOrCreateAuth, tokenEquals, authenticateHeader } from '../src/auth.mjs';
import { tempHome, cleanup } from './helpers.mjs';

describe('auth', () => {
  const home = tempHome('arise-mcp-auth-');
  after(() => cleanup(home));

  it('generates prefixed high-entropy tokens', () => {
    const a = generateToken();
    const b = generateToken();
    assert.match(a, /^arise_[A-Za-z0-9_-]{30,}$/);
    assert.notEqual(a, b);
  });

  it('creates an auth file once with 0600 mode and stable tokens', () => {
    const file = path.join(home, 'mcp-auth.json');
    const first = loadOrCreateAuth(file, { env: {} });
    assert.ok(first.token.startsWith('arise_'));
    assert.ok(first.readToken.startsWith('arise_'));
    assert.notEqual(first.token, first.readToken);
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(raw.token, first.token);
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    }
    const second = loadOrCreateAuth(file, { env: {} });
    assert.equal(second.token, first.token);
    assert.equal(second.readToken, first.readToken);
  });

  it('rotates tokens on request', () => {
    const file = path.join(home, 'mcp-auth-rotate.json');
    const first = loadOrCreateAuth(file, { env: {} });
    const rotated = loadOrCreateAuth(file, { rotate: true, env: {} });
    assert.notEqual(rotated.token, first.token);
    assert.notEqual(rotated.readToken, first.readToken);
    assert.ok(rotated.rotatedAt);
  });

  it('honours environment overrides', () => {
    const file = path.join(home, 'mcp-auth-env.json');
    const auth = loadOrCreateAuth(file, { env: { ARISE_MCP_TOKEN: 'env-token-value-1234567890', ARISE_MCP_READ_TOKEN: 'env-read-token-1234567890' } });
    assert.equal(auth.token, 'env-token-value-1234567890');
    assert.equal(auth.readToken, 'env-read-token-1234567890');
    assert.equal(auth.envOverride, true);
  });

  it('compares tokens in constant time and maps scopes', () => {
    assert.equal(tokenEquals('abc', 'abc'), true);
    assert.equal(tokenEquals('abc', 'abd'), false);
    assert.equal(tokenEquals('abc', ''), false);
    assert.equal(tokenEquals(null, 'abc'), false);
    const auth = { token: 'write-token-aaaaaaaaaaaaaaaaaaaaaa', readToken: 'read-token-bbbbbbbbbbbbbbbbbbbbbb' };
    assert.deepEqual(authenticateHeader(`Bearer ${auth.token}`, auth), { ok: true, scope: 'write' });
    assert.deepEqual(authenticateHeader(`bearer ${auth.readToken}`, auth), { ok: true, scope: 'read' });
    assert.equal(authenticateHeader('', auth).ok, false);
    assert.equal(authenticateHeader('Basic abc', auth).reason, 'malformed');
    assert.equal(authenticateHeader('Bearer nope', auth).reason, 'invalid');
  });
});
