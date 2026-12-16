/**
 * Dispatcher against real PostgreSQL (schema.sql + seed.sql) and a fake NGINX/mock-ai.
 * Skipped unless DISPATCHER_TEST_DATABASE_URL is set (run.sh INTEGRATION=1 starts a throwaway container).
 * It DELETEs items/batches, so it refuses a database that already has batches unless DISPATCHER_TEST_ALLOW_WIPE=1.
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { Dispatcher, setDispatcherPaused, resetDispatcherState, pickNext, recoverStale } from '../dispatcher.ts';

const URL_ = process.env.DISPATCHER_TEST_DATABASE_URL;
const skip = URL_ ? false : 'DISPATCHER_TEST_DATABASE_URL not set';

describe('dispatcher + PostgreSQL', { skip }, () => {
  let pool: pg.Pool;
  let srv: http.Server;
  let base = '';
  let dir = '';
  let staffId = '';
  const sends = new Map<string, number>(); // item id → requests received
  let upstreamFlip = 0;

  before(async () => {
    pool = new pg.Pool({ connectionString: URL_, max: 12 });
    const b = await pool.query('SELECT count(*)::int AS n FROM batches');
    if (b.rows[0].n > 0 && process.env.DISPATCHER_TEST_ALLOW_WIPE !== '1') {
      throw new Error('refusing to wipe a database that already has batches');
    }
    staffId = (await pool.query(`SELECT id FROM accounts WHERE username = 'staff1'`)).rows[0].id;
    dir = mkdtempSync(path.join(tmpdir(), 'b06-int-'));
    srv = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const id = String(req.headers['x-item-id']);
        sends.set(id, (sends.get(id) ?? 0) + 1);
        const name = String(req.headers['x-item-filename'] ?? '');
        const attempt = Number(req.headers['x-item-attempt']);
        const up = `10.0.0.${upstreamFlip++ % 2}:8000`;
        const headers = { 'Content-Type': 'application/json', 'X-Upstream': up, 'X-Request-Id': `req-${id.slice(0, 8)}-${attempt}` };
        if (req.headers.authorization !== 'Bearer test-key') { res.writeHead(401); return res.end(); }
        if (name.includes('slow')) return; // never answers → client timeout
        setTimeout(() => {
          if (name.includes('poison') || (name.includes('fail2') && attempt <= 2)) {
            res.writeHead(500, headers);
            return res.end('{"error":{"message":"simulated"}}');
          }
          const content = JSON.stringify({ invoice_no: 'MOCK', invoice_date: 'MOCK', seller: 'MOCK', client: 'MOCK', net: '$ 100,00', vat: '$ 7,00', gross: '$ 107,00' });
          const s = content.indexOf('"gross":') + 8;
          const e = content.length - 1;
          res.writeHead(200, headers);
          res.end(JSON.stringify({ choices: [{ index: 0, message: { role: 'assistant', content }, logprobs: { content: [
            { token: content.slice(0, s), logprob: 0 }, { token: content.slice(s, e), logprob: -0.0998233 }, { token: content.slice(e), logprob: 0 },
          ] }, finish_reason: 'stop' }] }));
        }, 20);
      });
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(srv.address() as any).port}`;
  });

  after(async () => {
    srv?.closeAllConnections();
    srv?.close();
    await pool?.end();
  });

  async function wipe() {
    await pool.query('DELETE FROM items');
    await pool.query('DELETE FROM batches');
    await resetDispatcherState(pool);
    sends.clear();
  }

  async function addBatch(urgent: boolean, names: string[]): Promise<string[]> {
    const b = await pool.query(
      `INSERT INTO batches (submitted_by, unit, urgent, item_count) VALUES ($1, 'U1', $2, $3) RETURNING id`,
      [staffId, urgent, names.length],
    );
    const ids: string[] = [];
    for (const n of names) {
      const f = path.join(dir, n);
      writeFileSync(f, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 1, 2, 3]));
      const r = await pool.query(
        `INSERT INTO items (batch_id, unit, urgent, file_name, file_path, size_bytes) VALUES ($1, 'U1', $2, $3, $4, 8) RETURNING id`,
        [b.rows[0].id, urgent, n, f],
      );
      ids.push(r.rows[0].id);
    }
    return ids;
  }

  async function runUntilDone(timeoutMs = 20_000, aiTimeoutMs = 5000) {
    const d = new Dispatcher({ pool, ai: { baseUrl: base, apiKey: 'test-key', model: 'm', timeoutMs: aiTimeoutMs }, workers: 4, idleMs: 20, log: () => {} });
    await d.start();
    const t0 = Date.now();
    try {
      for (;;) {
        const r = await pool.query(`SELECT count(*)::int AS n FROM items WHERE status IN ('QUEUED','PROCESSING')`);
        if (r.rows[0].n === 0) return;
        if (Date.now() - t0 > timeoutMs) throw new Error('dispatcher did not finish');
        await new Promise((r) => setTimeout(r, 50));
      }
    } finally {
      await d.stop();
    }
  }

  test('paused → nothing is picked', async () => {
    await wipe();
    await addBatch(false, ['p1.jpg']);
    await setDispatcherPaused(pool, true);
    assert.equal(await pickNext(pool), null);
    const r = await pool.query(`SELECT status, attempts, dispatch_seq FROM items`);
    assert.deepEqual(r.rows[0], { status: 'QUEUED', attempts: 0, dispatch_seq: null });
    await setDispatcherPaused(pool, false);
  });

  test('V9 (G4): pause → normal 10 + urgent 5 + 5 → resume → data-seq follows 4:1', async () => {
    await wipe();
    await setDispatcherPaused(pool, true);
    await addBatch(false, Array.from({ length: 10 }, (_, i) => `n${i + 1}_normal.jpg`));
    await addBatch(true, Array.from({ length: 5 }, (_, i) => `u${i + 1}_urgent.jpg`));
    await addBatch(true, Array.from({ length: 5 }, (_, i) => `u${i + 6}_urgent.jpg`));
    await setDispatcherPaused(pool, false);
    await runUntilDone();
    const r = await pool.query(`SELECT file_name, urgent, dispatch_seq::int AS seq, status, attempts FROM items ORDER BY dispatch_seq`);
    assert.deepEqual(r.rows.map((x) => x.seq), Array.from({ length: 20 }, (_, i) => i + 1), 'data-seq 1..20 unique');
    assert.deepEqual(
      r.rows.map((x) => x.file_name.split('_')[0]),
      ['u1', 'u2', 'u3', 'u4', 'n1', 'u5', 'u6', 'u7', 'u8', 'n2', 'u9', 'u10', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n9', 'n10'],
    );
    assert.ok(r.rows.every((x) => x.status === 'OK' && x.attempts === 1));
    assert.ok([...sends.values()].every((n) => n === 1), 'each item sent once (SKIP LOCKED, no double pick)');
  });

  test('V10 (G5): fail2 → OK with attempts 3 · poison → ERROR attempts 3, no 4th send · X-Upstream/X-Request-Id stored', async () => {
    await wipe();
    const [fail2, poison, ok] = await addBatch(false, ['a_fail2.jpg', 'b_poison.jpg', 'c_ok.jpg']);
    await runUntilDone();
    const rows = Object.fromEntries(
      (await pool.query(`SELECT id, status, original_status, attempts, x_upstream, request_id, gross_c, conf_pct, error_message, raw_text, dispatch_seq::int AS seq FROM items`)).rows.map((r) => [r.id, r]),
    );
    assert.equal(rows[fail2].status, 'OK');
    assert.equal(rows[fail2].attempts, 3);
    assert.equal(rows[fail2].gross_c, '10700');
    assert.equal(rows[fail2].conf_pct, 90);
    assert.equal(rows[fail2].error_message, null);
    assert.equal(rows[fail2].request_id, `req-${fail2.slice(0, 8)}-3`);
    assert.match(rows[fail2].x_upstream, /^10\.0\.0\.[01]:8000$/);

    assert.equal(rows[poison].status, 'ERROR');
    assert.equal(rows[poison].original_status, 'ERROR');
    assert.equal(rows[poison].attempts, 3);
    assert.equal(rows[poison].gross_c, null);
    assert.equal(rows[poison].raw_text, null);
    assert.match(rows[poison].error_message, /attempt 3\/3: HTTP 500/);
    assert.equal(rows[poison].request_id, `req-${poison.slice(0, 8)}-3`);
    assert.equal(sends.get(poison), 3, 'poison sent exactly 3 times');
    assert.equal(sends.get(fail2), 3);

    assert.equal(rows[ok].status, 'OK');
    assert.equal(rows[ok].attempts, 1);
    // retries keep their first data-seq
    assert.deepEqual(Object.values(rows).map((r: any) => r.seq).sort(), [1, 2, 3]);

    const t = await pool.query(`SELECT upstream, response_count, last_ok FROM telemetry WHERE upstream LIKE '10.0.0.%' ORDER BY upstream`);
    assert.equal(t.rows.reduce((s, r) => s + r.response_count, 0), 7, '3 + 3 + 1 responses counted');
  });

  test('G5 timeout: no answer within AI timeout → 3 failed attempts → ERROR', async () => {
    await wipe();
    const [slow] = await addBatch(true, ['x_slow.jpg']);
    await runUntilDone(20_000, 300);
    const r = await pool.query(`SELECT status, attempts, error_message FROM items WHERE id = $1`, [slow]);
    assert.equal(r.rows[0].status, 'ERROR');
    assert.equal(r.rows[0].attempts, 3);
    assert.match(r.rows[0].error_message, /timeout/);
  });

  test('concurrent pickers never take the same row (FOR UPDATE SKIP LOCKED + advisory lock)', async () => {
    await wipe();
    await addBatch(false, Array.from({ length: 30 }, (_, i) => `c${i}.jpg`));
    const picks = await Promise.all(Array.from({ length: 40 }, () => pickNext(pool)));
    const got = picks.filter((p) => p !== null);
    assert.equal(got.length, 30);
    assert.equal(new Set(got.map((p) => p!.id)).size, 30);
    assert.deepEqual(got.map((p) => p!.dispatch_seq).sort((a, b) => a - b), Array.from({ length: 30 }, (_, i) => i + 1));
    // crash recovery: PROCESSING rows go back to QUEUED (attempt already counted)
    assert.equal(await recoverStale(pool), 30);
    const r = await pool.query(`SELECT count(*)::int AS n FROM items WHERE status = 'QUEUED' AND attempts = 1 AND dispatch_seq IS NOT NULL`);
    assert.equal(r.rows[0].n, 30);
  });

  test('reset: last_dispatch_seq back to 0 → next first pick is data-seq 1', async () => {
    await wipe();
    await addBatch(false, ['r1.jpg']);
    const p = await pickNext(pool);
    assert.equal(p?.dispatch_seq, 1);
  });
});
