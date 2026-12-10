import { createServer } from 'node:http';

const PORT = Number(process.env.STUB_PORT ?? 3211);

const SUCCESS_MESSAGES = [
  'Primeira sugestão de teste.',
  'Segunda sugestão de teste.',
  'Terceira sugestão de teste.',
];

const FALLBACK_MESSAGES = [
  'Sugestão genérica um.',
  'Sugestão genérica dois.',
  'Sugestão genérica três.',
];

// Keeps the loading state visible long enough to be asserted.
const RESPONSE_DELAY_MS = 600;

let mode = 'success';

function sendJson(res, status, payload) {
  if (status === 204) {
    res.writeHead(204).end();
    return;
  }

  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => resolve(data));
  });
}

createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    sendJson(res, 200, { status: 'ok' });
    return;
  }

  if (req.method === 'POST' && req.url === '/__control') {
    const body = await readBody(req);
    try {
      mode = JSON.parse(body).mode ?? 'success';
    } catch {
      mode = 'success';
    }
    sendJson(res, 204, {});
    return;
  }

  if (req.method === 'POST' && req.url === '/api/suggestions') {
    await readBody(req);
    await new Promise((resolve) => setTimeout(resolve, RESPONSE_DELAY_MS));

    if (mode === 'error') {
      sendJson(res, 500, { error: { code: 'INTERNAL', message: 'stub failure' } });
      return;
    }

    if (mode === 'fallback') {
      sendJson(res, 200, { suggestions: FALLBACK_MESSAGES, fallback: true });
      return;
    }

    sendJson(res, 200, { suggestions: SUCCESS_MESSAGES, fallback: false });
    return;
  }

  sendJson(res, 404, { error: { code: 'NOT_FOUND', message: 'stub route not found' } });
}).listen(PORT, () => {
  console.log(`stub backend listening on http://localhost:${PORT}`);
});
