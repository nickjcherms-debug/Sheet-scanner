// Unit checks for analysis.js (question quality, reliability, mastery, bands, trends). Run: node test/analysis_test.js
global.window = {}; require('../app/renderer/sheet.js'); require('../app/renderer/analysis.js'); const AN = window.AN, assert = require('assert');
const mk = (key, std) => ({ t: 'M', n: 4, key: [key], pts: 1, w: 1, std });
// 20 students; question 1 is miskeyed (key A, but strong students pick B), question 2 tracks ability, question 3 everyone gets right.
const a = { items: [mk(0, 'RL.1'), mk(1, 'RL.1'), mk(2, 'RL.2'), mk(3, 'RL.2'), mk(0, ''), mk(1, 'RL.3'), mk(2, 'RL.3')] };
const rows = []; for (let s = 0; s < 20; s++) { const strong = s >= 10;
  rows.push([String(100000 + s), { s: 0, p: 5, resp: [[strong ? 1 : 0], [strong || s % 3 === 0 ? 1 : 2], [2], [strong ? 3 : (s % 2 ? 3 : 0)], [s % 4 ? 0 : 1], [strong || s === 3 ? 1 : 0], [strong || s === 7 ? 2 : 0]] }]); }
const q = AN.quality(a, rows);
assert(q.items[0].flags.some(f => /Check the key/.test(f)), 'miskeyed question flagged: ' + q.items[0].flags);
assert(q.items[1].disc > .3, 'ability-tracking question discriminates: ' + q.items[1].disc);
assert(q.items[2].p === 1 && q.items[2].flags.includes('Very easy'), 'easy question flagged');
assert.deepStrictEqual(q.items[0].choices.map(c => c.count), [10, 10, 0, 0], 'choice counts');
// alpha: a perfectly consistent test (every question right iff student is strong) has alpha 1
const b = { items: [mk(0), mk(0), mk(0)] }, rb = rows.map(([id], j) => [id, { resp: [0, 1, 2].map(() => [j >= 10 ? 0 : 1]) }]);
assert(Math.abs(AN.quality(b, rb).alpha - 1) < 1e-9, 'alpha 1 for perfectly consistent items');
assert(AN.quality(b, rb.slice(0, 5)).alpha === null, 'no alpha under 10 students');
const m = AN.mastery(a, rows, 70); assert.deepStrictEqual(m.map(x => x.std), ['RL.1', 'RL.2', 'RL.3']);
const rl1 = m[0]; assert(rl1.below.length === 16, '16 students at 50% on RL.1: ' + rl1.below.length); assert(rl1.items.join() === '0,1');
assert(AN.bandOf(85, AN.DEFAULT_BANDS) === 'Exceeds' && AN.bandOf(84.9, AN.DEFAULT_BANDS) === 'Meets' && AN.bandOf(0, AN.DEFAULT_BANDS) === 'Not met');
assert.deepStrictEqual(AN.bands([90, 75, 72, 10], AN.DEFAULT_BANDS).map(x => x.count), [1, 2, 0, 1]);
const S = { assessments: [{ id: 'A1', items: a.items }, { id: 'A2', items: a.items }], results: { A1: { 123456: { s: 2, p: 5, t: 1, resp: rows[0][1].resp } }, A2: { 123456: { s: 4, p: 5, t: 2, resp: rows[15][1].resp } } }, common: {} };
assert.deepStrictEqual(AN.idTrend(S, '123456').map(x => x.pct), [40, 80], 'ID trend in date order');
assert(AN.stdTrend(S).find(x => x.std === 'RL.2').pts.length === 2, 'standard trend across tests');
S.common = { A1: { 'Ms. Lee': { rows: { 222222: { s: 5, p: 5 } }, periods: { 222222: 'P3' } } } };
const c = AN.combined(S, S.assessments[0], 'Me', [{ name: 'P1', ids: ['123456'] }]);
assert.deepStrictEqual(c.map(x => [x.teacher, x.period]), [['Me', 'P1'], ['Ms. Lee', 'P3']]);
assert.deepStrictEqual(AN.groupStats(c, x => x.teacher).map(g => [g.k, g.mean]), [['Me', 40], ['Ms. Lee', 100]]);
console.log('analysis: all checks passed');
