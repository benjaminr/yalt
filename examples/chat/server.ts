/**
 * Tiny HTTP server that serves the chat UI and proxies Anthropic API
 * calls as SSE text deltas.
 *
 * Run:  npm run example:chat
 * Open: http://localhost:3000
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';

const __dir = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dir, '../..');

const client = new Anthropic();
const PORT = Number(process.env.PORT ?? 3000);

// Mix delimiter styles to demonstrate yalt handling all of them.
// ChatGPT uses \(…\) and \[…\], Gemini and Claude prefer $…$ and $$…$$.
// A real app would see all of these depending on the upstream model.
const SYSTEM_PROMPT =
  'You are a helpful math tutor. Use LaTeX for all mathematical expressions. ' +
  'Use \\( \\) for inline math and \\[ \\] for display math. ' +
  'For multi-line derivations use \\begin{align*}. ';

const STATIC_FILES: Record<string, { path: string; type: string }> = {
  '/': { path: resolve(__dir, 'index.html'), type: 'text/html' },
  '/index.html': { path: resolve(__dir, 'index.html'), type: 'text/html' },
  '/yalt.js': { path: resolve(root, 'dist/index.js'), type: 'application/javascript' },
  '/markdown-it.min.js': {
    path: resolve(root, 'node_modules/markdown-it/dist/markdown-it.min.js'),
    type: 'application/javascript',
  },
  '/texmath.js': {
    path: resolve(root, 'node_modules/markdown-it-texmath/texmath.js'),
    type: 'application/javascript',
  },
};

const server = createServer(async (req, res) => {
  // Serve static files.
  const file = STATIC_FILES[req.url ?? ''];
  if (req.method === 'GET' && file) {
    res.writeHead(200, { 'Content-Type': file.type });
    res.end(readFileSync(file.path));
    return;
  }

  // Stream a chat response as SSE text deltas.
  if (req.method === 'POST' && req.url === '/api/chat') {
    const body = await new Promise<string>((ok) => {
      let buf = '';
      req.on('data', (c) => (buf += c));
      req.on('end', () => ok(buf));
    });
    const { message } = JSON.parse(body);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    const stream = client.messages.stream({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2048,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: message }],
    });

    for await (const event of stream) {
      if (
        event.type === 'content_block_delta' &&
        event.delta.type === 'text_delta'
      ) {
        res.write(`data: ${JSON.stringify(event.delta.text)}\n\n`);
      }
    }

    res.write('data: [DONE]\n\n');
    res.end();
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`Chat example running at http://localhost:${PORT}`);
});
