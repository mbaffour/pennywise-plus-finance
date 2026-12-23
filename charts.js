'use strict';
// ═══════════════════════════════════════════════════════════════════
// charts.js   |   Every chart, with no library
// ═══════════════════════════════════════════════════════════════════
// The same file ships in PennyWise+ and PennyWise+ Finance: change both together.
//
// Charts are HTML and SVG coloured by CSS variables (charts.css), so they follow the
// theme by themselves. Each one:
//   - answers to mouse, touch and arrow keys, with one shared tooltip;
//   - carries a table for screen readers;
//   - moves only when its numbers change, from the old values to the new ones.
// Names come from people's own records, so they are written with textContent.

const Viz = (() => {
  const last = new Map();                 // chart key → the values it showed before
  let unit = () => '$';                   // the currency on the axes
  const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frame = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => requestAnimationFrame(fn)) : fn());

  function h(tag, cls = '', text = null, ...kids) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    e.append(...kids);
    return e;
  }
  function s(tag, at, ...kids) {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in at) e.setAttribute(k, at[k]);
    e.append(...kids);
    return e;
  }
  const el = (x) => (typeof x === 'string' ? document.getElementById(x) : x);
  const start = (host, cls) => { hide(); host.replaceChildren(); host.classList.add('vz', cls); return host; };
  const short = (v) => { const a = Math.abs(v), sign = v < 0 ? '-' : ''; return sign + unit() + (a >= 1e6 ? `${+(a / 1e6).toFixed(1)}M` : a >= 1e4 ? `${+(a / 1e3).toFixed(1)}K` : Math.round(a).toLocaleString('en-US')); };

  // A round number at or above v, so the axis reads 0 / 500 / 1,000.
  function nice(v) {
    if (!(v > 0)) return 1;
    const p = 10 ** Math.floor(Math.log10(v));
    return [1, 2, 2.5, 4, 5, 8, 10].map((k) => k * p).find((n) => n >= v * 0.9999);
  }

  // Top, middle, zero and bottom, less any that would sit on top of another.
  function ticks(top, low) {
    const out = [];
    for (const v of [0, top, -low, top / 2]) if (!out.some((x) => Math.abs(x - v) < (top + low) * 0.14)) out.push(v);
    return out;
  }

  function table(host, caption, head, rows) {
    const t = h('table', 'vz-table'), tr = (cells, tag) => h('tr', '', null, ...cells.map((c) => h(tag, '', c)));
    t.append(h('caption', '', caption), h('thead', '', null, tr(head, 'th')), h('tbody', '', null, ...rows.map((r) => tr(r, 'td'))));
    host.append(h('div', 'vz-sr', null, t));
  }

  // ── Tooltip ────────────────────────────────────────────────────
  let tip = null;
  function show(x, y, title, rows) {
    if (!tip || !tip.isConnected) { tip = h('div', 'vz-tip'); tip.setAttribute('role', 'status'); document.body.append(tip); }
    tip.replaceChildren(h('span', 'vz-tip-t', title), ...rows.map(([value, name, tone]) => {
      const key = h('i', `vz-line ${tone || ''}`); if (/^#/.test(tone || '')) { key.className = 'vz-line'; key.style.background = tone; }
      return h('div', '', null, ...(tone ? [key] : []), h('b', '', value), h('span', '', name));
    }));
    tip.classList.add('on');
    const w = tip.offsetWidth, tall = tip.offsetHeight, gap = 14;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, x + gap + w > innerWidth - 8 ? x - gap - w : x + gap))}px`;
    tip.style.top = `${Math.max(8, y - tall - gap < 8 ? y + gap : y - tall - gap)}px`;
  }
  const hide = () => tip?.classList.remove('on');
  if (typeof addEventListener === 'function') { addEventListener('scroll', hide, { passive: true, capture: true }); addEventListener('hashchange', hide); }

  // Pointer and arrow keys choose a position along the chart. The whole plot is the target.
  function track(plot, n, at, pick, { label }) {
    let now = null;
    const set = (i, x, y) => { if (i === now && x === undefined) return; now = i; pick(i, x, y); };
    const clear = () => { now = null; pick(null); hide(); };
    const find = (e) => { const r = plot.getBoundingClientRect(); return at((e.clientX - r.left) / (r.width || 1)); };
    plot.tabIndex = 0; plot.setAttribute('role', 'group'); plot.setAttribute('aria-label', `${label}. Use the arrow keys to read each value.`);
    plot.addEventListener('pointermove', (e) => set(find(e), e.clientX, e.clientY));
    plot.addEventListener('pointerdown', (e) => set(find(e), e.clientX, e.clientY));
    plot.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') clear(); });
    plot.addEventListener('blur', clear);
    plot.addEventListener('keydown', (e) => {
      const to = { ArrowRight: (now ?? -1) + 1, ArrowLeft: (now ?? n) - 1, Home: 0, End: n - 1 }[e.key];
      if (e.key === 'Escape') { clear(); return; }
      if (to === undefined) return;
      e.preventDefault(); set(Math.max(0, Math.min(n - 1, to)));
    });
  }
  const spot = (plot, fx, fy = 0.2) => { const r = plot.getBoundingClientRect(); return [r.left + r.width * fx, r.top + r.height * fy]; };

  // The figure above a chart. Pointing at the chart changes it, so the number is read
  // in the same place every time.
  function headline(host, head) {
    if (!head) return () => {};
    const a = h('span', 'vz-h-l'), b = h('b', 'vz-h-v'), c = h('span', 'vz-h-n'), box = h('div', 'vz-head', null, a, h('div', '', null, b, c));
    host.append(box);
    const put = (i) => { const [l, v, n] = head(i); a.textContent = l; b.textContent = v; c.textContent = n || ''; };
    put(null); return put;
  }
  function legend(host, series) { if (series.length > 1) host.append(h('div', 'vz-legend', null, ...series.map((x) => h('span', '', null, h('i', `vz-key ${x.tone}`), x.name)))); }
  function axis(labels, centre) {
    const box = h('div', 'vz-x'), every = Math.ceil(labels.length / 7);
    labels.forEach((l, i) => { if (i % every) return; const t = h('span', '', l), f = centre ? (i + 0.5) / labels.length : labels.length > 1 ? i / (labels.length - 1) : 0; t.style.left = `${f * 100}%`; if (!centre && i === 0) t.className = 'first'; if (!centre && i === labels.length - 1) t.className = 'last'; box.append(t); });
    return box;
  }

  // ── Columns ────────────────────────────────────────────────────
  // { key, name, labels, titles?, series: [{ name, tone, values }], fmt, head?(i) → [label, value, note] }
  function columns(where, { key, name, labels, titles = labels, series, fmt, head, height = 180 }) {
    const host = start(el(where), 'vz-columns'), n = labels.length, all = series.flatMap((x) => x.values);
    const up = Math.max(0, ...all), down = Math.max(0, ...all.map((v) => -v)), top = up || !down ? nice(up) : 0, low = down ? nice(down) : 0, whole = top + low;
    const old = last.get(key), same = old && old.length === all.length;
    const put = headline(host, head); legend(host, series);
    const plot = h('div', 'vz-plot'), zero = (low / whole) * 100; plot.style.height = `${height}px`;
    for (const v of ticks(top, low)) { const g = h('span', `vz-grid${v === 0 ? ' zero' : ''}`, null, h('em', '', short(v))); g.style.bottom = `${((v + low) / whole) * 100}%`; plot.append(g); }
    const slots = h('div', `vz-slots${n > 20 ? ' tight' : ''}`), bars = [];
    labels.forEach((_, i) => {
      const slot = h('div', 'vz-slot');
      series.forEach((x, k) => {
        const v = x.values[i], b = h('i', `vz-col ${typeof x.tone === 'function' ? x.tone(v) : x.tone}${v < 0 ? ' neg' : ''}`), was = same ? old[k * n + i] : 0;
        const size = (q) => { const p = (Math.abs(q) / whole) * 100; b.style.height = `${q ? Math.max(p, 0.8) : 0}%`; };
        if (v < 0) b.style.top = `${100 - zero}%`; else b.style.bottom = `${zero}%`;
        size(calm() ? v : Math.sign(was) === Math.sign(v) ? was : 0); bars.push([() => size(v), i, was !== v]);
        slot.append(h('span', '', null, b));
      });
      slots.append(slot);
    });
    plot.append(slots); host.append(h('div', 'vz-frame', null, plot, axis(labels, true)));
    // New columns rise from left to right. Changed ones go straight to their new height.
    bars.forEach(([, i], k) => { const b = slots.querySelectorAll('.vz-col')[k]; if (!same) b.style.transitionDelay = `${Math.min(i * 14, 300)}ms`; });
    frame(() => bars.forEach(([go]) => go()));
    last.set(key, all);
    track(plot, n, (f) => Math.max(0, Math.min(n - 1, Math.floor(f * n))), (i, x, y) => {
      [...slots.children].forEach((c, k) => c.classList.toggle('on', k === i)); slots.classList.toggle('picking', i !== null); put(i);
      if (i === null) return;
      if (x === undefined) [x, y] = spot(plot, (i + 0.5) / n);
      show(x, y, titles[i], series.map((q) => [fmt(q.values[i]), q.name, typeof q.tone === 'function' ? q.tone(q.values[i]) : q.tone]));
    }, { label: name });
    table(host, name, ['', ...series.map((x) => x.name)], labels.map((_, i) => [titles[i], ...series.map((x) => fmt(x.values[i]))]));
  }

  // ── Line ───────────────────────────────────────────────────────
  // { key, name, labels, titles?, values, fmt, tick?, tone, head?, span? (positions on the axis), guide?: { name, at(i) } }
  // `rows(i)` may add lines to the tooltip.
  function line(where, { key, name, labels, titles = labels, values, fmt, tick = short, tone = 'out', head, height = 170, span = values.length, guide, rows, axes = true, step = false }) {
    const host = start(el(where), 'vz-lines'), n = values.length, W = 600, H = height;
    const max = Math.max(...values, guide ? guide.at(span - 1) : 0), min = Math.min(0, ...values), top = axes ? nice(max) : max * 1.06 || 1, low = min < 0 ? nice(-min) : 0, whole = top + low;
    const X = (i) => (span > 1 ? (i / (span - 1)) * W : W / 2), Y = (v) => H - ((v + low) / whole) * H;
    const put = headline(host, head), plot = h('div', 'vz-plot'); plot.style.height = `${H}px`;
    if (axes) for (const v of ticks(top, low)) { const g = h('span', `vz-grid${v === 0 ? ' zero' : ''}`, null, h('em', '', tick(v))); g.style.bottom = `${((v + low) / whole) * 100}%`; plot.append(g); }
    const pts = values.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    if (guide) svg.append(s('line', { class: 'vz-guide', x1: 0, x2: W, y1: Y(guide.at(0)), y2: Y(guide.at(span - 1)) }));
    svg.append(s('polygon', { class: `vz-area ${tone}`, points: `${X(0)},${Y(0)} ${pts} ${X(n - 1)},${Y(0)}` }), s('polyline', { class: `vz-stroke ${tone}`, points: pts, pathLength: 1 }));
    const hair = h('i', 'vz-hair'), dot = h('i', `vz-dot ${tone}`), move = (i) => { dot.style.left = hair.style.left = `${(X(i) / W) * 100}%`; dot.style.top = `${(Y(values[i]) / H) * 100}%`; };
    plot.append(svg, hair, dot); move(n - 1); host.append(h('div', `vz-frame${axes ? '' : ' bare'}`, null, plot, ...(labels.length ? [axis(labels, false)] : [])));
    const sig = JSON.stringify(values); if (last.get(key) !== sig && !calm()) plot.classList.add('draw'); last.set(key, sig);
    track(plot, n, (f) => Math.max(0, Math.min(n - 1, Math.round(f * (span - 1)))), (i, x, y) => {
      plot.classList.toggle('on', i !== null); move(i ?? n - 1); put(i);
      if (i === null) return;
      if (x === undefined) [x, y] = spot(plot, X(i) / W);
      show(x, y, titles[i], [[fmt(values[i]), name, tone], ...(guide ? [[fmt(guide.at(i)), guide.name, 'guide']] : []), ...(rows ? rows(i) : [])]);
    }, { label: name });
    table(host, name, ['', name], values.map((v, i) => [titles[i], fmt(v)]));
  }

  // ── Donut, with its list ───────────────────────────────────────
  // { key, name, parts: [{ name, value, color }], fmt, centre }
  function donut(where, { key, name, parts, fmt, centre }) {
    const host = start(el(where), 'vz-donut'), whole = parts.reduce((n, p) => n + p.value, 0), R = 42, C = 2 * Math.PI * R;
    if (!whole) { host.append(h('p', 'vz-none', 'Nothing to show yet.')); return; }
    const svg = s('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }), gap = parts.length > 1 ? 1.6 : 0, a = h('b'), b = h('span'), rows = [], arcs = []; let from = 0;
    const share = (p) => `${Math.round((p.value / whole) * 100)}%`;
    const pick = (i) => { arcs.forEach((x, k) => x.classList.toggle('on', k === i)); rows.forEach((x, k) => x.classList.toggle('on', k === i)); host.classList.toggle('picking', i !== null); a.textContent = i === null ? fmt(whole) : fmt(parts[i].value); b.textContent = i === null ? centre : `${parts[i].name}, ${share(parts[i])}`; };
    const list = h('ul', 'vz-list');
    parts.forEach((p, i) => {
      const len = (p.value / whole) * C, arc = s('circle', { cx: 50, cy: 50, r: R, 'stroke-dasharray': `${Math.max(0.4, len - gap)} ${C}`, 'stroke-dashoffset': -from, transform: 'rotate(-90 50 50)' });
      arc.style.stroke = p.color; from += len; arcs.push(arc); svg.append(arc);
      const key2 = h('i', 'vz-key'); key2.style.background = p.color;
      const li = h('li', '', null, key2, h('span', '', p.name), h('b', '', fmt(p.value)), h('small', '', share(p))); li.tabIndex = 0;
      for (const x of [arc, li]) { x.addEventListener('pointerenter', () => pick(i)); x.addEventListener('pointerleave', () => pick(null)); }
      li.addEventListener('focus', () => pick(i)); li.addEventListener('blur', () => pick(null)); rows.push(li); list.append(li);
    });
    host.append(h('div', 'vz-ring', null, svg, h('div', '', null, a, b)), list); list.setAttribute('aria-label', name); pick(null);
    const sig = JSON.stringify(parts.map((p) => p.value)); if (last.get(key) !== sig && !calm()) host.classList.add('draw'); else host.classList.remove('draw'); last.set(key, sig);
  }

  // ── One whole in two or three parts ────────────────────────────
  function split(where, { name, parts, fmt }) {
    const host = start(el(where), 'vz-split'), whole = parts.reduce((n, p) => n + p.value, 0);
    if (!whole) { host.append(h('p', 'vz-none', 'Nothing to show yet.')); return; }
    const row = h('div', 'vz-segs'), list = h('ul', 'vz-list'); list.setAttribute('aria-label', name);
    parts.filter((p) => p.value > 0).forEach((p) => {
      const pct = `${Math.round((p.value / whole) * 100)}%`, seg = h('i', p.tone); seg.style.flexGrow = p.value / whole;
      const tell = (e) => show(e.clientX, e.clientY, p.name, [[fmt(p.value), pct, p.tone]]);
      seg.addEventListener('pointermove', tell); seg.addEventListener('pointerleave', hide);
      row.append(seg); list.append(h('li', '', null, h('i', `vz-key ${p.tone}`), h('span', '', p.name), h('b', '', fmt(p.value)), h('small', '', pct)));
    });
    host.append(row, list);
  }

  // ── Ranked bars ────────────────────────────────────────────────
  // A row keeps its place in memory by name, so when the period changes its bar grows or shrinks from where it was.
  function bars(where, { key, name, rows, fmt, whole, tone = 'out' }) {
    const host = start(el(where), 'vz-bars'), max = Math.max(...rows.map((r) => r.value), 0) || 1, old = last.get(key) || {}, list = h('ul'); list.setAttribute('aria-label', name);
    if (!rows.length) { host.append(h('p', 'vz-none', 'Nothing to show yet.')); return; }
    const go = rows.map((r, i) => {
      const fill = h('i', tone), to = `${(r.value / max) * 100}%`; fill.style.width = calm() ? to : `${old[r.name] || 0}%`; if (!last.has(key)) fill.style.transitionDelay = `${Math.min(i * 30, 240)}ms`;
      list.append(h('li', '', null, h('span', '', r.name), h('b', '', fmt(r.value)), ...(whole ? [h('small', '', `${Math.round((r.value / whole) * 100)}%`)] : []), h('span', 'vz-track', null, fill)));
      return () => { fill.style.width = to; };
    });
    host.append(list); frame(() => go.forEach((f) => f()));
    last.set(key, Object.fromEntries(rows.map((r) => [r.name, (r.value / max) * 100])));
  }

  // ── Where the money went ───────────────────────────────────────
  // Income on the left, what became of it on the right. Ribbon widths are amounts, so both
  // sides match: what was kept is a branch of its own, and overspending comes in on the left.
  function flow(where, { key, name, income, spending, fmt, most = 7 }) {
    const host = start(el(where), 'vz-flow');
    const fold = (list, n, word) => { const l = list.filter((x) => x.value > 0).sort((a, b) => b.value - a.value); return l.length <= n ? l : [...l.slice(0, n - 1), { name: word, value: l.slice(n - 1).reduce((t, x) => t + x.value, 0) }]; };
    const got = income.reduce((n, x) => n + x.value, 0), spent = spending.reduce((n, x) => n + x.value, 0), net = got - spent;
    if (!got && !spent) { host.append(h('p', 'vz-none', 'Nothing to show yet.')); return; }
    const left = fold(income, 4, 'Other income').map((x) => ({ ...x, tone: 'in' })), right = fold(spending, most, 'Everything else').map((x) => ({ ...x, tone: 'out' }));
    if (net > 0.005) right.unshift({ name: 'Kept', value: net, tone: 'kept' }); if (net < -0.005) left.push({ name: got ? 'Overspent' : 'No income', value: -net, tone: 'short' });
    const whole = Math.max(got, spent), draw = (fixed) => {
      const w = fixed || Math.max(260, host.clientWidth || 600), small = w < 520, lab = small ? 92 : 150, labR = small ? 118 : 190, gapY = 6, minH = 38;
      // Ribbons are to scale. A tiny amount still gets a full row, so its label has room.
      const scale = 210 / whole, room = (list) => list.reduce((n, x) => n + Math.max(minH, x.value * scale) + gapY, -gapY), H = Math.max(230, room(left), room(right)), box = h('div', 'vz-flow-box'), svg = s('svg', { width: w, height: H, viewBox: `0 0 ${w} ${H}`, 'aria-hidden': 'true' }); box.style.height = `${H}px`;
      const mid = lab + (w - lab - labR) * 0.42, bar = 8, hub = whole * scale, hubY = (H - hub) / 2;
      const items = [];
      const side = (list, isLeft) => {
        const heights = list.map((x) => Math.max(1.5, x.value * scale)), slots = heights.map((q) => Math.max(minH, q)), gap = isLeft ? Math.min(60, (H - room(list)) / (list.length + 1) + gapY) : gapY;
        let at = hubY, y = (H - slots.reduce((a, b) => a + b, 0) - gap * (list.length - 1)) / 2;
        list.forEach((x, i) => {
          const hh = heights[i], cy = y + slots[i] / 2, a = [isLeft ? lab + bar : mid + bar, isLeft ? cy - hh / 2 : at], b = [isLeft ? mid : w - labR - bar, isLeft ? at : cy - hh / 2], c = (a[0] + b[0]) / 2, th = Math.max(1.5, x.value * scale);
          const p = s('path', { class: `vz-ribbon ${x.tone}`, d: `M${a[0]},${a[1]} C${c},${a[1]} ${c},${b[1]} ${b[0]},${b[1]} V${b[1] + th} C${c},${b[1] + th} ${c},${a[1] + th} ${a[0]},${a[1] + th} Z` });
          const node = s('rect', { class: `vz-node ${x.tone}`, x: isLeft ? lab : w - labR - bar, y: cy - hh / 2, width: bar, height: hh, rx: Math.min(3, hh / 2) });
          const t = h('div', `vz-flow-l ${isLeft ? 'l' : 'r'}`, null, h('b', '', fmt(x.value)), h('span', '', x.name)); t.style.top = `${cy}px`; t.style.width = `${(isLeft ? lab : labR) - 10}px`;
          const group = [p, node, t], on = (e) => { host.classList.add('picking'); group.forEach((g) => g.classList.add('on')); if (e?.clientX) show(e.clientX, e.clientY, x.name, [[fmt(x.value), isLeft ? `${Math.round((x.value / whole) * 100)}% of the total` : got ? `${Math.round((x.value / got) * 100)}% of income` : `${Math.round((x.value / whole) * 100)}% of spending`, x.tone]]); }, off = () => { host.classList.remove('picking'); group.forEach((g) => g.classList.remove('on')); hide(); };
          group.forEach((g) => { g.addEventListener('pointermove', on); g.addEventListener('pointerleave', off); });
          svg.append(p, node); items.push(t); y += slots[i] + gap; at += x.value * scale;
        });
      };
      side(left, true); side(right, false);
      svg.append(s('rect', { class: 'vz-hub', x: mid, y: hubY, width: bar, height: hub, rx: 3 })); box.append(svg, ...items); host.replaceChildren(box);
      table(host, name, ['', 'Amount'], [...left.map((x) => [x.name, fmt(x.value)]), ...right.map((x) => [x.name, fmt(x.value)])]);
    };
    draw(); host._draw = draw;
    const sig = JSON.stringify([left, right]); if (last.get(key) !== sig && !calm()) host.classList.add('draw'); else host.classList.remove('draw'); last.set(key, sig);
    if (typeof ResizeObserver === 'function') { let w = host.clientWidth; host._ro?.disconnect(); host._ro = new ResizeObserver(() => { if (!host.isConnected) { host._ro.disconnect(); return; } if (Math.abs(host.clientWidth - w) > 4) { w = host.clientWidth; host.classList.remove('draw'); draw(); } }); host._ro.observe(host); }
  }

  // Paper is narrower than most screens, and this chart is laid out in pixels.
  if (typeof addEventListener === 'function') {
    const all = (w) => document.querySelectorAll('.vz-flow').forEach((x) => x._draw?.(w));
    addEventListener('beforeprint', () => all(620)); addEventListener('afterprint', () => all());
  }

  // ── A month of days ────────────────────────────────────────────
  // { year, month (1-12), days: { 1: amount }, fmt, monday?, today? (day number; later days are left blank) }
  function calendar(where, { name, year, month, days, fmt, monday = false, today = 31 }) {
    const host = start(el(where), 'vz-cal'), n = new Date(year, month, 0).getDate(), first = (new Date(year, month - 1, 1).getDay() + (monday ? 6 : 0)) % 7;
    const spent = Object.values(days).filter((v) => v > 0).sort((a, b) => a - b), cut = (q) => spent[Math.floor(q * spent.length)] || 0, level = (v) => (!v ? 0 : 1 + [0.35, 0.65, 0.9].filter((q) => v > cut(q)).length);
    const grid = h('div', 'vz-days'), week = monday ? 'MTWTFSS' : 'SMTWTFS'; [...week].forEach((d) => grid.append(h('span', 'vz-dow', d)));
    for (let d = 1; d <= n; d++) {
      const v = days[d] || 0, later = d > today, c = h('button', later ? 'later' : `l${level(v)}`, null, h('span', '', d), ...(v ? [h('b', '', short(v))] : [])); c.type = 'button'; if (d === 1) c.style.gridColumnStart = first + 1; if (d === today) c.classList.add('today');
      const title = new Date(year, month - 1, d).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }), tell = (e) => { const r = c.getBoundingClientRect(); show(e.clientX || r.left + r.width / 2, e.clientY || r.top, title, [[v ? fmt(v) : 'No spending', '']]); };
      c.setAttribute('aria-label', `${title}: ${later ? 'still to come' : v ? fmt(v) : 'no spending'}`);
      if (later) c.disabled = true; else { c.addEventListener('pointermove', tell); c.addEventListener('focus', tell); c.addEventListener('click', tell); c.addEventListener('pointerleave', hide); c.addEventListener('blur', hide); }
      grid.append(c);
    }
    host.append(grid, h('div', 'vz-scale', null, h('span', '', 'Less'), ...[0, 1, 2, 3, 4].map((l) => h('i', `l${l}`)), h('span', '', 'More')));
  }

  // ── A number that rolls to its new value ───────────────────────
  // Only when it changed since it was last shown: opening a page is not news.
  function count(where, key, to, fmt) {
    const node = el(where); if (!node) return;
    const from = last.get(`n:${key}`); last.set(`n:${key}`, to);
    if (from === undefined || from === to || calm() || typeof performance === 'undefined') { node.textContent = fmt(to); return; }
    const t0 = performance.now(), run = (t) => {
      const p = Math.min(1, Math.max(0, (t - t0) / 500)), k = 1 - (1 - p) ** 4;
      if (!node.isConnected) return;
      node.textContent = fmt(p === 1 ? to : from + (to - from) * k); if (p < 1) requestAnimationFrame(run);
    };
    node.textContent = fmt(from); requestAnimationFrame(run);
  }

  // A pill that slides under the chosen tab.
  function pill(bar, chosen) {
    if (!bar || !chosen) return;
    let p = bar.querySelector(':scope > .vz-pill'); const fresh = !p;
    if (fresh) { p = h('i', 'vz-pill'); p.setAttribute('aria-hidden', 'true'); bar.prepend(p); bar.classList.add('vz-tabs'); }
    p.style.cssText += `;transition:${fresh ? 'none' : ''}`;
    if (bar.scrollWidth > bar.clientWidth) bar.scrollTo?.({ left: chosen.offsetLeft - (bar.clientWidth - chosen.offsetWidth) / 2, behavior: fresh || calm() ? 'auto' : 'smooth' });
    Object.assign(p.style, { width: `${chosen.offsetWidth}px`, height: `${chosen.offsetHeight}px`, transform: `translate(${chosen.offsetLeft}px,${chosen.offsetTop}px)` });
  }

  return { columns, line, donut, split, bars, flow, calendar, count, pill, hide, nice, short, currency: (fn) => { unit = fn; } };
})();
if (typeof module !== 'undefined') module.exports = Viz;
