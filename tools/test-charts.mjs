// Axis rounding in charts.js, without a browser:  node tools/test-charts.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const Viz = createRequire(import.meta.url)('../charts.js');

assert.equal(Viz.nice(1222), 2000);
assert.equal(Viz.nice(850), 1000);
assert.equal(Viz.nice(1000), 1000, 'a round value is its own top');
assert.equal(Viz.nice(0), 1, 'an empty chart still has an axis');
for (let v = 0.01; v < 1e7; v *= 1.37) assert.ok(Viz.nice(v) >= v * 0.999 && Viz.nice(v) <= v * 2.6, String(v));
assert.equal(Viz.short(9999), '$9,999');
assert.equal(Viz.short(12500), '$12.5K');
assert.equal(Viz.short(-300), '-$300');
Viz.currency(() => '€');
assert.equal(Viz.short(2.5e6), '€2.5M');
console.log('9 checks passed');
