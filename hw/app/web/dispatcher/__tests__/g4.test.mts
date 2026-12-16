/** G4 — 4:1 pick order (REQUIREMENTS G4 boundaries · DESIGN §3.2 table · V9). */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { decideG4, simulateG4, G4_MAX_URGENT_STREAK } from '../g4.ts';

describe('G4 decideG4', () => {
  test('urgent streak 3 with normal waiting → next may be urgent (streak 4)', () => {
    assert.deepEqual(decideG4({ urgentWaiting: true, normalWaiting: true, urgentStreak: 3 }), { pick: 'urgent', nextStreak: 4 });
  });
  test('urgent streak 4 with normal waiting → next must be normal (streak reset)', () => {
    assert.equal(G4_MAX_URGENT_STREAK, 4);
    assert.deepEqual(decideG4({ urgentWaiting: true, normalWaiting: true, urgentStreak: 4 }), { pick: 'normal', nextStreak: 0 });
  });
  test('no normal waiting → urgent without limit', () => {
    assert.deepEqual(decideG4({ urgentWaiting: true, normalWaiting: false, urgentStreak: 4 }), { pick: 'urgent', nextStreak: 5 });
    assert.deepEqual(decideG4({ urgentWaiting: true, normalWaiting: false, urgentStreak: 57 }), { pick: 'urgent', nextStreak: 58 });
  });
  test('no urgent waiting → normal and streak = 0', () => {
    assert.deepEqual(decideG4({ urgentWaiting: false, normalWaiting: true, urgentStreak: 2 }), { pick: 'normal', nextStreak: 0 });
  });
  test('urgent first when both wait and streak 0', () => {
    assert.deepEqual(decideG4({ urgentWaiting: true, normalWaiting: true, urgentStreak: 0 }), { pick: 'urgent', nextStreak: 1 });
  });
  test('empty queue → null', () => {
    assert.equal(decideG4({ urgentWaiting: false, normalWaiting: false, urgentStreak: 3 }).pick, null);
  });
  test('bad streak values are treated as 0', () => {
    assert.deepEqual(decideG4({ urgentWaiting: true, normalWaiting: true, urgentStreak: NaN }), { pick: 'urgent', nextStreak: 1 });
  });
});

describe('G4 sequence (data-seq)', () => {
  test('V9: normal 10 + urgent 5 + 5 → U×4 N1 U×4 N2 U×2 N3–N10', () => {
    const normal = Array.from({ length: 10 }, (_, i) => `N${i + 1}`);
    const urgent = Array.from({ length: 10 }, (_, i) => `U${i + 1}`);
    const seq = simulateG4(urgent, normal);
    assert.deepEqual(seq, [
      'U1', 'U2', 'U3', 'U4', 'N1', 'U5', 'U6', 'U7', 'U8', 'N2', 'U9', 'U10',
      'N3', 'N4', 'N5', 'N6', 'N7', 'N8', 'N9', 'N10',
    ]);
    // all urgent before normal #3
    assert.ok(seq.lastIndexOf('U10') < seq.indexOf('N3'));
  });
  test('never more than 4 urgent in a row while normal is waiting; FIFO inside each class', () => {
    for (let nu = 0; nu <= 13; nu++) {
      for (let nn = 0; nn <= 6; nn++) {
        const u = Array.from({ length: nu }, (_, i) => `U${i}`);
        const n = Array.from({ length: nn }, (_, i) => `N${i}`);
        const seq = simulateG4(u, n);
        assert.equal(seq.length, nu + nn);
        let run = 0;
        let normalLeft = nn;
        for (const x of seq) {
          if (x[0] === 'U') {
            run++;
            if (normalLeft > 0) assert.ok(run <= 4, `nu=${nu} nn=${nn}: ${seq.join(',')}`);
          } else {
            run = 0;
            normalLeft--;
          }
        }
        assert.deepEqual(seq.filter((x) => x[0] === 'U'), u);
        assert.deepEqual(seq.filter((x) => x[0] === 'N'), n);
      }
    }
  });
});
