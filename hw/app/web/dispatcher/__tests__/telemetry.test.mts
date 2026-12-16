/** Telemetry: X-Upstream parsing and up/down (DESIGN §3.4) + AI client request shape (DESIGN §2.2). */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseUpstreamAddr, upstreamStates } from '../telemetry.ts';
import { callAi, completionsUrl, headerSafe } from '../ai-client.ts';

describe('X-Upstream parsing', () => {
  test('single / failover list / redirect groups / empty', () => {
    assert.deepEqual(parseUpstreamAddr('172.18.0.4:8000'), ['172.18.0.4:8000']);
    assert.deepEqual(parseUpstreamAddr('172.18.0.4:8000, 172.18.0.5:8000'), ['172.18.0.4:8000', '172.18.0.5:8000']);
    assert.deepEqual(parseUpstreamAddr('a:1, b:2 : c:3'), ['a:1', 'b:2', 'c:3']);
    assert.deepEqual(parseUpstreamAddr(''), []);
    assert.deepEqual(parseUpstreamAddr(null), []);
    assert.deepEqual(parseUpstreamAddr('-'), []);
  });
});

describe('upstream up/down', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  const ago = (s: number) => new Date(now - s * 1000);
  test('no responses yet → both up', () => {
    const s = upstreamStates([
      { upstream: 'a', response_count: 0, last_ok: null, last_response_at: null },
      { upstream: 'b', response_count: 0, last_ok: null, last_response_at: null },
    ], now);
    assert.deepEqual(s.map((r) => r.state), ['up', 'up']);
  });
  test('last request failed → down', () => {
    const s = upstreamStates([
      { upstream: 'a', response_count: 3, last_ok: false, last_response_at: ago(1) },
      { upstream: 'b', response_count: 3, last_ok: true, last_response_at: ago(1) },
    ], now);
    assert.deepEqual(s.map((r) => r.state), ['down', 'up']);
  });
  test('silent > 30 s while the other answered → down; both silent → up', () => {
    const s = upstreamStates([
      { upstream: 'a', response_count: 3, last_ok: true, last_response_at: ago(31) },
      { upstream: 'b', response_count: 3, last_ok: true, last_response_at: ago(5) },
    ], now);
    assert.deepEqual(s.map((r) => r.state), ['down', 'up']);
    const q = upstreamStates([
      { upstream: 'a', response_count: 3, last_ok: true, last_response_at: ago(100) },
      { upstream: 'b', response_count: 3, last_ok: true, last_response_at: ago(90) },
    ], now);
    assert.deepEqual(q.map((r) => r.state), ['up', 'up']);
  });
});

describe('AI client', () => {
  test('URL building', () => {
    assert.equal(completionsUrl('http://nginx:8080'), 'http://nginx:8080/v1/chat/completions');
    assert.equal(completionsUrl('http://nginx:8080/'), 'http://nginx:8080/v1/chat/completions');
    assert.equal(completionsUrl('http://h:8080/v1'), 'http://h:8080/v1/chat/completions');
  });
  test('non-ASCII file names are header-safe', () => {
    assert.equal(headerSafe('fail2_a.png'), 'fail2_a.png');
    assert.equal(headerSafe('ใบแจ้งหนี้.png'), encodeURIComponent('ใบแจ้งหนี้.png'));
  });

  test('sends Bearer key + X-Item-* headers, reads X-Upstream / X-Request-Id, times out', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'b06-'));
    const img = path.join(dir, 'a.png');
    writeFileSync(img, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]));
    let seen: http.IncomingHttpHeaders = {};
    let body: any = null;
    const srv = http.createServer((req, res) => {
      seen = req.headers;
      let b = '';
      req.on('data', (c) => (b += c));
      req.on('end', () => {
        body = JSON.parse(b);
        if (req.headers['x-item-filename'] === 'slow.png') return; // never answer
        res.writeHead(200, { 'Content-Type': 'application/json', 'X-Upstream': '10.0.0.1:8000', 'X-Request-Id': 'abc123' });
        res.end('{"ok":1}');
      });
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(srv.address() as any).port}`;
    try {
      const r = await callAi({ itemId: 'id-1', fileName: 'n1_v2_g3_m0.png', filePath: img, attempt: 2 },
        { baseUrl: base, apiKey: 'k', model: 'invoiceflow-vlm', timeoutMs: 5000 });
      assert.equal(r.httpStatus, 200);
      assert.equal(r.upstream, '10.0.0.1:8000');
      assert.equal(r.requestId, 'abc123');
      assert.equal(r.bodyText, '{"ok":1}');
      assert.equal(seen.authorization, 'Bearer k');
      assert.equal(seen['x-item-id'], 'id-1');
      assert.equal(seen['x-item-filename'], 'n1_v2_g3_m0.png');
      assert.equal(seen['x-item-attempt'], '2');
      assert.equal(body.model, 'invoiceflow-vlm');
      assert.equal(body.stream, false);
      assert.equal(body.logprobs, true);
      assert.equal(body.temperature, 0);
      assert.match(body.messages[1].content[0].image_url.url, /^data:image\/png;base64,/);

      const t = await callAi({ itemId: 'id-2', fileName: 'slow.png', filePath: img, attempt: 1 },
        { baseUrl: base, apiKey: 'k', model: 'm', timeoutMs: 300 });
      assert.equal(t.httpStatus, null);
      assert.match(t.transportError ?? '', /timeout/);

      const m = await callAi({ itemId: 'id-3', fileName: 'x.png', filePath: path.join(dir, 'missing.png'), attempt: 1 },
        { baseUrl: base, apiKey: 'k', model: 'm', timeoutMs: 300 });
      assert.match(m.transportError ?? '', /cannot read image/);
    } finally {
      srv.closeAllConnections();
      srv.close();
    }
  });

  test('connection refused → transport error', async () => {
    const r = await callAi({ itemId: 'i', fileName: 'x.png', filePath: __filename_like(), attempt: 1 },
      { baseUrl: 'http://127.0.0.1:1', apiKey: 'k', model: 'm', timeoutMs: 2000 });
    assert.equal(r.httpStatus, null);
    assert.match(r.transportError ?? '', /connection failed|cannot read/);
  });
});

function __filename_like(): string {
  return new URL(import.meta.url).pathname;
}
