// node tools/test-receipt.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const R = createRequire(import.meta.url)('../receipt.js');
const T = '2026-12-23';
let n = 0; const test = (name, fn) => { fn(); n++; };
const names = (r) => r.items.map((i) => `${i.name}=${i.amount}`);

test('supermarket with bar codes, weights and tax letters', () => {
  const r = R.parse(`Walmart
Save money. Live better.
713-555-0100 Mgr: SAM
1234 MAIN ST
HOUSTON TX 77002
ST# 05260 OP# 009040 TE# 40 TR# 03612
GV WHOLE MLK 007874235186 F 3.48 N
BANANAS 000000004011KF
1.25 lb @ 1 lb /0.58 0.73 N
PAPER TOWELS 003700074797 12.97 X
TIDE DET 003700087455 11.94 X
SUBTOTAL 29.12
TAX 1 8.250 % 2.06
TOTAL 31.18
VISA TEND 31.18
CHANGE DUE 0.00
# ITEMS SOLD 4
12/20/26 18:42:11`, T);
  assert.equal(r.merchant, 'Walmart'); assert.equal(r.date, '2026-12-20'); assert.equal(r.total, 31.18); assert.equal(r.tax, 2.06);
  assert.deepEqual(names(r), ['Gv Whole Mlk=3.48', 'Bananas=0.73', 'Paper Towels=12.97', 'Tide Det=11.94']);
  assert.ok(Math.abs(R.gapOf(r)) < 0.01);
  assert.deepEqual(r.items.map((i) => R.kindOfItem(i.name)), ['groceries', 'groceries', 'household', 'household']);
});
test('café with tip', () => {
  const r = R.parse("Rosie's Corner Cafe\n42 Elm Street\nDec 5, 2026 9:14 AM\nServer: Ana\n2 x Latte $9.00\nBlueberry Muffin $3.75\nSubtotal $12.75\nTax $1.05\nTip $2.50\nTotal $16.30\nMastercard $16.30", T);
  assert.equal(r.merchant, "Rosie's Corner Cafe"); assert.equal(r.date, '2026-12-05'); assert.equal(r.total, 16.3); assert.equal(r.tip, 2.5);
  assert.deepEqual(names(r), ['Latte=9', 'Blueberry Muffin=3.75']); assert.equal(R.kindOfStore(r.merchant), 'eating');
});
test('total on its own line, day first, coupon, "total savings" ignored', () => {
  const r = R.parse('KROGER\n25/11/2026\nEGGS 4.29\nSHAMPOO 6.99\nCOUPON 1.00-\nSUBTOTAL\n10.28\nTAX 0.58\nTOTAL\n$10.86\nTOTAL SAVINGS 99.00', T);
  assert.equal(r.date, '2026-11-25'); assert.equal(r.total, 10.86); assert.equal(r.off, 1); assert.equal(R.gapOf(r), 0);
});
test('a misread total loses to one that agrees with the payment', () => {
  assert.equal(R.parse('ALDI\nBread 2.00\nTOTAL 82.00\nTOTAL 2.00\nDEBIT 2.00', T).total, 2);
});
test('future and nonsense dates are not used', () => {
  assert.equal(R.parse('Shop\n12/30/26', T).date, ''); assert.equal(R.parse('Shop\n45/45/26', T).date, '');
});
test('rubbish and empty text give an empty receipt', () => {
  for (const t of ['', null, '~~ |||\n%%\n12345']) { const r = R.parse(t, T); assert.equal(r.total, 0); assert.deepEqual(r.items, []); }
});
test('entries always add up to the total', () => {
  const items = [{ name: 'a', amount: 3.33, category: 'G' }, { name: 'b', amount: 3.33, category: 'H' }, { name: 'c', amount: 3.33, category: 'S' }];
  for (const [tax, off, total] of [[0.82, 0, 10.81], [0, 1, 8.99], [0, 0, 20], [0, 0, 5], [0.07, 0, 10.06]]) {
    const out = R.split({ total, tax, off, items }, 'M'), sum = out.reduce((x, e) => x + Math.round(e.amount * 100), 0);
    assert.equal(sum, Math.round(total * 100)); assert.equal(out.flatMap((e) => e.items).length, 3);
  }
  assert.deepEqual(R.split({ total: 9, items: [] }, 'M'), [{ category: 'M', amount: 9, items: [] }]);
  assert.equal(R.split({ total: 20, items }, 'M').find((e) => e.category === 'M').amount, 10.01);
});
test('specks after prices, half-read units, products that name two things', () => {
  const r = R.parse('Corner Market\nMILK GALLON 3.42 E\nRED ONIONS 1\n1.25 tb @ 1 1b /0.58 0.73 N i\n2 Xx Latte $9.00 §\nTax $2.00 4\nTotal $15.15 3', T);
  assert.deepEqual(names(r), ['Milk Gallon=3.42', 'Red Onions=0.73', 'Latte=9']); assert.equal(r.tax, 2); assert.equal(r.total, 15.15);
  for (const [n, k] of [['Milk Gallon', 'groceries'], ['Dish Soap', 'household'], ['Hand Soap', 'personal'], ['Peanut Butter Cups', 'groceries'], ['Cat Food', 'pets'], ['Blorp', '']]) assert.equal(R.kindOfItem(n), k, n);
});
test('history: last category, repeats, purchases', () => {
  const past = [{ merchant: 'HEB', date: '2026-12-01', amount: 3, category: 'G', receiptId: 'x', items: [{ name: 'Oat Milk', amount: 3 }] }, { merchant: 'HEB', date: '2026-12-01', amount: 2, category: 'H', receiptId: 'x' },
    { merchant: 'HEB', date: '2026-12-08', amount: 3.5, category: 'Z', items: [{ name: 'OAT MILK', amount: 3.5 }] }];
  assert.equal(R.lastCategory(past, 'oat milk'), 'Z'); assert.equal(R.lastCategory(past, 'eggs'), undefined);
  assert.ok(R.alreadyHave(past, { merchant: 'heb', date: '2026-12-01', total: 5 })); assert.ok(!R.alreadyHave(past, { merchant: 'heb', date: '2026-12-01', total: 3 }));
  assert.equal(R.lastAt(past, 'heb'), 'Z'); assert.equal(R.lastAt(past.slice(0, 2), 'heb'), undefined);
  const [p] = R.purchases(past); assert.equal(p.times, 2); assert.equal(p.total, 6.5); assert.equal(p.last, 3.5);
});
console.log(`${n} checks passed`);
