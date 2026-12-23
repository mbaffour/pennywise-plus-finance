// Checks for store.js and its hand-off to gamify.js. Run: node tools/test-store.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const S = require('../store.js');
const G = require('../gamify.js');
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok', name); };
const state = (over = {}) => S.normalizeState(over);
const NOW = '2026-12-23';

test('a backup from an earlier version loads with nothing lost', () => {
  const old = {
    transactions: [{ id: 'a', date: '2026-05-01', type: 'expense', amount: 12.5, category: "Mum's gifts", subcategory: 'x', merchant: 'Shop', paymentMethod: 'Cash', tags: ['t'], needWant: 'want', fixedVariable: 'variable', recurring: 'none', notes: 'n', createdAt: '2026-05-01T10:00:00.000Z' }],
    categories: ["Mum's gifts"], budgets: { Groceries: 250 }, monthlyBudget: 1400, debtTarget: 5,
    goals: [{ id: 'g', name: 'Fund', target: 1000, current: 275, deadline: '2026-12-31' }],
    rules: [{ id: 'r', field: 'merchant', text: 'HEB', category: 'Groceries', subcategory: '', needWant: 'need', fixedVariable: 'variable' }], theme: 'light', lastBackupReminder: '',
  };
  const s = state(old);
  assert.deepEqual(s.transactions, old.transactions); assert.deepEqual(s.rules, old.rules);
  assert.equal(s.budgets.Groceries, 250); assert.equal(s.monthlyBudget, 1400); assert.equal(s.goals[0].current, 275);
  assert.equal(s.theme, 'light'); assert.equal(s.debtTarget, 5); assert.ok(s.categories.includes("Mum's gifts"));
  assert.deepEqual(state(JSON.parse(JSON.stringify(s))), s);
});
test('junk becomes a clean, empty state', () => {
  for (const raw of [null, 7, 'x', [], { transactions: 'no', budgets: [1], goals: [null], rules: 4, game: 'x', budgetHistory: { bad: 1 } }]) {
    const s = state(raw); assert.equal(s.transactions.length, 0); assert.deepEqual(s.budgets, {}); assert.equal(s.rules.length, 14);
  }
  assert.equal(S.isBackup({ foo: 1 }), false); assert.equal(state({ rules: [] }).rules.length, 0);
});
test('dates: US, day-first, ISO, long form and nonsense', () => {
  assert.equal(S.parseDate('5/4/26'), '2026-05-04'); assert.equal(S.parseDate('25/12/2026'), '2026-12-25');
  assert.equal(S.parseDate('2026-12-23T23:59:00'), '2026-12-23'); assert.equal(S.parseDate('May 5, 2026'), '2026-05-05');
  assert.equal(S.parseDate('2026-02-31'), ''); assert.equal(S.parseDate('99/99/2026'), ''); assert.equal(S.parseDate('hello'), '');
});
test('money: symbols, commas, brackets and trailing minus', () => {
  assert.equal(S.parseMoney('$1,234.50'), 1234.5); assert.equal(S.parseMoney('(12.00)'), -12); assert.equal(S.parseMoney('8.10-'), -8.1); assert.equal(S.parseMoney('abc'), 0);
});
test('the sample CSV imports with the right signs', () => {
  const rows = S.parseCSV(readFileSync(new URL('../sample_transactions.csv', import.meta.url), 'utf8'));
  const r = S.readImport(rows, S.guessMapping(rows[0]), state());
  assert.equal(r.items.length, 8); assert.equal(r.items.filter((t) => t.type === 'income').length, 1); assert.equal(r.items[2].paymentMethod, 'Debit');
});
test('our own CSV export comes back identical, and is not imported twice', () => {
  const s = state({ transactions: S.sampleData(NOW).transactions });
  s.transactions[1].notes = 'has "quotes", commas\nand a line break';
  const rows = S.parseCSV(S.toCSV(s.transactions)), map = S.guessMapping(rows[0]);
  const back = S.readImport(rows, map, state());
  const strip = ({ id, createdAt, sample, ...t }) => t;
  assert.deepEqual(back.items.map(strip), s.transactions.map(strip));
  assert.equal(S.readImport(rows, map, s).duplicates, s.transactions.length);
});
test('a card export with unsigned charges can be read as expenses', () => {
  const rows = S.parseCSV('Date,Description,Amount\n12/01/2026,Cafe,4.50\n12/02/2026,Refund,-4.50');
  const r = S.readImport(rows, S.guessMapping(rows[0]), state(), { positive: 'expense' });
  assert.deepEqual(r.items.map((t) => t.type), ['expense', 'income']);
});
test('quick add', () => {
  const s = state();
  const a = S.parseQuick('47.50 groceries', s); assert.equal(a.amount, 47.5); assert.equal(a.category, 'Groceries'); assert.equal(a.merchant, '');
  const b = S.parseQuick('HEB 32', s); assert.equal(b.category, 'Groceries'); assert.equal(b.merchant, 'HEB'); assert.equal(b.needWant, 'need');
  assert.equal(S.parseQuick('+2,200 paycheck', s).type, 'income'); assert.equal(S.parseQuick('+2,200 paycheck', s).amount, 2200); assert.equal(S.parseQuick('coffee', s), null); assert.equal(S.parseQuick('0 x', s), null);
});
test('no-spend days never count days before the first record or after today', () => {
  const t = [S.normalizeTx({ date: '2026-12-20', amount: 5, type: 'expense' })];
  assert.equal(S.noSpendDays([], '2026-12-01', '2026-12-31', NOW), 0); assert.equal(S.noSpendDays(t, '2026-12-01', '2026-12-31', NOW), 3);
});
test('this month is compared with the same days of last month', () => {
  const s = state({ transactions: [['2026-11-10', 10], ['2026-11-29', 99], ['2026-12-10', 20]].map(([date, amount]) => ({ date, amount, type: 'expense' })) });
  const c = S.monthVsLast(s, NOW); assert.equal(c.now.spent, 20); assert.equal(c.last.spent, 10);
});
test('past months keep the budget they had', () => {
  const s = state({ monthlyBudget: 100 });
  assert.equal(S.rememberBudget(s, '2026-11-30'), true); assert.equal(S.rememberBudget(s, '2026-11-30'), false);
  s.monthlyBudget = 900; S.rememberBudget(s, NOW);
  assert.equal(s.budgetHistory['2026-11'].overall, 100); assert.equal(s.budgetHistory['2026-12'].overall, 900);
});
test('goals: what is needed each month', () => {
  assert.equal(S.goalPlan({ target: 100, current: 100, deadline: '' }, NOW).state, 'done'); assert.equal(S.goalPlan({ target: 100, current: 0, deadline: '2026-01-01' }, NOW).state, 'late');
  assert.equal(S.goalPlan({ target: 300, current: 0, deadline: S.addDays(NOW, 89) }, NOW).perMonth, 100);
});
test('rewards: starting rules earn nothing, amounts never matter, deleting takes XP back', () => {
  const xp = (s) => G.compute(S.gameSnapshot(s, NOW)).xp;
  assert.equal(xp(state()), 0);
  const one = (amount) => state({ transactions: [{ date: NOW, amount, type: 'income', createdAt: `${NOW}T10:00:00` }] });
  assert.equal(xp(one(1)), xp(one(1e6))); assert.ok(xp(one(1)) > 0);
  const tagged = state({ transactions: [{ date: NOW, amount: 1, needWant: 'need', createdAt: `${NOW}T10:00:00` }] });
  assert.ok(xp(tagged) > xp(one(1)));
  const ruled = state(); ruled.rules.push(S.normalizeRule({ text: 'Zed', category: 'Gas', createdAt: `${NOW}T10:00:00`, userMade: true })); assert.equal(xp(ruled), 10);
});
test('rewards: a tracked month under budget counts, category limits included', () => {
  const s = state({ transactions: Array.from({ length: 8 }, (_, i) => ({ date: `2026-11-0${i + 1}`, amount: 10, category: 'Gas', createdAt: `2026-11-0${i + 1}T10:00:00` })), budgetHistory: { '2026-11': { overall: 100, cats: { Gas: 50, Travel: 50 } } } });
  assert.equal(G.compute(S.gameSnapshot(s, NOW)).ledger.months, 50 + 150 + 10);
});
console.log(`${n} checks passed`);
