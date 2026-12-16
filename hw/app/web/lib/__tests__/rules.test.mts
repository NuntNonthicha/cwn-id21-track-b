/**
 * Unit tests for every boundary in hw/docs/TEST-DATA.md that is decided by pure rule code.
 * Run:  node --no-warnings --test web/lib/__tests__/
 *
 * Status checks follow process.env.BUG_MODE (default 0 → all pass).
 * With BUG_MODE=1 exactly the 3 boundary cases of BUGS-SECRET.md fail: TC-R1-2 · TC-R2-2 · G6 P+n=200.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  classify, computeM, computeD, parseModelContent, parseMoneyToCents, normalizeText, computeConfPct,
  finalStatus, worstStatus, checkBatchSize, checkFileSize, checkFile, detectImageType, checkUrgent, validateBatch,
  checkCapacity, retryAfterSeconds, checkOverrideReason, validateOverride, codePointLength, okRateTenths,
  okRateText, formatOkRate, isRed, alertFlag, bangkokDate, bangkokDayRangeUtc, buildReportRows, reportToCsv,
  type Answer, type UploadedFile, type ReportItem,
} from '../rules.ts';
import { mockContent, mockLogprobs, centsToText } from './fixtures.mts';

function viaMock(file: string): { answer: Answer; conf: number | null } {
  const content = mockContent(file);
  const answer = parseModelContent(content);
  assert.ok(answer, `content parses: ${content}`);
  return { answer, conf: computeConfPct(mockLogprobs(content)) };
}
const ans = (p: Partial<Answer>): Answer => ({
  invoice_no: 'A1', invoice_date: '01/01/2020', seller: 'S', client: 'C',
  net_c: 10000, vat_c: 700, gross_c: 10700, ...p,
});

// ── TEST-DATA §1 · R1–R4 · G7 · Mock ──────────────────────────────────────────
const TABLE_1: Array<[string, string, [number | null, number | null, number | null, number], number | null, string]> = [
  ['TC-R1-1', 'n10000_v700_g10700_m0.jpg', [10000, 700, 10700, 0], 0, 'OK'],
  ['TC-R1-2', 'n10000_v700_g10701_m0.jpg', [10000, 700, 10701, 0], 1, 'OK'],
  ['TC-R1-3', 'n10000_v700_g10702_m0.jpg', [10000, 700, 10702, 0], 2, 'ALERT'],
  ['TC-R1-4', 'n10000_v700_g10698_m0.jpg', [10000, 700, 10698, 0], 2, 'ALERT'],
  ['TC-R2-1', 'n934579_v65420_g999999_m0.jpg', [934579, 65420, 999999, 0], 0, 'OK'],
  ['TC-R2-2', 'n934579_v65421_g1000000_m0.jpg', [934579, 65421, 1000000, 0], 0, 'WARN'],
  ['TC-R2-3', 'n934579_v65422_g1000001_m0.jpg', [934579, 65422, 1000001, 0], 0, 'WARN'],
  ['TC-R3-1', 'n10000_v700_g10700_m0.jpg', [10000, 700, 10700, 0], 0, 'OK'],
  ['TC-R3-2', 'n10000_v700_g10700_m1.jpg', [10000, 700, 10700, 1], 0, 'WARN'],
  ['TC-R3-3', 'n10000_v700_g10700_m2.jpg', [10000, 700, 10700, 2], 0, 'ALERT'],
  ['TC-R4-1', 'n0_v0_g0_m0.jpg', [0, 0, null, 0], null, 'INVALID'],
  ['TC-R4-2', 'n1_v0_g1_m0.jpg', [1, 0, 1, 0], 0, 'OK'],
  ['TC-R4-3', 'n2_v0_g2_m0.jpg', [2, 0, 2, 0], 0, 'OK'],
  ['TC-PRI-1', 'n934579_v65421_g1000000_m2.jpg', [934579, 65421, 1000000, 2], 0, 'ALERT'],
  ['TC-PRI-2', 'n10000_v700_g0_m2.jpg', [10000, 700, null, 2], null, 'INVALID'],
  ['TC-PRI-3', 'n934579_v65421_g1000002_m0.jpg', [934579, 65421, 1000002, 0], 2, 'ALERT'],
  ['TC-MOCK-1', 'scan.jpg', [10000, 700, 10700, 0], 0, 'OK'],
  ['TC-MOCK-2', 'n10000_v700_g10702_m0_a.jpg', [10000, 700, 10702, 0], 2, 'ALERT'],
  ['TC-MOCK-3', 'n10000_v700_g10700_m5.jpg', [10000, 700, 10700, 0], 0, 'OK'],
  ['TC-G5-1', 'n10000_v700_g10700_m0_ok.jpg', [10000, 700, 10700, 0], 0, 'OK'],
  ['TC-G5-2', 'n10000_v700_g10700_m0_fail2.jpg', [10000, 700, 10700, 0], 0, 'OK'],
];

describe('TEST-DATA §1 · R1–R4 · G7 via mock content', () => {
  for (const [id, file, [net, vat, gross, m], d, expected] of TABLE_1) {
    test(`${id} ${file} → ${expected}`, () => {
      const { answer, conf } = viaMock(file);
      assert.deepEqual([answer.net_c, answer.vat_c, answer.gross_c, computeM(answer)], [net, vat, gross, m]);
      assert.equal(computeD(answer), d);
      assert.equal(conf, 90, 'conf_pct = 90 for every mock row');
      assert.equal(classify(answer).status, expected);
    });
  }
  test('raw.text example for n934579_v65421_g1000000_m2 matches TEST-DATA', () => {
    assert.equal(
      mockContent('n934579_v65421_g1000000_m2.jpg'),
      '{"invoice_no": null, "invoice_date": null, "seller": "MOCK", "client": "MOCK", "net": "$ 9 345,79", "vat": "$ 654,21", "gross": "$ 10 000,00"}',
    );
    assert.equal(centsToText(10700), '$ 107,00');
  });
  test('R3-2 sets invoice_no null · R3-3 sets invoice_no + invoice_date null', () => {
    const a1 = viaMock('n10000_v700_g10700_m1.jpg').answer;
    assert.equal(a1.invoice_no, null);
    assert.equal(a1.invoice_date, 'MOCK');
    const a2 = viaMock('n10000_v700_g10700_m2.jpg').answer;
    assert.deepEqual([a2.invoice_no, a2.invoice_date, a2.seller, a2.client], [null, null, 'MOCK', 'MOCK']);
  });
});

// ── TEST-DATA §1.1 · direct classify() unit tests ────────────────────────────
describe('TEST-DATA §1.1 · classify() direct', () => {
  test('UT-R4-1 gross_c=0 → INVALID', () => {
    assert.equal(classify(ans({ net_c: 0, vat_c: 0, gross_c: 0 })).status, 'INVALID');
  });
  test('UT-R4-2 gross_c=-100 → INVALID', () => {
    assert.equal(classify(ans({ net_c: -100, vat_c: 0, gross_c: -100 })).status, 'INVALID');
  });
  test('R4 line: gross_c=1 → OK (not INVALID)', () => {
    assert.equal(classify(ans({ net_c: 1, vat_c: 0, gross_c: 1 })).status, 'OK');
  });
  test('UT-R1-1 net_c=null → D not computable → OK', () => {
    const a = ans({ net_c: null, vat_c: 700, gross_c: 10702 });
    assert.equal(computeD(a), null);
    assert.equal(classify(a).status, 'OK');
  });
  test('UT-CONV-1 money conversion', () => {
    assert.equal(parseMoneyToCents('$ 192,81'), 19281);
    assert.equal(parseMoneyToCents('$ 8 825,67'), 882567);
    assert.equal(parseMoneyToCents('abc'), null);
  });
  test('UT-CONV-1 extra: rounding, empties, odd inputs', () => {
    assert.equal(parseMoneyToCents('$ 10 000,00'), 1000000);
    assert.equal(parseMoneyToCents('$1,5'), 150);
    assert.equal(parseMoneyToCents('$ 0,005'), 1); // × 100 rounded half up
    assert.equal(parseMoneyToCents('$ 0,004'), 0);
    assert.equal(parseMoneyToCents('$ 12'), 1200);
    assert.equal(parseMoneyToCents('-$ 1,00'), -100);
    assert.equal(parseMoneyToCents(''), null);
    assert.equal(parseMoneyToCents('$'), null);
    assert.equal(parseMoneyToCents('1,234,56'), null);
    assert.equal(parseMoneyToCents(null), null);
    assert.equal(parseMoneyToCents(8825.67), 882567);
  });
  test('UT-CONV-2 blank header text → null and counted in M', () => {
    assert.equal(normalizeText('   '), null);
    assert.equal(normalizeText('  X1 '), 'X1');
    const a = parseModelContent('{"invoice_no": "   ", "invoice_date": "1/1/2020", "seller": "S", "client": "C", "net": "$ 100,00", "vat": "$ 7,00", "gross": "$ 107,00"}')!;
    assert.equal(a.invoice_no, null);
    assert.equal(computeM(a), 1);
    assert.equal(classify(a).status, 'WARN');
  });
  test('G7 ordering INVALID > ALERT > WARN > OK', () => {
    assert.equal(worstStatus('OK', 'WARN'), 'WARN');
    assert.equal(worstStatus('WARN', 'ALERT', 'OK'), 'ALERT');
    assert.equal(worstStatus('ALERT', 'INVALID'), 'INVALID');
    assert.equal(worstStatus(), 'OK');
    assert.equal(classify(ans({ invoice_no: null, gross_c: 1000000, net_c: 1000000, vat_c: 0 })).status, 'WARN'); // R2 + R3(M1)
    assert.equal(classify(ans({ net_c: 1, vat_c: 1, gross_c: 0, invoice_no: null })).status, 'INVALID');
    assert.deepEqual(classify(ans({ gross_c: 1000002, net_c: 934579, vat_c: 65421 })).rules, ['R1', 'R2']);
  });
  test('finalStatus(null) → ERROR (G5 exhausted)', () => {
    assert.equal(finalStatus(null), 'ERROR');
    assert.equal(finalStatus(ans({})), 'OK');
  });
});

// ── G5 · broken JSON / conf_pct (TC-G5-5 + DESIGN §2.4) ──────────────────────
describe('G5 parse failures · conf_pct', () => {
  test('TC-G5-5 broken JSON content → null (failed attempt)', () => {
    assert.equal(parseModelContent('{"invoice_no": "1"'), null);
    assert.equal(parseModelContent('[1,2]'), null);
    assert.equal(parseModelContent('null'), null);
    assert.equal(parseModelContent(undefined), null);
  });
  test('conf_pct from the DESIGN example tokens', () => {
    const tokens = [
      { token: '{"invoice_no": "1", "gross": "', logprob: -0.0001 },
      { token: '$', logprob: -0.005 },
      { token: ' 8', logprob: -0.0102 },
      { token: ' 825', logprob: -0.0089 },
      { token: ',67', logprob: -0.0074 },
      { token: '"}', logprob: -0.0001 },
    ];
    assert.equal(computeConfPct(tokens), Math.floor(Math.exp(-0.005 - 0.0102 - 0.0089 - 0.0074) * 100)); // 96
  });
  test('conf_pct for gross null uses the `null` tokens · only gross key counts', () => {
    const tokens = [
      { token: '{"net": "$ 1,00", "gross": ', logprob: -5 },
      { token: 'nu', logprob: Math.log(0.5) },
      { token: 'll', logprob: 0 },
      { token: '}', logprob: -3 },
    ];
    assert.equal(computeConfPct(tokens), 50);
  });
  test('no logprobs → null (failed attempt) · clamp 0–100', () => {
    assert.equal(computeConfPct([]), null);
    assert.equal(computeConfPct(null), null);
    assert.equal(computeConfPct([{ token: '{"net": 1}', logprob: 0 }]), null);
    assert.equal(computeConfPct([{ token: '{"gross": "', logprob: 0 }, { token: '1', logprob: 0 }, { token: '"}', logprob: 0 }]), 100);
    assert.equal(computeConfPct([{ token: '{"gross": "', logprob: 0 }, { token: '1', logprob: -50 }, { token: '"}', logprob: 0 }]), 0);
  });
});

// ── TEST-DATA §3 · G1 · G2 · G3 ───────────────────────────────────────────────
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const file = (name: string, size = 1000, head: Uint8Array = JPG): UploadedFile => ({ name, size, head });
const files = (n: number) => Array.from({ length: n }, (_, i) => file(`n10000_v700_g10700_m0_${i}.jpg`));

describe('G1 batch size', () => {
  test('0 → reject · 1 → accept · 30 → accept · 31 → reject', () => {
    assert.equal(checkBatchSize(0).ok, false);
    assert.equal(checkBatchSize(1).ok, true);
    assert.equal(checkBatchSize(30).ok, true);
    assert.equal(checkBatchSize(31).ok, false);
    assert.equal(validateBatch(files(0), false).ok, false);
    assert.equal(validateBatch(files(30), false).ok, true);
    const r = validateBatch(files(31), false);
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.rule, 'G1');
  });
});

describe('G2 file type and size', () => {
  test('5,242,879 → accept · 5,242,880 → accept · 5,242,881 → reject', () => {
    assert.equal(checkFileSize(5_242_879).ok, true);
    assert.equal(checkFileSize(5_242_880).ok, true);
    assert.equal(checkFileSize(5_242_881).ok, false);
  });
  test('magic bytes, not extension', () => {
    assert.equal(detectImageType(JPG), 'jpg');
    assert.equal(detectImageType(PNG), 'png');
    assert.equal(detectImageType(new TextEncoder().encode('not a real jpeg')), null);
    assert.equal(detectImageType(new TextEncoder().encode('%PDF-1.7\n')), null);
    assert.equal(detectImageType(new Uint8Array([0xff, 0xd8])), null);
  });
  test('whole batch rejected when one file is bad (paired with a good file)', () => {
    const good = file('n10000_v700_g10700_m0_x.jpg');
    assert.equal(validateBatch([file('under5mb.png', 5_242_879, PNG), good], false).ok, true);
    assert.equal(validateBatch([file('exact5mb.png', 5_242_880, PNG), good], false).ok, true);
    assert.equal(validateBatch([file('over5mb.png', 5_242_881, PNG), good], false).ok, false);
    assert.equal(validateBatch([file('fake.jpg', 15, new TextEncoder().encode('not a real jpeg')), good], false).ok, false);
    assert.equal(validateBatch([file('invoice.pdf', 900, new TextEncoder().encode('%PDF-1.4')), good], false).ok, false);
    assert.equal(checkFile(file('empty.jpg', 0)).ok, false);
  });
});

describe('G3 urgent batch', () => {
  test('urgent 4 → accept · 5 → accept · 6 → reject · normal 6 → accept', () => {
    assert.equal(checkUrgent(4, true).ok, true);
    assert.equal(checkUrgent(5, true).ok, true);
    assert.equal(checkUrgent(6, true).ok, false);
    assert.equal(checkUrgent(6, false).ok, true);
    assert.equal(validateBatch(files(5), true).ok, true);
    const r = validateBatch(files(6), true);
    assert.equal(!r.ok && r.rule, 'G3');
  });
});

// ── TEST-DATA §3 · G6 ─────────────────────────────────────────────────────────
describe('G6 capacity 429', () => {
  test('P + n = 199 → accept', () => assert.deepEqual(checkCapacity(198, 1, false), { ok: true }));
  test('P + n = 200 → accept', () => assert.deepEqual(checkCapacity(199, 1, false), { ok: true }));
  test('P + n = 201 → 429 Retry-After 60', () => {
    const r = checkCapacity(200, 1, false);
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.status, 429);
    assert.equal(!r.ok && r.retryAfter, 60);
  });
  test('P = 200: normal 8 (208) → 60 · normal 9 (209) → 120 · urgent 5 → accept', () => {
    const r8 = checkCapacity(200, 8, false);
    const r9 = checkCapacity(200, 9, false);
    assert.equal(!r8.ok && r8.retryAfter, 60);
    assert.equal(!r9.ok && r9.retryAfter, 120);
    assert.deepEqual(checkCapacity(200, 5, true), { ok: true });
    assert.deepEqual(checkCapacity(1000, 5, true), { ok: true });
  });
  test('Retry-After formula max(60, ceil((P+n-200)/8)*60)', () => {
    assert.equal(retryAfterSeconds(200, 0), 60);
    assert.equal(retryAfterSeconds(200, 16), 120);
    assert.equal(retryAfterSeconds(200, 17), 180);
    assert.equal(retryAfterSeconds(170, 30), 60);
  });
});

// ── TEST-DATA §3 · G8 ─────────────────────────────────────────────────────────
describe('G8 override', () => {
  test('reason " 123456789 " (9) → reject · 10 → accept · 11 → accept', () => {
    assert.equal(checkOverrideReason(' 123456789 ').ok, false);
    assert.equal(checkOverrideReason(' 1234567890 ').ok, true);
    assert.equal(checkOverrideReason(' 12345678901 ').ok, true);
  });
  test('Thai reason counted as Unicode code points', () => {
    assert.equal(codePointLength('ตรวจต้นฉบับแล้ว'), 15);
    assert.equal(checkOverrideReason('ตรวจต้นฉบับแล้ว').ok, true);
    assert.equal(codePointLength('😀😀😀😀😀😀😀😀😀'), 9); // 18 UTF-16 units
    assert.equal(checkOverrideReason('😀😀😀😀😀😀😀😀😀').ok, false);
    assert.equal(checkOverrideReason(undefined).ok, false);
  });
  test('only reviewer may override (staff / admin → G12)', () => {
    assert.equal(validateOverride('reviewer', 'OK', ' 1234567890 ').ok, true);
    const s = validateOverride('staff', 'OK', ' 1234567890 ');
    const a = validateOverride('admin', 'OK', ' 1234567890 ');
    assert.equal(!s.ok && s.rule, 'G12');
    assert.equal(!a.ok && a.rule, 'G12');
    assert.equal(validateOverride('reviewer', 'ERROR', ' 1234567890 ').ok, false);
    assert.equal(validateOverride('reviewer', 'QUEUED', ' 1234567890 ').ok, false);
    assert.equal(validateOverride('reviewer', 'WARN', ' 123456789 ').ok, false);
  });
});

// ── TEST-DATA §3 · G9 · G10 · G11 ─────────────────────────────────────────────
describe('G9 ok_rate · G10 red', () => {
  test('denominator 10,000: OK 7,994 / 7,995 / 7,996 → 79.9 / 80.0 / 80.0', () => {
    assert.equal(okRateText(7994, 10000 - 7994, 0), '79.9');
    assert.equal(okRateText(7995, 10000 - 7995, 0), '80.0');
    assert.equal(okRateText(7996, 10000 - 7996, 0), '80.0');
  });
  test('(107,27) → 79.9 red · (4,1) → 80.0 none · (109,27) → 80.1 none', () => {
    const t1 = okRateTenths(107, 27, 0);
    const t2 = okRateTenths(4, 1, 0);
    const t3 = okRateTenths(109, 27, 0);
    assert.deepEqual([formatOkRate(t1), alertFlag(t1)], ['79.9', 'red']);
    assert.deepEqual([formatOkRate(t2), alertFlag(t2)], ['80.0', 'none']);
    assert.deepEqual([formatOkRate(t3), alertFlag(t3)], ['80.1', 'none']);
    assert.deepEqual([formatOkRate(okRateTenths(3, 2, 0)), alertFlag(okRateTenths(3, 2, 0))], ['60.0', 'red']);
  });
  test('G10 line 79.9 red · 80.0 none · 80.1 none · NA none', () => {
    assert.equal(isRed(799), true);
    assert.equal(isRed(800), false);
    assert.equal(isRed(801), false);
    assert.equal(isRed(null), false);
    assert.equal(alertFlag(null), 'none');
  });
  test('denominator 0 → NA · 100.0 · 50.0 · ALERT counted in denominator', () => {
    assert.equal(okRateText(0, 0, 0), 'NA');
    assert.equal(okRateText(1, 0, 0), '100.0');
    assert.equal(okRateText(1, 1, 0), '50.0');
    assert.equal(okRateText(1, 0, 1), '50.0');
    assert.equal(okRateText(0, 1, 0), '0.0');
  });
});

describe('Daily report rows (G9 progression · Asia/Bangkok day · G11 CSV)', () => {
  const day = '2026-12-16';
  const at = '2026-12-16T03:00:00Z'; // 10:00 Bangkok
  test('U1 sequence INVALID+ERROR → +OK → +WARN: NA/2 → 100.0/3 → 50.0/4', () => {
    const items: ReportItem[] = [
      { unit: 'U1', status: 'INVALID', created_at: at },
      { unit: 'U1', status: 'ERROR', created_at: at },
    ];
    const u1 = () => buildReportRows(items, day)[0];
    assert.deepEqual([u1().ok_rate, u1().total, u1().alert_flag], ['NA', 2, 'none']);
    items.push({ unit: 'U1', status: 'OK', created_at: at });
    assert.deepEqual([u1().ok_rate, u1().total], ['100.0', 3]);
    items.push({ unit: 'U1', status: 'WARN', created_at: at });
    assert.deepEqual([u1().ok_rate, u1().total], ['50.0', 4]);
    // queued/processing items are not final → not counted in total
    items.push({ unit: 'U1', status: 'QUEUED', created_at: at }, { unit: 'U1', status: 'PROCESSING', created_at: at });
    assert.equal(u1().total, 4);
    // U2 row still exists, empty → NA / none
    const u2 = buildReportRows(items, day)[1];
    assert.deepEqual([u2.unit, u2.total, u2.ok_rate, u2.alert_flag], ['U2', 0, 'NA', 'none']);
  });
  test('day boundary in Asia/Bangkok (UTC+7)', () => {
    assert.equal(bangkokDate('2026-12-15T16:59:59.999Z'), '2026-12-15');
    assert.equal(bangkokDate('2026-12-15T17:00:00Z'), '2026-12-16');
    assert.equal(bangkokDate('2026-12-16T16:59:59Z'), '2026-12-16');
    const r = bangkokDayRangeUtc('2026-12-16');
    assert.equal(r.start.toISOString(), '2026-12-15T17:00:00.000Z');
    assert.equal(r.end.toISOString(), '2026-12-16T17:00:00.000Z');
    const rows = buildReportRows(
      [
        { unit: 'U1', status: 'OK', created_at: '2026-12-15T16:59:59Z' }, // 2026-12-15 Bangkok
        { unit: 'U1', status: 'OK', created_at: '2026-12-15T17:00:00Z' }, // 2026-12-16 Bangkok
      ],
      day,
    );
    assert.equal(rows[0].total, 1);
  });
  test('G11 CSV header order and values match rows', () => {
    const rows = buildReportRows(
      [
        { unit: 'U1', status: 'OK', created_at: at },
        { unit: 'U1', status: 'ALERT', created_at: at },
        { unit: 'U2', status: 'INVALID', created_at: at },
      ],
      day,
    );
    const csv = reportToCsv(rows).trimEnd().split('\n');
    assert.equal(csv[0], 'date,unit,total,ok,warn,alert,invalid,error,ok_rate');
    assert.equal(csv[1], '2026-12-16,U1,2,1,0,1,0,0,50.0');
    assert.equal(csv[2], '2026-12-16,U2,1,0,0,0,1,0,NA');
  });
});
