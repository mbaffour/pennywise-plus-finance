'use strict';
// ═══════════════════════════════════════════════════════════════════
// PENNYWISE+ FINANCE — app.js   |   Screens, forms and rewards
// ═══════════════════════════════════════════════════════════════════
// Records and sums live in store.js, XP and streaks in gamify.js.
// Everything a person typed goes through esc() before it reaches the page, and
// buttons carry data-act/data-id: no value is ever written into inline script.

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
const money = (v) => Number(v || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const money0 = (v) => Number(v || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const int = (v) => Number(v || 0).toLocaleString('en-US');
const plural = (n, one, many = `${one}s`) => `${int(n)} ${n === 1 ? one : many}`;
const day = (key, opt = { month: 'short', day: 'numeric' }) => Store.toDate(key).toLocaleDateString(undefined, opt);
const longDay = (key) => (key === Store.today() ? 'Today' : key === Store.addDays(Store.today(), -1) ? 'Yesterday'
  : day(key, { weekday: 'long', month: 'short', day: 'numeric', ...(key.slice(0, 4) !== Store.today().slice(0, 4) ? { year: 'numeric' } : {}) }));
const pctOf = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const opts = (list, value) => list.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(t)}</option>`; }).join('');
const bar = (pct, cls = '') => `<span class="bar ${cls}"><i style="width:${Math.max(0, Math.min(100, pct)).toFixed(1)}%"></i></span>`;

const VIEWS = [
  ['home', 'Home', 'house'], ['transactions', 'Transactions', 'arrow-left-right'], ['budget', 'Budget', 'wallet'], ['goals', 'Goals', 'target'],
  ['rewards', 'Rewards', 'trophy'], ['reports', 'Reports', 'chart-line'], ['rules', 'Rules', 'wand-sparkles'], ['import', 'Import', 'upload'], ['settings', 'Settings', 'settings'],
];

let state = load();
let view = 'home';
let shown = 100;                      // rows on the transactions page
let csv = null;                       // { name, rows, map, positive, result }
const freshFilter = () => ({ range: 'month', from: '', to: '', type: '', category: '', method: '', tag: '', q: '', sort: 'dateDesc' });
let filter = freshFilter();
let filtersOpen = false;

// ── SAVING ─────────────────────────────────────────────────────────
function load() {
  try {
    const raw = localStorage.getItem(Store.KEY) || localStorage.getItem(Store.LEGACY_KEY);
    return Store.normalizeState(raw ? JSON.parse(raw) : null);
  } catch { return Store.normalizeState(null); }
}

function save() {
  try { localStorage.setItem(Store.KEY, JSON.stringify(state)); return true; }
  catch { toast('This browser could not save. Its storage is full or blocked, so export a backup now.', { kind: 'bad', ms: 8000 }); return false; }
}

// Every change goes through here: save, then recount rewards, then redraw.
function commit({ quiet = false } = {}) {
  Store.rememberBudget(state);
  Rank.update({ quiet });
  save();
  render();
}

// ── SMALL PIECES ───────────────────────────────────────────────────
function toast(text, { kind = 'good', undo = null, ms = undo ? 7000 : 3000 } = {}) {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `${Icon(kind === 'bad' ? 'circle-alert' : kind === 'info' ? 'info' : 'circle-check')}<span>${esc(text)}</span>`;
  if (undo) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = 'Undo';
    b.onclick = () => { undo(); el.remove(); commit({ quiet: true }); };
    el.append(b);
  }
  $('toasts').append(el);
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
  setTimeout(() => el.remove(), ms);
}

// One dialog for every form. On phones it rises from the bottom.
function openDialog({ title, body, foot, onSubmit, wide = false }) {
  const d = $('dlg');
  d.className = wide ? 'wide' : '';
  d.innerHTML = `<form method="dialog" novalidate>
    <header><h2 id="dlg-title">${esc(title)}</h2><button type="button" class="icon-btn" data-act="close" aria-label="Close">${Icon('x')}</button></header>
    <div class="dlg-body">${body}<p class="form-err" role="alert" hidden></p></div>
    ${foot ? `<footer>${foot}</footer>` : ''}</form>`;
  const form = d.querySelector('form');
  form.onsubmit = (e) => {
    e.preventDefault();
    const err = onSubmit ? onSubmit(Object.fromEntries(new FormData(form)), form) : null;
    if (typeof err === 'string') { const p = d.querySelector('.form-err'); p.textContent = err; p.hidden = false; return; }
    d.close();
  };
  if (!d.open) d.showModal();
  return form;
}
const field = (label, control, cls = '') => `<label class="field ${cls}"><span>${esc(label)}</span>${control}</label>`;
const seg = (name, options, value, label) => `<fieldset class="field"><legend>${esc(label)}</legend><div class="seg">${options.map(([v, t]) => `<label><input type="radio" name="${name}" value="${esc(v)}"${v === value ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div></fieldset>`;
const empty = (icon, title, text, action = '') => `<div class="empty">${Icon(icon, 'i-xl')}<b>${esc(title)}</b><p>${esc(text)}</p>${action}</div>`;
const allCategories = () => [...new Set([...state.categories, ...state.transactions.map((t) => t.category)])];
const uniq = (list) => [...new Set(list.filter(Boolean))].sort((a, b) => a.localeCompare(b));

function txRow(t, showDate = false) {
  const meta = [showDate ? day(t.date) : '', t.merchant ? t.category : t.subcategory, t.paymentMethod, ...t.tags.map((x) => `#${x}`)].filter(Boolean).join(' · ');
  return `<li><button type="button" class="tx" data-act="tx-edit" data-id="${esc(t.id)}">
    <span class="tx-main"><b>${esc(t.merchant || t.category)}</b><small>${esc(meta)}</small></span>
    ${t.recurring !== 'none' ? `<span class="tx-flag" title="Repeats ${esc(t.recurring)}">${Icon('repeat')}</span>` : ''}
    <span class="amt ${t.type}">${t.type === 'income' ? '+' : ''}${money(t.amount)}</span></button></li>`;
}

function limitRow(name, used, limit, act = '') {
  const pct = pctOf(used, limit), over = used > limit;
  return `<div class="limit"><div><b>${esc(name)}</b><span>${money(used)} <em>of ${money0(limit)}</em></span></div>
    ${bar(pct, over ? 'bad' : pct >= 85 ? 'warn' : '')}
    <div><small class="${over ? 'bad' : pct >= 85 ? 'warn' : ''}">${over ? `${money(used - limit)} over` : `${money(limit - used)} left`}</small>${act}</div></div>`;
}

const bars = (rows, whole, cls = '') => `<ul class="bars">${rows.map(([name, v]) => `<li><span>${esc(name)}</span><b>${money(v)} <small>${pctOf(v, whole)}%</small></b>${bar((v / (rows[0][1] || 1)) * 100, cls)}</li>`).join('')}</ul>`;

// ── REWARDS ────────────────────────────────────────────────────────
const Rank = {
  data: null, queue: [], audio: null,
  on: () => state.game.enabled,

  seenOf(d) {
    return { level: d.level, badges: Object.fromEntries(d.badges.map((b) => [b.id, b.tier])), flame: d.flame.index, quests: d.quests.filter((q) => q.done).map((q) => q.key) };
  },

  update({ quiet = false } = {}) {
    const d = this.data = Gamify.compute(Store.gameSnapshot(state));
    const seen = state.game.seen, now = this.seenOf(d);
    // Never go back on what was shown: deleting and re-adding an entry must not celebrate twice.
    // The flame is the exception: it follows the streak down, so a rebuilt one is new again.
    state.game.seen = !seen ? now : {
      level: Math.max(seen.level || 1, now.level), flame: now.flame,
      badges: Object.fromEntries(d.badges.map((b) => [b.id, Math.max(b.tier, seen.badges?.[b.id] || 0)])),
      quests: [...new Set([...(seen.quests || []).filter((k) => k.startsWith(d.quests[0].key.split(':')[0])), ...now.quests])],
    };
    // First run, a restore or sample data: no fanfare for history already made.
    if (!seen || quiet || !this.on()) return;
    const cards = [];
    if (d.level > (seen.level || 1)) cards.push({ kind: 'level', up: d.rank.index > Gamify.rankFor(seen.level || 1).index });
    if (d.flame.index > (seen.flame || 0)) cards.push({ kind: 'flame' });
    for (const b of d.badges) if (b.tier > (seen.badges?.[b.id] || 0)) cards.push({ kind: 'badge', b });
    for (const q of d.quests) if (q.done && !(seen.quests || []).includes(q.key)) toast(`Quest done: ${q.label}. +${q.xp} XP`);
    if (cards.length) this.cheer(cards);
  },

  title() { const t = this.data.titles.find((x) => x.id === state.game.title && x.unlocked); return t && t.name !== this.data.rank.name ? t.name : ''; },

  dial(d, size) {
    const c = 2 * Math.PI * 27;
    return `<svg class="dial metal-${d.rank.metal}" width="${size}" height="${size}" viewBox="0 0 64 64" role="img" aria-label="Level ${d.level}, ${Math.round(d.pct * 100)}% of the way to the next">
      <circle cx="32" cy="32" r="27" class="dial-track"/><circle cx="32" cy="32" r="27" class="dial-fill" stroke-dasharray="${(c * Math.max(0.02, d.pct)).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 32 32)"/>
      <image href="./art/coin-${Art.slug(d.rank.name)}.webp" x="10" y="10" width="44" height="44"/></svg>`;
  },
  flame: (id, cls = '') => `<span class="flame flame-${id} ${cls}" aria-hidden="true">${Icon('flame')}</span>`,
  disc: (icon, tier, cls = '', locked = false) => (tier && !locked ? Art.medal(['', 'bronze', 'silver', 'gold', 'platinum'][tier], Icon(icon), cls) : `<span class="disc ${['none', 'bronze', 'silver', 'gold', 'platinum'][tier]} ${cls}" aria-hidden="true">${Icon(icon)}</span>`),
  toNext: (d) => (d.level >= 99 ? 'Top level' : `${int(d.span - d.into)} XP to level ${d.level + 1}`),

  week(d) {
    return `<div class="week" role="img" aria-label="${plural(d.week.filter((w) => w.lit).length, 'day')} logged this week">${d.week.map((w) =>
      `<span class="${w.lit ? 'lit' : ''} ${w.frozen ? 'frozen' : ''} ${w.today ? 'today' : ''}"><i>${w.frozen ? Icon('snowflake') : w.lit ? Icon('check') : ''}</i>${day(w.key, { weekday: 'narrow' })}</span>`).join('')}</div>`;
  },
  quest: (q, hint) => `<li class="quest ${q.done ? 'done' : ''}"><span class="q-icon">${Icon(q.done ? 'check' : q.icon)}</span>
    <span class="q-main"><b>${esc(q.label)}</b>${hint ? `<small>${esc(q.hint)}</small>` : ''}${q.need > 1 && !q.done ? bar(pctOf(q.have, q.need), 'thin') : ''}</span>
    <span class="q-end">${q.done ? 'Done' : q.need > 1 ? `${q.have}/${q.need}` : `+${q.xp}`}</span></li>`,
  next(d) {
    const u = d.nextUp;
    return !u ? '' : `<div class="next">${u.kind === 'flame' ? this.flame(u.flame, 'lg') : this.disc(u.icon, u.tier + 1, '', true)}
      <span class="q-main"><small>Closest reward</small><b>${esc(u.name)}</b>${bar(u.pct * 100, 'thin')}</span><span class="q-end">${int(u.have)}/${int(u.need)}</span></div>`;
  },
  checkin: (d) => (d.todayDone ? `<span class="ok">${Icon('circle-check')} Today is logged</span>` : `<button type="button" class="btn small" data-act="checkin">${Icon('calendar-check')} Nothing to log today</button>`),

  card() {
    const d = this.data;
    return `<section class="card player"><a class="p-top" href="#/rewards">${this.dial(d, 60)}
        <span class="p-id"><b>${esc(d.rank.name)}</b><small>${esc(d.level >= 99 ? 'Top level' : `Level ${d.level}, ${int(d.span - d.into)} XP to go`)}</small>${bar(d.pct * 100, 'thin')}</span>
        <span class="p-streak flame-${d.flame.id}">${this.flame(d.flame.id, d.todayDone ? '' : 'low')}<b>${d.daily.current}</b><small>${d.daily.current === 1 ? 'day' : 'days'}</small></span></a>
      ${this.week(d)}<ul class="quests">${d.quests.map((q) => this.quest(q)).join('')}</ul>
      <div class="p-foot">${this.checkin(d)}${d.daily.bank ? `<small>${plural(d.daily.bank, 'streak freeze')} saved</small>` : ''}</div></section>`;
  },

  cheer(cards) {
    // Many at once (a big import, say) become one card that lists the rest.
    const [first, ...rest] = cards;
    this.queue.push(cards.length > 2 ? { ...first, also: rest } : first, ...(cards.length > 2 ? [] : rest));
    if (!$('cheer').open) this.nextCheer();
  },
  label(c) { return c.kind === 'badge' ? `${c.b.tierName} ${c.b.name}` : c.kind === 'flame' ? this.data.flame.name : `Level ${this.data.level}`; },
  nextCheer() {
    const c = this.queue.shift(), el = $('cheer'), d = this.data;
    if (!c) { el.close(); return; }
    const [art, kicker, title, text] = c.kind === 'level'
      ? [Art.spinner(d.rank.name), c.up ? 'New rank' : 'Level up', c.up ? d.rank.name : `Level ${d.level}`, c.up ? `Level ${d.level}. ${d.rank.blurb}` : `${this.toNext(d)}. Keep the habit going.`]
      : c.kind === 'flame'
        ? [this.flame(d.flame.id, 'xl'), `${d.daily.current}-day streak`, d.flame.name, d.flame.next ? `Your flame has a new colour. ${d.flame.next.name} comes at ${d.flame.next.min} days.` : 'The last stage. It stays lit as long as you do.']
        : [this.disc(c.b.icon, c.b.tier, 'xl'), `${c.b.tierName} award`, c.b.name, `${int(c.b.value)} ${c.b.unit}. ${c.b.next ? `${int(c.b.next - c.b.value)} more for ${Gamify.TIERS[c.b.tier]}.` : 'The top tier.'}`];
    el.innerHTML = `<div class="cheer-in">${art}<small>${esc(kicker)}</small><h2 id="cheer-title">${esc(title)}</h2><p>${esc(text)}</p>
      ${c.also ? `<ul>${c.also.slice(0, 5).map((x) => `<li>${esc(this.label(x))}</li>`).join('')}${c.also.length > 5 ? `<li>and ${c.also.length - 5} more</li>` : ''}</ul>` : ''}
      <button type="button" class="btn primary" data-act="cheer-next">${this.queue.length ? 'Next' : 'Keep going'}</button></div>`;
    if (!el.open) el.showModal();
    Art.spin(el.querySelector('.art-spin'));
    this.chime(c.kind === 'level' ? [523, 659, 784] : [659, 880]);
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(c.kind === 'level' ? [18, 60, 18] : 14);
  },
  chime(notes) {
    if (!state.game.sound || !navigator.userActivation?.hasBeenActive) return;
    try {
      const ac = this.audio ||= new (window.AudioContext || window.webkitAudioContext)();
      notes.forEach((hz, i) => {
        const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.11;
        o.type = 'sine'; o.frequency.value = hz;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
        o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.55);
      });
    } catch { /* no sound is fine */ }
  },
};

// ── SCREENS ────────────────────────────────────────────────────────
const Screens = {
  home() {
    const now = Store.today(), ym = now.slice(0, 7), isNew = !state.transactions.length;
    const steps = [
      [state.transactions.length > 0, 'Add your first transaction', 'Type "47.50 groceries" in Quick add, or use the form', 'tx-new', 'Add'],
      [state.monthlyBudget > 0 || Object.keys(state.budgets).length > 0, 'Set a monthly budget', 'See what is left to spend each day', 'budget-overall', 'Set'],
      [state.goals.length > 0, 'Create a savings goal', 'Give your savings somewhere to go', 'goal-new', 'Create'],
    ];
    if (isNew) {
      return `<div class="welcome"><section class="card"><h2>Know where every cent goes</h2><p class="muted">Three steps to get going. Your records stay in this browser and are never sent anywhere.</p>
        <ol class="steps">${steps.map(([done, t, s, act, label], i) => `<li class="${done ? 'done' : ''}"><span>${done ? Icon('check') : i + 1}</span><div><b>${t}</b><small>${s}</small></div>${done ? '' : `<button type="button" class="btn small ${i === 0 ? 'primary' : ''}" data-act="${act}">${label}</button>`}</li>`).join('')}</ol>
        <p class="alt">Have a paper receipt? <button type="button" class="link" data-act="scan">Scan it</button>. A bank file? <a href="#/import">Import a CSV</a>. Just looking? <button type="button" class="link" data-act="sample">Try it with sample data</button>.</p></section></div>`;
    }
    const cmp = Store.monthVsLast(state, now), s = cmp.now;
    const diff = (a, b) => (!cmp.hasLast || !b ? '' : Math.round(((a - b) / b) * 100) === 0 ? 'Same as last month' : `${Math.abs(Math.round(((a - b) / b) * 100))}% ${a > b ? 'more' : 'less'} than last month`);
    const spentBy = new Map(s.byCategory);
    const limits = Object.entries(state.budgets).map(([c, l]) => [c, spentBy.get(c) || 0, l]).sort((a, b) => b[1] / b[2] - a[1] / a[2]).slice(0, 4);
    const recent = sortTx(state.transactions.filter((t) => t.date <= now), 'dateDesc').slice(0, 6);
    const setup = steps.filter((x) => !x[0]);
    return `<div class="home ${Rank.on() ? '' : 'solo'}">
      ${hero(ym, now, s)}
      ${Rank.on() ? Rank.card() : ''}
      <section class="trio"><div class="card"><small>Income</small><b>${money(s.income)}</b><span>${esc(diff(s.income, cmp.last.income))}</span></div>
        <div class="card"><small>Spent</small><b>${money(s.spent)}</b><span>${esc(diff(s.spent, cmp.last.spent))}</span></div>
        <div class="card"><small>Net</small><b class="${s.net < 0 ? 'bad' : ''}">${money(s.net)}</b><span>${s.income ? `${pctOf(s.net, s.income)}% of income kept` : ''}</span></div></section>
      <section class="card"><header><h2>Recent</h2><a href="#/transactions">All transactions</a></header><ul class="rows">${recent.map((t) => txRow(t, true)).join('')}</ul></section>
      <div class="stack">
        ${setup.length ? `<section class="card"><header><h2>Next step</h2></header><ol class="steps">${setup.slice(0, 1).map(([, t, x, act, l]) => `<li><span>${Icon('arrow-right')}</span><div><b>${t}</b><small>${x}</small></div><button type="button" class="btn small" data-act="${act}">${l}</button></li>`).join('')}</ol></section>` : ''}
        ${limits.length ? `<section class="card"><header><h2>Tightest budgets</h2><a href="#/budget">All budgets</a></header>${limits.map((l) => limitRow(...l)).join('')}</section>`
        : s.byCategory.length ? `<section class="card"><header><h2>Where it went</h2><a href="#/reports">Reports</a></header>${bars(s.byCategory.slice(0, 5), s.spent)}</section>` : ''}
        ${state.goals.length ? `<section class="card"><header><h2>Goals</h2><a href="#/goals">All goals</a></header>${state.goals.slice(0, 3).map((g) => { const p = Store.goalPlan(g); return `<div class="limit"><div><b>${esc(g.name)}</b><span>${money0(g.current)} <em>of ${money0(g.target)}</em></span></div>${bar(p.pct * 100, 'good')}</div>`; }).join('')}</section>` : ''}
      </div></div>`;
  },

  transactions() {
    return `<div class="page-actions"><p id="tx-count" class="muted"></p><button type="button" class="btn" data-act="export-csv">${Icon('download')} CSV</button></div>
      ${filterBar(true)}<div id="results"></div>`;
  },

  budget() {
    const now = Store.today(), ym = now.slice(0, 7), s = Store.summary(Store.monthOf(state, ym).filter((t) => t.date <= now)), by = new Map(s.byCategory);
    const rows = Object.entries(state.budgets).sort((a, b) => a[0].localeCompare(b[0]));
    const planned = Store.sum(rows, (r) => r[1]);
    return `<div class="page-actions"><p class="muted">${esc(day(now, { month: 'long', year: 'numeric' }))}</p>${state.monthlyBudget ? `<button type="button" class="btn" data-act="budget-overall">${Icon('pencil')} Overall budget</button>` : ''}
      <button type="button" class="btn ${state.monthlyBudget ? 'primary' : ''}" data-act="budget-new">${Icon('plus')} Category budget</button></div>
      ${state.monthlyBudget ? hero(ym, now, s) : `<section class="card">${empty('wallet', 'No overall budget yet', 'Set one number for the month and see what is left to spend each day.', '<button type="button" class="btn primary" data-act="budget-overall">Set overall budget</button>')}</section>`}
      <section class="card"><header><h2>Categories</h2>${planned && state.monthlyBudget ? `<small>${money0(planned)} of ${money0(state.monthlyBudget)} planned</small>` : ''}</header>
      ${rows.length ? rows.map(([c, l]) => limitRow(c, by.get(c) || 0, l, `<button type="button" class="link" data-act="budget-edit" data-id="${esc(c)}">Edit</button>`)).join('') : empty('tag', 'No category budgets', 'Pick the one or two categories that run away from you.')}
      ${planned > state.monthlyBudget && state.monthlyBudget ? `<p class="note">${Icon('triangle-alert')} Your category budgets add up to ${money(planned - state.monthlyBudget)} more than the overall budget.</p>` : ''}</section>`;
  },

  goals() {
    const list = state.goals.map((g) => {
      const p = Store.goalPlan(g);
      const line = { done: 'Fully funded', open: `${money(p.left)} to go`, late: `${money(p.left)} to go, past ${g.deadline ? day(g.deadline, { month: 'short', day: 'numeric', year: 'numeric' }) : ''}`, dated: `${money(p.perMonth)} a month until ${g.deadline ? day(g.deadline, { month: 'short', day: 'numeric', year: 'numeric' }) : ''}` }[p.state];
      return `<section class="card goal"><header><h2>${esc(g.name)}</h2><b>${Math.floor(p.pct * 100)}%</b></header>${bar(p.pct * 100, 'good')}
        <p><b>${money(g.current)}</b> of ${money(g.target)}</p><p class="muted ${p.state === 'late' ? 'warn' : ''}">${p.state === 'done' ? Icon('badge-check') : ''} ${esc(line)}</p>
        <footer>${p.state === 'done' ? '' : `<button type="button" class="btn" data-act="goal-fund" data-id="${esc(g.id)}">${Icon('piggy-bank')} Add funds</button>`}<button type="button" class="btn ghost" data-act="goal-edit" data-id="${esc(g.id)}">Edit</button></footer></section>`;
    }).join('');
    return state.goals.length ? `<div class="page-actions"><p class="muted">${money(Store.sum(state.goals, (g) => g.current))} saved toward ${plural(state.goals.length, 'goal')}</p><button type="button" class="btn primary" data-act="goal-new">${Icon('plus')} New goal</button></div><div class="grid">${list}</div>`
      : `<section class="card">${empty('target', 'No savings goals yet', 'Name something worth saving for, and see what it takes each month.', '<button type="button" class="btn primary" data-act="goal-new">Create a goal</button>')}</section>`;
  },

  rewards() {
    if (!Rank.on()) return `<section class="card">${empty('trophy', 'Rewards are off', 'Your records still count. Turn rewards on to see your rank, streak and quests.', '<button type="button" class="btn primary" data-act="game-on">Turn on</button>')}</section>`;
    const d = Rank.data, s = d.daily, have = d.badges.filter((b) => b.tier).length;
    return `<section class="card rw-hero"><div class="rw-id">${Art.spinner(d.rank.name)}<div><small>Level ${d.level}</small><h2>${esc(d.rank.name)}</h2><p class="muted">${esc(d.rank.blurb)}</p>${bar(d.pct * 100)}
        <p class="split"><span><b>${int(d.xp)}</b> XP</span><span>${Rank.toNext(d)}</span></p>
        <label class="inline">Title <select data-change="title">${opts([['', 'None'], ...d.titles.filter((t) => t.unlocked).map((t) => [t.id, t.name])], state.game.title)}</select></label></div></div>
        <dl class="rw-stats"><div><dt>Day streak</dt><dd>${s.current}</dd><small>Best ${s.longest}</small></div><div><dt>Freezes</dt><dd>${s.bank}<em>/2</em></dd><small>Each covers a missed day</small></div>
        <div><dt>This week</dt><dd>${d.weekly.thisWeek}<em>/${d.weekly.goal}</em></dd><small>Days logged</small></div><div><dt>Awards</dt><dd>${have}<em>/${d.badges.length}</em></dd><small>${plural(d.badges.reduce((a, b) => a + b.tier, 0), 'tier')} earned</small></div></dl>${Rank.next(d)}</section>
      <div class="two"><section class="card"><header><h2>This week's quests</h2><small>New every Monday</small></header>${Rank.week(d)}<ul class="quests">${d.quests.map((q) => Rank.quest(q, true)).join('')}</ul>
        <div class="p-foot">${Rank.checkin(d)}<small>All three: +40 XP</small></div></section>
      <section class="card"><header><h2>Flame</h2><small>${d.flame.next ? `${plural(d.flame.next.min - s.current, 'day')} to ${esc(d.flame.next.name)}` : 'The last stage'}</small></header>
        <ol class="ladder">${Gamify.FLAMES.map((f, i) => `<li class="${s.current > 0 && i <= d.flame.index ? 'on' : ''}">${Rank.flame(f.id, 'lg')}<b>${f.name}</b><small>${f.min ? `${f.min} days` : 'Day 1'}</small></li>`).join('')}</ol>
        <p class="muted">Seven days in a row saves a freeze, up to two. Today never breaks a streak.</p></section></div>
      <section class="card"><header><h2>Awards</h2><small>Bronze, silver, gold, platinum</small></header><div class="awards">${d.badges.map((b) => `<div class="award">${Rank.disc(b.icon, b.tier)}<span class="q-main"><b>${esc(b.name)}</b><small>${esc(b.desc)}</small>${bar(b.pct * 100, 'thin')}<small>${b.next ? `${int(b.value)} of ${int(b.next)} for ${Gamify.TIERS[b.tier]}` : 'Every tier earned'}</small></span></div>`).join('')}</div></section>
      <div class="two"><section class="card"><header><h2>Rank road</h2></header><ol class="road">${Gamify.RANKS.map((r, i) => `<li class="${i < d.rank.index ? 'past' : i === d.rank.index ? 'here' : ''}">${Art.coin(r.name, i <= d.rank.index ? '' : 'faded')}<b>${r.name}</b><small>Level ${r.min}</small></li>`).join('')}</ol></section>
      <section class="card"><header><h2>How XP works</h2></header><ul class="xp-rules">${Gamify.RULES_TEXT.map(([i, a, b]) => `<li>${Icon(i)}<span>${esc(a)}</span><small>${esc(b)}</small></li>`).join('')}</ul><p class="muted">XP rewards keeping records. It never depends on how much you earn, spend or have.</p></section></div>`;
  },

  reports() { return `${filterBar(false)}<div id="results"></div>`; },

  rules() {
    return `<div class="page-actions"><p class="muted">The first rule that matches fills in the category</p><button type="button" class="btn primary" data-act="rule-new">${Icon('plus')} Add rule</button></div>
      <section class="card">${state.rules.length ? `<ul class="rows">${state.rules.map((r) => `<li><button type="button" class="tx" data-act="rule-edit" data-id="${esc(r.id)}"><span class="tx-main"><b>${esc(r.text)}</b><small>${{ merchant: 'In the merchant', notes: 'In the notes', any: 'In the merchant or notes' }[r.field]}</small></span><span class="tag">${esc(r.category)}</span>${Icon('chevron-right')}</button></li>`).join('')}</ul>` : empty('wand-sparkles', 'No rules', 'A rule like "HEB is Groceries" sorts new entries and imports for you.')}</section>`;
  },

  import() {
    const head = csv?.rows[0] || [];
    const cols = [[-1, 'Not in this file'], ...head.map((h, i) => [i, h || `Column ${i + 1}`])];
    const r = csv?.result;
    const main = Store.IMPORT_FIELDS.slice(0, 11), more = Store.IMPORT_FIELDS.slice(11).filter(([f]) => csv && csv.map[f] >= 0);
    return `<section class="card"><header><h2>1. Choose a file</h2>${csv ? `<small>${esc(csv.name)}, ${plural(csv.rows.length - 1, 'row')}</small>` : ''}</header>
        <p class="muted">Export a CSV from your bank. It is read in this browser and not uploaded.</p><label class="btn ${csv ? '' : 'primary'} file">${Icon('folder-open')} ${csv ? 'Choose another file' : 'Choose a CSV'}<input type="file" accept=".csv,text/csv" data-change="csv" /></label></section>
      ${!csv ? '' : `<section class="card"><header><h2>2. Match the columns</h2></header><div class="form-grid">${[...main, ...more].map(([f, label]) => field(label, `<select data-change="map" data-id="${f}">${cols.map(([v, t]) => `<option value="${v}"${csv.map[f] === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`)).join('')}
        ${field('An amount without a minus is', `<select data-change="positive">${opts([['income', 'Money in'], ['expense', 'Money out']], csv.positive)}</select>`)}</div></section>
      <section class="card"><header><h2>3. Check and save</h2><small>${plural(r.items.length, 'new row')}${r.duplicates ? `, ${plural(r.duplicates, 'duplicate')} skipped` : ''}${r.errors ? `, ${r.errors} without a date or amount` : ''}</small></header>
        ${r.items.length ? `<ul class="rows">${r.items.slice(0, 8).map((t) => `<li><div class="tx"><span class="tx-main"><b>${esc(t.merchant || t.category)}</b><small>${esc(`${day(t.date, { month: 'short', day: 'numeric', year: 'numeric' })} · ${t.category}`)}</small></span><span class="amt ${t.type}">${t.type === 'income' ? '+' : ''}${money(t.amount)}</span></div></li>`).join('')}</ul>${r.items.length > 8 ? `<p class="muted">and ${int(r.items.length - 8)} more</p>` : ''}
        <p><button type="button" class="btn primary" data-act="import-save">Import ${plural(r.items.length, 'transaction')}</button></p>` : empty('file-spreadsheet', 'Nothing new to import', r.duplicates ? 'Every row is already in your records.' : 'Match the date and amount columns above.')}</section>`}`;
  },

  settings() {
    const g = state.game, samples = state.transactions.some((t) => t.sample), custom = state.categories.filter((c) => !Store.CATEGORIES.includes(c));
    const sw = (key, on) => `<input type="checkbox" class="switch" role="switch" data-change="${key}"${on ? ' checked' : ''}>`;
    return `<section class="card set"><h2>Appearance</h2><div class="set-row"><span>Theme</span><div class="seg">${[['dark', 'Dark'], ['light', 'Light'], ['ambient', 'Warm']].map(([v, t]) => `<label><input type="radio" name="theme" value="${v}" data-change="theme"${state.theme === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div></div></section>
      <section class="card set"><h2>Rewards</h2><label class="set-row"><span>Rank, streak and quests<small>Turning this off hides them. Nothing is deleted.</small></span>${sw('game', g.enabled)}</label>
        ${g.enabled ? `<label class="set-row"><span>Sound</span>${sw('sound', g.sound)}</label><label class="set-row"><span>Weekly goal<small>Days you want to log each week</small></span><select data-change="weekly">${opts([1, 2, 3, 4, 5, 6, 7].map((n) => [n, plural(n, 'day')]), g.weeklyGoal)}</select></label>` : ''}</section>
      <section class="card set"><h2>Categories</h2><p class="muted">${Store.CATEGORIES.length} come built in. Add your own here.</p>
        ${custom.length ? `<ul class="chips">${custom.map((c) => `<li>${esc(c)}<button type="button" data-act="cat-del" data-id="${esc(c)}" aria-label="Remove ${esc(c)}">${Icon('x')}</button></li>`).join('')}</ul>` : ''}
        <form class="inline-form" data-form="category"><label class="sr" for="new-cat">New category</label><input id="new-cat" name="name" maxlength="40" placeholder="New category" /><button class="btn">Add</button></form></section>
      <section class="card set"><h2>Your data</h2><p class="muted">Records live only in this browser. Clearing browser data deletes them, so keep a backup.${state.lastBackupReminder ? ` Last backup: ${esc(day(state.lastBackupReminder, { month: 'short', day: 'numeric', year: 'numeric' }))}.` : ''}</p>
        <div class="btns"><button type="button" class="btn" data-act="backup">${Icon('hard-drive-download')} Save a backup</button><label class="btn file">${Icon('upload')} Restore a backup<input type="file" accept=".json,application/json" data-change="restore" /></label>
        ${samples ? `<button type="button" class="btn" data-act="sample-clear">Remove sample data</button>` : `<button type="button" class="btn" data-act="sample">Load sample data</button>`}<button type="button" class="btn danger" data-act="clear">${Icon('trash-2')} Delete everything</button></div></section>
      <section class="card set"><h2>About</h2><p class="muted">PennyWise+ Finance is free and open source. <a href="./blog.html">Why I made it</a></p></section>`;
  },
};

// Screens are strings, so charts are drawn once the string is on the page.
let drawing = [];
const later = (fn) => { if (!drawing.length) queueMicrotask(() => { const list = drawing; drawing = []; list.forEach((f) => f()); }); drawing.push(fn); return ''; };

// What is left this month, with the running total against an even pace.
function hero(ym, now, s) {
  const limit = state.monthlyBudget, dim = Store.daysInMonth(ym), d = Number(now.slice(8)), left = limit - s.spent, days = dim - d + 1;
  const byDay = new Map(); s.expenses.forEach((t) => byDay.set(Number(t.date.slice(8)), (byDay.get(Number(t.date.slice(8))) || 0) + t.amount));
  let run = 0; const values = []; for (let i = 1; i <= d; i++) values.push(run += byDay.get(i) || 0);
  if (s.spent) later(() => Viz.line('pace', { key: `pace-${ym}`, name: 'Spent so far', labels: [], titles: values.map((_, i) => day(`${ym}-${String(i + 1).padStart(2, '0')}`)), values, span: dim, fmt: money, axes: false, height: 110,
    guide: limit ? { name: 'Even pace', at: (i) => (limit * (i + 1)) / dim } : null, rows: (i) => [[money(byDay.get(i + 1) || 0), 'that day', '']] }));
  const calm = !limit || s.spent <= (limit * d) / dim * 1.02;
  later(() => Viz.count('hero-big', `left-${ym}`, limit ? Math.abs(left) : s.spent, money));
  const forecast = d >= 5 && s.spent ? (s.spent / d) * dim : 0;
  return `<section class="card hero"><div class="hero-top"><small>${limit ? (left >= 0 ? 'Left to spend' : 'Over budget') : 'Spent this month'}</small><span>${plural(days, 'day')} left</span></div>
    <p class="big ${limit && left < 0 ? 'bad' : ''}" id="hero-big">${money(limit ? Math.abs(left) : s.spent)}</p>
    <p class="muted">${limit ? `${money(s.spent)} of ${money0(limit)} spent` : 'Set a budget to see what is left each day.'}</p>
    ${s.spent ? `<div class="pace" id="pace"></div>${limit ? '<p class="key"><span><i></i>Spent</span><span><i class="dash"></i>Even pace</span></p>' : ''}` : ''}
    <div class="hero-foot">${limit ? (left > 0 ? `<span><b>${money(left / days)}</b> a day</span><span class="${calm ? 'ok' : 'warn'}">${Icon(calm ? 'circle-check' : 'triangle-alert')} ${calm ? 'On pace' : 'Ahead of pace'}</span>` : `<span class="warn">${Icon('triangle-alert')} ${left < 0 ? 'Spent more than planned' : 'Nothing left this month'}</span>`)
      : '<button type="button" class="btn small" data-act="budget-overall">Set a budget</button>'}${limit && forecast ? `<span>At this rate: ${money0(forecast)}</span>` : ''}</div></section>`;
}

// ── FILTERS (transactions and reports share them) ──────────────────
const RANGES = [['month', 'This month'], ['last', 'Last month'], ['90', 'Last 90 days'], ['year', 'This year'], ['all', 'All time'], ['custom', 'Custom dates']];
function rangeOf(f) {
  const now = Store.today(), ym = now.slice(0, 7), last = Store.addMonths(ym, -1);
  return { month: [`${ym}-01`, `${ym}-${Store.daysInMonth(ym)}`], last: [`${last}-01`, `${last}-${Store.daysInMonth(last)}`], 90: [Store.addDays(now, -89), now], year: [`${now.slice(0, 4)}-01-01`, `${now.slice(0, 4)}-12-31`], all: ['', ''], custom: [f.from, f.to] }[f.range];
}
function filterBar(full) {
  const f = filter, n = [full && f.type, f.category, f.method, f.tag].filter(Boolean).length;
  return `<section class="filters no-print"><div class="f-top">
      ${full ? `<label class="search">${Icon('search')}<span class="sr">Search</span><input type="search" data-input="q" placeholder="Search" value="${esc(f.q)}" /></label>` : ''}
      <label><span class="sr">Period</span><select data-filter="range">${opts(RANGES, f.range)}</select></label>
      <button type="button" class="btn" data-act="filters" aria-expanded="${filtersOpen}">${Icon('list-filter')} Filters${n ? ` <b class="n">${n}</b>` : ''}</button>
      ${full ? '' : `<button type="button" class="btn primary" data-act="print">${Icon('printer')} Print or save PDF</button>`}</div>
    ${f.range === 'custom' ? `<div class="f-more">${field('From', `<input type="date" data-filter="from" value="${f.from}">`)}${field('To', `<input type="date" data-filter="to" value="${f.to}">`)}</div>` : ''}
    ${filtersOpen ? `<div class="f-more">${full ? field('Type', `<select data-filter="type">${opts([['', 'All types'], ['expense', 'Expenses'], ['income', 'Income']], f.type)}</select>`) : ''}
      ${field('Category', `<select data-filter="category">${opts([['', 'All categories'], ...allCategories().map((c) => [c, c])], f.category)}</select>`)}
      ${field('Payment method', `<select data-filter="method">${opts([['', 'All methods'], ...uniq(state.transactions.map((t) => t.paymentMethod)).map((c) => [c, c])], f.method)}</select>`)}
      ${field('Tag', `<select data-filter="tag">${opts([['', 'All tags'], ...uniq(state.transactions.flatMap((t) => t.tags)).map((c) => [c, c])], f.tag)}</select>`)}
      ${full ? field('Sort', `<select data-filter="sort">${opts([['dateDesc', 'Newest first'], ['dateAsc', 'Oldest first'], ['amountDesc', 'Largest first'], ['amountAsc', 'Smallest first'], ['categoryAsc', 'Category A to Z'], ['merchantAsc', 'Merchant A to Z']], f.sort)}</select>`) : ''}
      <button type="button" class="btn ghost" data-act="filters-reset">Reset</button></div>` : ''}</section>`;
}
function filtered(full) {
  const f = filter, [from, to] = rangeOf(f), q = Store.norm(f.q);
  return state.transactions.filter((t) => (!from || t.date >= from) && (!to || t.date <= to) && (!f.category || t.category === f.category) && (!f.method || t.paymentMethod === f.method) && (!f.tag || t.tags.includes(f.tag))
    && (!full || ((!f.type || t.type === f.type) && (!q || Store.norm([t.merchant, t.notes, t.tags.join(' '), t.category, t.subcategory, t.paymentMethod, t.type, t.amount, ...(t.items || []).map((i) => i.name)].join(' ')).includes(q)))));
}
function sortTx(list, by) {
  const cmp = (k) => (a, b) => Store.norm(a[k]).localeCompare(Store.norm(b[k]));
  const newest = (a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt));
  return [...list].sort({ dateDesc: newest, dateAsc: (a, b) => -newest(a, b), amountDesc: (a, b) => b.amount - a.amount, amountAsc: (a, b) => a.amount - b.amount, categoryAsc: cmp('category'), merchantAsc: cmp('merchant') }[by] || newest);
}

function drawResults() { if (view === 'transactions') drawTransactions(); if (view === 'reports') drawReport(); }

function drawTransactions() {
  const all = filtered(true), list = sortTx(all, filter.sort), s = Store.summary(all), some = list.slice(0, shown);
  $('tx-count').textContent = `${plural(list.length, 'transaction')}${list.length ? ` · ${money(s.spent)} out · ${money(s.income)} in` : ''}`;
  let html = '';
  if (!list.length) html = empty('receipt', state.transactions.length ? 'Nothing matches' : 'No transactions yet', state.transactions.length ? 'Try another period or reset the filters.' : 'Add one, or import a file from your bank.', state.transactions.length ? '<button type="button" class="btn" data-act="filters-reset">Reset filters</button>' : '');
  else if (filter.sort.startsWith('date')) {
    const days = new Map(); some.forEach((t) => days.set(t.date, [...(days.get(t.date) || []), t]));
    html = [...days].map(([k, rows]) => { const out = Store.summary(rows).spent; return `<h2 class="day"><span>${esc(longDay(k))}</span>${out && rows.length > 1 ? `<small>${money(out)} spent</small>` : ''}</h2><ul class="rows">${rows.map((t) => txRow(t)).join('')}</ul>`; }).join('');
  } else html = `<ul class="rows">${some.map((t) => txRow(t, true)).join('')}</ul>`;
  $('results').innerHTML = `<section class="card list">${html}${list.length > shown ? `<p class="more"><button type="button" class="btn" data-act="more">Show more</button></p>` : ''}</section>`;
}

function drawReport() {
  const list = filtered(false), s = Store.summary(list), now = Store.today();
  const dates = list.map((t) => t.date).sort();
  let [from, to] = rangeOf(filter); from ||= dates[0] || now; to ||= dates.at(-1) || now;
  if (from > to) [from, to] = [to, from];
  const label = `${day(from, { month: 'short', day: 'numeric', year: 'numeric' })} to ${day(to, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  if (!list.length) { $('results').innerHTML = `<section class="card">${empty('chart-line', 'Nothing to report', `No transactions from ${label}.`)}</section>`; return; }
  const by = (fn) => Store.groupSum(s.expenses, fn), needs = by((t) => ({ need: 'Needs', want: 'Wants', neutral: 'Not tagged' }[t.needWant])), merchants = by((t) => t.merchant || 'No merchant');
  const quiet = Store.noSpendDays(state.transactions, from, to, now), wants = needs.find((n) => n[0] === 'Wants')?.[1] || 0, top5 = Store.sum(merchants.slice(0, 5), (m) => m[1]);
  const insights = [
    s.byCategory[0] && `Most went to ${s.byCategory[0][0]}: ${money(s.byCategory[0][1])}, ${pctOf(s.byCategory[0][1], s.spent)}% of spending.`,
    merchants.length > 5 && `Your top five merchants took ${pctOf(top5, s.spent)}% of spending.`,
    wants && `Wants were ${pctOf(wants, s.spent)}% of spending.`,
    s.recurring && `Repeating costs came to ${money(s.recurring)}.`,
    s.income && (s.net >= 0 ? `You kept ${pctOf(s.net, s.income)}% of what came in.` : `You spent ${money(-s.net)} more than came in.`),
    quiet && `${plural(quiet, 'day')} had no spending.`,
  ].filter(Boolean);
  const bought = Receipt.purchases(s.expenses);
  const largest = [...s.expenses].sort((a, b) => b.amount - a.amount).slice(0, 8), ym = to.slice(0, 7);
  // Budgets are monthly, so they are only compared with spending when the report is one month.
  const month = from === `${ym}-01` && to === `${ym}-${Store.daysInMonth(ym)}` && !filter.category && !filter.method && !filter.tag ? state.budgetHistory[ym] : null, spentBy = new Map(s.byCategory);
  const part = (title, html, cls = '') => `<section class="card ${cls}"><header><h2>${title}</h2></header>${html}</section>`;
  if (s.spent) later(() => {
    const amount = (rows, n) => rows.find((r) => r[0] === n)?.[1] || 0, fixed = by((t) => (t.fixedVariable === 'fixed' ? 'Fixed' : 'Variable'));
    Viz.split('rp-need', { name: 'Needs and wants', fmt: money, parts: [['Needs', 'in'], ['Wants', 'out'], ['Not tagged', 'rest']].map(([n, tone]) => ({ name: n, tone, value: amount(needs, n) })) });
    Viz.split('rp-fixed', { name: 'Fixed and variable', fmt: money, parts: [['Fixed', 'in'], ['Variable', 'out']].map(([n, tone]) => ({ name: n, tone, value: amount(fixed, n) })) });
  });
  if (s.spent && s.income) later(() => Viz.flow('rp-flow', { key: 'flow', name: 'Where the money went', income: Store.groupSum(list.filter((t) => t.type === 'income'), (t) => t.merchant || t.category).map(([n, value]) => ({ name: n, value })), spending: s.byCategory.map(([n, value]) => ({ name: n, value })), fmt: money }));
  if (s.byCategory.length && from.slice(0, 7) === to.slice(0, 7)) later(() => {
    const days = {}; s.expenses.forEach((t) => { const d = Number(t.date.slice(8)); days[d] = (days[d] || 0) + t.amount; });
    Viz.calendar('rp-cal', { name: 'Spending by day', year: Number(ym.slice(0, 4)), month: Number(ym.slice(5)), days, fmt: money, today: ym === now.slice(0, 7) ? Number(now.slice(8)) : 32 });
  });
  $('results').innerHTML = `<div class="report"><p class="rp-range">${esc(label)}</p>
    <section class="card stats"><div><small>Income</small><b>${money(s.income)}</b></div><div><small>Spent</small><b>${money(s.spent)}</b></div><div><small>Net</small><b class="${s.net < 0 ? 'bad' : ''}">${money(s.net)}</b></div><div><small>Transactions</small><b>${int(s.count)}</b></div></section>
    ${s.spent ? part('Spending over time', columns(s.expenses, from, to < now ? to : dates.at(-1) > now ? dates.at(-1) : now)) : ''}
    ${s.spent && s.income ? part('Where the money went', '<div id="rp-flow"></div>') : ''}
    ${s.byCategory.length && from.slice(0, 7) === to.slice(0, 7) ? part('Day by day', '<div id="rp-cal"></div>') : ''}
    ${part('In short', `<ul class="plain">${insights.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`)}
    ${s.spent ? `<div class="two">${part('Categories', bars(s.byCategory, s.spent))}<div class="stack">${part('Needs and wants', '<div id="rp-need"></div>')}${part('Fixed and variable', '<div id="rp-fixed"></div>')}</div>
      ${part('Top merchants', bars(merchants.slice(0, 8), s.spent))}${part('Payment methods', bars(by((t) => t.paymentMethod || 'Not set'), s.spent))}</div>` : ''}
    ${month ? part('Budgets', `${month.overall ? limitRow('Overall', s.spent, month.overall) : ''}${Object.entries(month.cats).map(([c, l]) => limitRow(c, spentBy.get(c) || 0, l)).join('')}`) : ''}
    ${state.goals.length ? part('Savings goals', state.goals.map((g) => `<div class="limit"><div><b>${esc(g.name)}</b><span>${money(g.current)} <em>of ${money0(g.target)}</em></span></div>${bar(Store.goalPlan(g).pct * 100, 'good')}</div>`).join('')) : ''}
    ${bought.length ? part('Things you bought', boughtList(bought.slice(0, 40)) + (bought.length > 40 ? `<p class="muted">and ${plural(bought.length - 40, 'more item', 'more items')}</p>` : '')) : ''}
    ${largest.length ? part('Largest expenses', `<ul class="rows">${largest.map((t) => txRow(t, true)).join('')}</ul>`) : ''}</div>`;
}

// Spending per day, week or month, whichever keeps the columns readable.
function columns(list, from, to) {
  const n = Store.dayCount(from, to), step = n <= 45 ? 'day' : n <= 200 ? 'week' : 'month', slots = new Map();
  const slot = (k) => (step === 'day' ? k : step === 'month' ? `${k.slice(0, 7)}-01` : Store.addDays(from, Math.floor((Store.dayCount(from, k) - 1) / 7) * 7));
  for (let k = from; k <= to; k = Store.addDays(k, 1)) slots.set(slot(k), 0);
  list.forEach((t) => { if (t.date >= from && t.date <= to) slots.set(slot(t.date), slots.get(slot(t.date)) + t.amount); });
  const rows = [...slots], max = Math.max(...slots.values()), name = (k) => (step === 'month' ? day(k, { month: 'short', year: 'numeric' }) : day(k));
  // The average starts at the first spending, so months from before you began do not pull it down.
  const values = rows.map((r) => r[1]), total = Store.sum(values, (v) => v), long = (k) => `${step === 'week' ? 'Week of ' : ''}${name(k)}`;
  later(() => Viz.columns('rp-cols', { key: `cols-${step}`, name: `Spending by ${step}`, labels: rows.map(([k]) => (step === 'month' ? day(k, { month: 'short' }) : day(k, { month: 'short', day: 'numeric' }))), titles: rows.map(([k]) => long(k)), fmt: money, series: [{ name: 'Spent', tone: 'out', values }],
    head: (i) => (i === null ? [`Average ${step}`, money(total / (rows.length - values.findIndex((v) => v > 0))), `highest ${money(max)}`] : [long(rows[i][0]), money(values[i])]) }));
  return '<div id="rp-cols"></div>';
}

// ── FORMS ──────────────────────────────────────────────────────────
const byId = (list, id) => list.find((x) => x.id === id);

function txForm(tx = null) {
  const t = tx || { type: 'expense', date: Store.today(), category: 'Miscellaneous', tags: [], needWant: 'neutral', fixedVariable: 'variable', recurring: 'none' };
  const list = (id, values) => `<datalist id="${id}">${values.map((v) => `<option value="${esc(v)}">`).join('')}</datalist>`;
  const extra = tx && (t.subcategory || t.tags.length || t.notes || t.recurring !== 'none' || t.fixedVariable === 'fixed');
  const form = openDialog({
    title: tx ? 'Edit transaction' : 'Add transaction',
    body: `${tx ? '' : `<button type="button" class="btn" data-act="scan">${Icon('camera')} Fill in from a receipt photo</button>`}${seg('type', [['expense', 'Expense'], ['income', 'Income']], t.type, 'Type')}
      <label class="field amount"><span>Amount</span><input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00" value="${t.amount ?? ''}" ${tx ? '' : 'autofocus'}></label>
      <div class="form-grid">${field('Merchant or source', `<input name="merchant" list="dl-m" maxlength="120" value="${esc(t.merchant)}">${list('dl-m', uniq(state.transactions.map((x) => x.merchant)).slice(0, 200))}`)}
      ${field('Category', `<select name="category">${opts(allCategories(), t.category)}</select>`)}
      ${field('Date', `<input name="date" type="date" value="${t.date}">`)}${field('Payment method', `<input name="paymentMethod" list="dl-p" maxlength="60" value="${esc(t.paymentMethod)}">${list('dl-p', uniq(['Debit', 'Credit', 'Cash', 'Bank Transfer', ...state.transactions.map((x) => x.paymentMethod)]))}`)}</div>
      ${seg('needWant', [['need', 'Need'], ['want', 'Want'], ['neutral', 'Neither']], t.needWant, 'Need / Want')}
      ${t.items ? `<details><summary>${plural(t.items.length, 'item')} from the receipt</summary>${boughtList(t.items.map((i) => ({ name: i.name, total: i.amount })))}</details>` : ''}
      <details${extra ? ' open' : ''}><summary>More details</summary><div class="form-grid">${field('Subcategory', `<input name="subcategory" maxlength="60" value="${esc(t.subcategory)}">`)}${field('Tags, separated by commas', `<input name="tags" value="${esc(t.tags.join(', '))}">`)}
      ${field('Fixed or variable', `<select name="fixedVariable">${opts([['variable', 'Variable'], ['fixed', 'Fixed']], t.fixedVariable)}</select>`)}${field('Repeats', `<select name="recurring">${opts([['none', 'Does not repeat'], ['weekly', 'Weekly'], ['biweekly', 'Every two weeks'], ['monthly', 'Monthly'], ['yearly', 'Yearly']], t.recurring)}</select>`)}
      ${field('Notes', `<textarea name="notes" rows="2" maxlength="1000">${esc(t.notes)}</textarea>`, 'full')}</div></details>`,
    foot: `${tx ? `<button type="button" class="btn ghost danger" data-act="tx-del" data-id="${esc(tx.id)}">${Icon('trash-2')} Delete</button><button type="button" class="btn ghost" data-act="tx-copy" data-id="${esc(tx.id)}">${Icon('copy')} Duplicate</button>` : ''}<button class="btn primary">${tx ? 'Save' : 'Add'}</button>`,
    onSubmit(v) {
      if (!(Number(v.amount) > 0)) return 'Enter an amount above zero.';
      if (!Store.isKey(v.date)) return 'Choose a date.';
      // Spread the old record first: editing must keep createdAt, or streaks would shift.
      const next = Store.normalizeTx({ ...(tx || {}), ...v, id: tx?.id });
      if (tx) state.transactions = state.transactions.map((x) => (x.id === tx.id ? next : x)); else state.transactions.push(next);
      toast(tx ? 'Saved' : `${money(next.amount)} added to ${next.category}`);
      commit();
    },
  });
  // A rule fills in what the person has not chosen themselves.
  if (!tx) {
    const touched = new Set();
    form.addEventListener('change', (e) => { if (e.isTrusted) touched.add(e.target.name); });
    form.elements.merchant.addEventListener('input', () => {
      const r = Store.applyRules(state.rules, form.elements.merchant.value);
      if (!r.matched) return;
      for (const k of ['category', 'needWant', 'fixedVariable']) if (!touched.has(k)) form.elements[k].value = r[k];
    });
  }
}

const boughtList = (list) => `<ul class="bought">${list.map((p) => `<li><span>${esc(p.name)}${p.lastDate ? `<small>${esc(p.category)} · ${p.times > 1 ? `${p.times} times, last ${money(p.last)}` : 'once'} on ${day(p.lastDate)}</small>` : ''}</span><b>${money(p.total)}</b></li>`).join('')}</ul>`;

// ── RECEIPTS ───────────────────────────────────────────────────────
// receipt.js reads the photo and shows the sheet; this gives it our categories.
const RECEIPT_KINDS = { groceries: 'Groceries', eating: 'Eating Out', gas: 'Gas', transport: 'Transportation', household: 'Shopping', shopping: 'Shopping', clothing: 'Shopping', electronics: 'Shopping', health: 'Health', personal: 'Health', pets: 'Miscellaneous', school: 'School/Work', entertainment: 'Entertainment', gifts: 'Gifts' };
function scan() {
  Receipt.open({
    categories: allCategories().map((c) => [c, c]), fallback: 'Miscellaneous', kinds: RECEIPT_KINDS,
    past: () => state.transactions, today: Store.today, money, icon: Icon,
    // The built-in rules name shops ("Shell", "Amazon"), so only the person's own rules judge a product.
    rule: (text, item) => { const r = Store.applyRules(item ? state.rules.filter((x) => x.userMade) : state.rules, text); return r.matched ? r.category : null; },
    save({ merchant, date, total, entries, receiptId }) {
      const rule = Store.applyRules(state.rules, merchant);
      const added = entries.map((e) => Store.normalizeTx({ date, amount: e.amount, type: 'expense', category: e.category, merchant, items: e.items, receiptId, needWant: rule.category === e.category ? rule.needWant : 'neutral' }));
      state.transactions.push(...added);
      if ($('dlg').open) $('dlg').close();
      toast(`${money(total)} saved${added.length > 1 ? ` in ${added.length} categories` : ''}`, { undo: () => { state.transactions = state.transactions.filter((t) => t.receiptId !== receiptId); } });
      commit();
    },
  });
}

const amountField = (label, value, name = 'amount') => `<label class="field amount"><span>${label}</span><input name="${name}" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00" value="${value || ''}" autofocus></label>`;

function overallForm() {
  const had = state.monthlyBudget, avg = [1, 2, 3].map((n) => Store.summary(Store.monthOf(state, Store.addMonths(Store.today().slice(0, 7), -n))).spent).filter(Boolean);
  openDialog({
    title: 'Overall monthly budget',
    body: `${amountField('Amount for the month', had)}<p class="muted">${avg.length ? `You spent ${money(Store.sum(avg, (x) => x) / avg.length)} a month on average lately.` : 'A rough number is fine. You can change it any time.'}</p>`,
    foot: `${had ? '<button type="button" class="btn ghost danger" data-act="budget-overall-del">Remove</button>' : ''}<button class="btn primary">Save</button>`,
    onSubmit(v) { if (!(Number(v.amount) > 0)) return 'Enter an amount above zero.'; state.monthlyBudget = Number(v.amount); toast('Budget saved'); commit(); },
  });
}

function budgetForm(category = '') {
  openDialog({
    title: category ? `${category} budget` : 'Category budget',
    body: `${category ? '' : field('Category', `<select name="category">${opts(allCategories().filter((c) => !state.budgets[c]))}</select>`)}${amountField('Limit for the month', state.budgets[category])}`,
    foot: `${category ? `<button type="button" class="btn ghost danger" data-act="budget-del" data-id="${esc(category)}">Remove</button>` : ''}<button class="btn primary">Save</button>`,
    onSubmit(v) { if (!(Number(v.amount) > 0)) return 'Enter an amount above zero.'; const c = category || v.category; if (!c) return 'Choose a category.'; state.budgets = { ...state.budgets, [c]: Number(v.amount) }; toast(`${c} budget saved`); commit(); },
  });
}

function goalForm(g = null) {
  openDialog({
    title: g ? 'Edit goal' : 'New savings goal',
    body: `${field('Name', `<input name="name" maxlength="80" placeholder="Emergency fund" value="${esc(g?.name)}" ${g ? '' : 'autofocus'}>`)}<div class="form-grid">${field('Target', `<input name="target" type="number" inputmode="decimal" min="0.01" step="0.01" value="${g?.target || ''}">`)}${field('Saved so far', `<input name="current" type="number" inputmode="decimal" min="0" step="0.01" value="${g?.current || ''}">`)}${field('Finish by (optional)', `<input name="deadline" type="date" value="${g?.deadline || ''}">`)}</div>`,
    foot: `${g ? `<button type="button" class="btn ghost danger" data-act="goal-del" data-id="${esc(g.id)}">${Icon('trash-2')} Delete</button>` : ''}<button class="btn primary">${g ? 'Save' : 'Create'}</button>`,
    onSubmit(v) {
      if (!v.name.trim()) return 'Give the goal a name.'; if (!(Number(v.target) > 0)) return 'Enter a target above zero.';
      const next = Store.normalizeGoal({ createdAt: new Date().toISOString(), ...(g || {}), ...v, id: g?.id });
      if (g && !g.createdAt) delete next.createdAt;
      state.goals = g ? state.goals.map((x) => (x.id === g.id ? next : x)) : [...state.goals, next];
      toast(g ? 'Goal saved' : 'Goal created'); commit();
    },
  });
}

function fundForm(g) {
  const p = Store.goalPlan(g);
  openDialog({
    title: `Add to ${g.name}`, body: `${amountField('Amount', p.perMonth ? p.perMonth.toFixed(2) : '')}<p class="muted">${money(p.left)} to go.</p>`, foot: '<button class="btn primary">Add funds</button>',
    onSubmit(v) {
      const amount = Number(v.amount); if (!(amount > 0)) return 'Enter an amount above zero.';
      g.current = Math.round((g.current + amount) * 100) / 100; const c = { date: Store.today(), amount }; g.contributions.push(c);
      toast(`${money(amount)} added to ${g.name}`, { undo: () => { const x = byId(state.goals, g.id); if (x) { x.current = Math.max(0, Math.round((x.current - amount) * 100) / 100); x.contributions = x.contributions.filter((k) => k !== c); } } }); commit();
    },
  });
}

function ruleForm(r = null) {
  openDialog({
    title: r ? 'Edit rule' : 'Add rule',
    body: `${field('When this text appears', `<input name="text" maxlength="80" placeholder="HEB" value="${esc(r?.text)}" ${r ? '' : 'autofocus'}>`)}<div class="form-grid">${field('Look in', `<select name="field">${opts([['any', 'Merchant or notes'], ['merchant', 'Merchant'], ['notes', 'Notes']], r?.field || 'any')}</select>`)}${field('Use category', `<select name="category">${opts(allCategories(), r?.category)}</select>`)}
      ${field('Tag as', `<select name="needWant">${opts([['', 'No tag'], ['need', 'Need'], ['want', 'Want']], r?.needWant === 'neutral' ? '' : r?.needWant || '')}</select>`)}${field('Fixed or variable', `<select name="fixedVariable">${opts([['', 'Not set'], ['fixed', 'Fixed'], ['variable', 'Variable']], r?.fixedVariable || '')}</select>`)}</div>`,
    foot: `${r ? `<button type="button" class="btn ghost danger" data-act="rule-del" data-id="${esc(r.id)}">${Icon('trash-2')} Delete</button>` : ''}<button class="btn primary">${r ? 'Save' : 'Add rule'}</button>`,
    onSubmit(v) {
      if (!v.text.trim()) return 'Enter the text to look for.';
      // New rules go first, so a specific one the person writes beats a built-in one.
      const next = Store.normalizeRule(r ? { ...r, ...v } : { ...v, createdAt: new Date().toISOString(), userMade: true });
      state.rules = r ? state.rules.map((x) => (x.id === r.id ? next : x)) : [next, ...state.rules];
      toast('Rule saved'); commit();
    },
  });
}

function clearForm() {
  openDialog({
    title: 'Delete everything?', body: `<p>This deletes ${plural(state.transactions.length, 'transaction')}, your budgets, goals and rules from this browser. It cannot be undone.</p>${field('Type CLEAR to confirm', '<input name="word" autocomplete="off" autocapitalize="characters">')}`,
    foot: '<button type="button" class="btn ghost" data-act="backup">Save a backup first</button><button class="btn danger">Delete everything</button>',
    onSubmit(v) { if (v.word.trim().toUpperCase() !== 'CLEAR') return 'Type CLEAR to confirm.'; const { theme } = state; state = Store.normalizeState({ theme }); csv = null; toast('Everything deleted'); commit({ quiet: true }); go('home'); },
  });
}

function download(content, name, type) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([content], { type }));
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function readFile(file, then) {
  file.text().then(then).catch(() => toast('That file could not be read.', { kind: 'bad' }));
}

function restore(raw) {
  let data; try { data = JSON.parse(raw); } catch { data = null; }
  if (!Store.isBackup(data)) { toast('That is not a PennyWise+ Finance backup. Nothing was changed.', { kind: 'bad', ms: 6000 }); return; }
  const next = Store.normalizeState(data);
  openDialog({
    title: 'Restore this backup?', body: `<p>It holds ${plural(next.transactions.length, 'transaction')}, ${plural(next.goals.length, 'goal')} and ${plural(next.rules.length, 'rule')}. It replaces the ${plural(state.transactions.length, 'transaction')} here now.</p>`,
    foot: '<button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn primary">Restore</button>',
    onSubmit() { const old = state; state = next; applyTheme(); toast('Backup restored', { undo: () => { state = old; applyTheme(); } }); commit({ quiet: true }); },
  });
}

// ── ACTIONS ────────────────────────────────────────────────────────
// Remove from a list, with a way back that keeps the original place.
function removeFrom(key, id, text) {
  const i = state[key].findIndex((x) => x.id === id); if (i < 0) return;
  const [gone] = state[key].splice(i, 1);
  toast(text, { kind: 'info', undo: () => state[key].splice(i, 0, gone) });
  $('dlg').close(); commit({ quiet: true });
}
const Actions = {
  close: () => $('dlg').close(),
  'cheer-next': () => Rank.nextCheer(),
  scan,
  'tx-new': () => txForm(), 'tx-edit': (id) => txForm(byId(state.transactions, id)),
  'tx-del': (id) => removeFrom('transactions', id, 'Transaction deleted'),
  'tx-copy': (id) => { const t = byId(state.transactions, id); const { sample, receiptId, ...rest } = t; state.transactions.push({ ...rest, id: Store.uid(), date: Store.today(), createdAt: new Date().toISOString() }); $('dlg').close(); toast('Copied to today'); commit(); },
  more: () => { shown += 200; drawResults(); },
  filters: () => { filtersOpen = !filtersOpen; render(); }, 'filters-reset': () => { filter = freshFilter(); if (state.transactions.length && view === 'transactions' && !filtered(true).length) filter.range = 'all'; render(); },
  print: () => window.print(),
  'budget-overall': overallForm, 'budget-new': () => budgetForm(), 'budget-edit': budgetForm,
  'budget-overall-del': () => { const old = state.monthlyBudget; state.monthlyBudget = 0; $('dlg').close(); toast('Overall budget removed', { kind: 'info', undo: () => { state.monthlyBudget = old; } }); commit({ quiet: true }); },
  'budget-del': (c) => { const old = state.budgets[c]; delete state.budgets[c]; $('dlg').close(); toast(`${c} budget removed`, { kind: 'info', undo: () => { state.budgets[c] = old; } }); commit({ quiet: true }); },
  'goal-new': () => goalForm(), 'goal-edit': (id) => goalForm(byId(state.goals, id)), 'goal-fund': (id) => fundForm(byId(state.goals, id)), 'goal-del': (id) => removeFrom('goals', id, 'Goal deleted'),
  'rule-new': () => ruleForm(), 'rule-edit': (id) => ruleForm(byId(state.rules, id)), 'rule-del': (id) => removeFrom('rules', id, 'Rule deleted'),
  checkin: () => { state.checkins = [...new Set([...state.checkins, Store.today()])]; toast('Checked in. A no-spend day counts too.'); commit(); },
  'game-on': () => setGame(true),
  'export-csv': () => { const list = sortTx(filtered(true), filter.sort); if (!list.length) return toast('Nothing to export in this view', { kind: 'info' }); download(Store.toCSV(list), 'pennywise_transactions.csv', 'text/csv;charset=utf-8'); toast(`${plural(list.length, 'transaction')} exported`); },
  backup: () => { state.lastBackupReminder = Store.today(); save(); download(JSON.stringify(state, null, 2), `pennywise_backup_${Store.today()}.json`, 'application/json'); toast('Backup saved to your downloads'); if (!$('dlg').open) render(); },
  sample: () => {
    const s = Store.sampleData(), have = new Set(state.transactions.map(Store.duplicateKey));
    state.transactions.push(...s.transactions.filter((t) => !have.has(Store.duplicateKey(t))));
    state.monthlyBudget ||= s.monthlyBudget; state.budgets = { ...s.budgets, ...state.budgets }; if (!state.goals.length) state.goals.push(s.goal);
    toast('Sample data loaded. Remove it any time in Settings.', { ms: 5000 }); commit({ quiet: true });
  },
  'sample-clear': () => {
    const s = Store.sampleData();
    state.transactions = state.transactions.filter((t) => !t.sample); state.goals = state.goals.filter((g) => !g.sample);
    // Limits the person has changed since are theirs, so only untouched sample ones go.
    if (state.monthlyBudget === s.monthlyBudget) state.monthlyBudget = 0;
    for (const [c, v] of Object.entries(s.budgets)) if (state.budgets[c] === v) delete state.budgets[c];
    toast('Sample data removed'); state.game.seen = null; commit({ quiet: true });
  },
  'import-save': () => { const n = csv.result.items.length; state.transactions.push(...csv.result.items); csv = null; filter = { ...freshFilter(), range: 'all' }; toast(`${plural(n, 'transaction')} imported`); go('transactions'); commit(); },
  'cat-del': (c) => { state.categories = state.categories.filter((x) => x !== c); toast(`${c} removed. Past entries keep it.`, { kind: 'info', undo: () => { state.categories.push(c); } }); commit({ quiet: true }); },
  clear: clearForm,
  menu: () => openDialog({ title: 'More', body: `<nav class="menu" aria-label="More sections">${VIEWS.filter(([v]) => !['home', 'transactions', 'budget'].includes(v)).map(([v, t, i]) => `<a href="#/${v}" data-act="close-link" class="${v === view ? 'on' : ''}">${Icon(i)}<span>${t}</span></a>`).join('')}</nav>` }),
  'close-link': () => $('dlg').close(),
};

function setGame(on) { state.game.enabled = on; if (on) state.game.seen = null; commit({ quiet: true }); }
function applyTheme() { document.documentElement.dataset.theme = state.theme; document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); }
const readCsv = () => { csv.result = Store.readImport(csv.rows, csv.map, state, { positive: csv.positive }); render(); };

const Changes = {
  title: (el) => { state.game.title = el.value; commit(); },
  theme: (el) => { state.theme = el.value; applyTheme(); save(); },
  game: (el) => setGame(el.checked), sound: (el) => { state.game.sound = el.checked; save(); },
  weekly: (el) => { state.game.weeklyGoal = Number(el.value); commit({ quiet: true }); },
  map: (el) => { csv.map[el.dataset.id] = Number(el.value); readCsv(); }, positive: (el) => { csv.positive = el.value; readCsv(); },
  csv: (el) => el.files[0] && readFile(el.files[0], (raw) => {
    const rows = Store.parseCSV(raw);
    if (rows.length < 2) { toast('That file has no rows to import.', { kind: 'bad' }); return; }
    csv = { name: el.files[0]?.name || 'File', rows, map: Store.guessMapping(rows[0]), positive: 'income' }; readCsv();
  }),
  restore: (el) => el.files[0] && readFile(el.files[0], (raw) => { restore(raw); el.value = ''; }),
};

// ── FRAME ──────────────────────────────────────────────────────────
function render() {
  const [, title] = VIEWS.find((v) => v[0] === view), d = Rank.data;
  document.title = view === 'home' ? 'PennyWise+ Finance' : `${title} · PennyWise+ Finance`;
  $('title').textContent = title;
  $('side-nav').innerHTML = VIEWS.map(([v, t, i]) => `<a href="#/${v}"${v === view ? ' aria-current="page"' : ''}>${Icon(i)}<span>${t}</span>${v === 'rewards' && Rank.on() ? `<small>Lv ${d.level}</small>` : ''}</a>`).join('');
  const tab = (v, t, i) => `<a href="#/${v}"${v === view ? ' aria-current="page"' : ''}>${Icon(i)}<span>${t}</span></a>`;
  $('tabs').innerHTML = `${tab('home', 'Home', 'house')}${tab('transactions', 'Activity', 'arrow-left-right')}<button type="button" class="tab-add" data-act="tx-new"><i>${Icon('plus')}</i><span>Add</span></button>${tab('budget', 'Budget', 'wallet')}<button type="button" data-act="menu" class="${['home', 'transactions', 'budget'].includes(view) ? '' : 'on'}">${Icon('menu')}<span>More</span></button>`;
  const chip = $('rank-chip'); chip.hidden = !Rank.on();
  chip.className = `rank-chip flame-${d.flame.id} ${d.todayDone ? 'lit' : ''}`; chip.innerHTML = `${Icon('flame')}<b>${d.daily.current}</b><span>Lv ${d.level}</span>`;
  chip.setAttribute('aria-label', `${d.daily.current}-day streak, level ${d.level}. Open rewards`);
  $('view').className = `v-${view}`; $('view').innerHTML = Screens[view](); drawResults();
}
function go(v) { location.hash = `#/${v}`; }
function route() {
  const v = location.hash.replace(/^#\/?/, '') || 'home', next = VIEWS.some((x) => x[0] === v) ? v : 'home', moved = next !== view;
  view = next; shown = 100; render();
  if (moved) { window.scrollTo(0, 0); $('view').focus({ preventScroll: true }); }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el) { Actions[el.dataset.act]?.(el.dataset.id); return; }
  if (e.target === $('dlg')) $('dlg').close();       // the backdrop
});
document.addEventListener('change', (e) => {
  const { change, filter: key } = e.target.dataset;
  if (change) Changes[change]?.(e.target);
  if (key) {
    filter[key] = e.target.value; shown = 100;
    if (key === 'range' && filter.range === 'custom' && !filter.from) { const now = Store.today(); filter.from = `${now.slice(0, 7)}-01`; filter.to = now; }
    if (key === 'range') render(); else drawResults();
  }
});
document.addEventListener('input', (e) => { if (e.target.dataset.input === 'q') { filter.q = e.target.value; shown = 100; drawResults(); } });
document.addEventListener('submit', (e) => {
  if (e.target.dataset.form !== 'category') return;
  e.preventDefault();
  const name = e.target.elements.name.value.trim(); if (!name) return;
  if (state.categories.some((c) => Store.norm(c) === Store.norm(name))) { toast('You already have that category', { kind: 'info' }); return; }
  state.categories.push(name); toast(`${name} added`); commit();
});
$('quick').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('quick-in'), t = Store.parseQuick(input.value, state);
  if (!t) { toast('Start with an amount, like "47.50 groceries"', { kind: 'info' }); return; }
  state.transactions.push(t); input.value = '';
  toast(`${money(t.amount)} added to ${t.category}`, { undo: () => { state.transactions = state.transactions.filter((x) => x.id !== t.id); } }); commit();
});
document.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey && !document.querySelector('dialog[open]') && !e.target.closest('input,select,textarea')) { e.preventDefault(); txForm(); }
});
$('cheer').addEventListener('cancel', () => { Rank.queue = []; });
// Another tab saved: take its records rather than overwrite them with ours.
window.addEventListener('storage', (e) => { if (e.key === Store.KEY) { state = load(); Rank.update({ quiet: true }); applyTheme(); render(); } });
// Left open overnight: the day, the streak and "left to spend" all move on.
let openedOn = Store.today();
document.addEventListener('visibilitychange', () => { if (!document.hidden && openedOn !== Store.today()) { openedOn = Store.today(); commit({ quiet: true }); } });
window.addEventListener('hashchange', route);

$('scan-top').innerHTML = `${Icon('camera')} <span>Scan receipt</span>`;
$('add-top').innerHTML = `${Icon('plus')} Add`;
$('side-foot').innerHTML = `${Icon('lock')} Stored only in this browser`;
applyTheme();
Store.rememberBudget(state); Rank.update({ quiet: true });
if (localStorage.getItem(Store.KEY)) save();
route();

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => { /* works without one */ });
