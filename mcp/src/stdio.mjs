// stdio.mjs — MCP stdio transport: newline-delimited JSON-RPC on stdin/stdout.
// Nothing except protocol messages is ever written to stdout; logs go to stderr.

import readline from 'node:readline';

export function startStdioServer({ server, logger = console } = {}) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  let chain = Promise.resolve();
  const write = (message) => {
    process.stdout.write(`${JSON.stringify(message)}\n`);
  };
  rl.on('line', (line) => {
    const text = line.trim();
    if (!text) return;
    chain = chain.then(async () => {
      let message;
      try {
        message = JSON.parse(text);
      } catch {
        write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: invalid JSON' } });
        return;
      }
      try {
        const response = await server.handle(message);
        if (response) write(response);
      } catch (error) {
        logger?.error?.(`[arise-mcp] stdio dispatch failed: ${error?.stack || error}`);
      }
    });
  });
  rl.on('close', () => {
    chain.finally(() => {
      // Let the event loop drain naturally once the client closes stdin.
    });
  });
  return { close: () => rl.close() };
}
