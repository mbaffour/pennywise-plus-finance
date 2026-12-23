'use strict';
// ═══════════════════════════════════════════════════════════════════
// PENNYWISE+ FINANCE — store.js   |   Records: shape, parsing and sums
// ═══════════════════════════════════════════════════════════════════
//
// No DOM in here, so tools/test-store.mjs can run it in Node. The saved shape
// is the one earlier versions used (key `pennywise_plus_state_v2`), plus:
//   budgetHistory  { 'YYYY-MM': { overall, cats } }  limits in force that month
//   checkins       ['YYYY-MM-DD']                    "nothing to log today"
//   game           { enabled, sound, weeklyGoal, title, seen }
//   goals[].createdAt, goals[].contributions, rules[].createdAt/userMade
// All of them are optional, so old data and old backups load unchanged.

const Store = (() => {
  const KEY = 'pennywise_plus_state_v2';
  const LEGACY_KEY = 'pennywise_plus_state_v1';
  const THEMES = ['dark', 'light', 'ambient'];
  const CATEGORIES = ['Rent/Housing', 'Groceries', 'Eating Out', 'Transportation', 'Gas', 'Utilities', 'Subscriptions', 'Fitness', 'Health', 'School/Work', 'Shopping', 'Entertainment', 'Travel', 'Gifts', 'Savings', 'Debt', 'Miscellaneous'];
  const RULE_SEEDS = [
    ['HEB', 'Groceries', 'need', 'variable'], ['Walmart', 'Groceries', 'need', 'variable'], ['Kroger', 'Groceries', 'need', 'variable'],
    ['Spotify', 'Subscriptions', 'want', 'fixed'], ['Netflix', 'Subscriptions', 'want', 'fixed'], ['Amazon', 'Shopping', 'want', 'variable'],
    ['Uber', 'Transportation', 'want', 'variable'], ['Lyft', 'Transportation', 'want', 'variable'], ['Shell', 'Gas', 'need', 'variable'],
    ['Chevron', 'Gas', 'need', 'variable'], ['Exxon', 'Gas', 'need', 'variable'], ['Chick-fil-A', 'Eating Out', 'want', 'variable'],
    ["McDonald's", 'Eating Out', 'want', 'variable'], ['Starbucks', 'Eating Out', 'want', 'variable'],
  ];

  // ── Dates: always the person's own calendar day, never the UTC one ──
  const pad = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => keyOf(new Date());
  const toDate = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const addDays = (key, n) => { const d = toDate(key); d.setDate(d.getDate() + n); return keyOf(d); };
  const daysInMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
  const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); return keyOf(new Date(y, m - 1 + n, 1, 12)).slice(0, 7); };
  const isKey = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && keyOf(toDate(v)) === v;
  const dayCount = (from, to) => Math.round((toDate(to) - toDate(from)) / 86400000) + 1;

  function uid() {
    if (globalThis.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return `pw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }

  // ── Reading what people type and what banks export ──────────────
  function parseDate(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
    if (iso) { const k = `${iso[1]}-${pad(iso[2])}-${pad(iso[3])}`; return isKey(k) ? k : ''; }
    const parts = raw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
    if (parts) {
      const year = parts[3].length === 2 ? `20${parts[3]}` : parts[3];
      const us = `${year}-${pad(parts[1])}-${pad(parts[2])}`;
      if (isKey(us)) return us;                       // month first
      const intl = `${year}-${pad(parts[2])}-${pad(parts[1])}`;
      return isKey(intl) ? intl : '';                 // 25/12/2026 can only be day first
    }
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? '' : keyOf(d);
  }

  function parseMoney(value) {
    const raw = String(value ?? '').trim();
    if (!raw) return 0;
    const n = Number(raw.replace(/[^0-9.]/g, '') || NaN);
    if (!Number.isFinite(n)) return 0;
    return /^\(.*\)$/.test(raw) || /^[^0-9]*[-−]|-$/.test(raw) ? -n : n;
  }

  function parseCSV(text) {
    const src = String(text).replace(/^\uFEFF/, '');
    const rows = [];
    let row = [], cell = '', quoted = false;
    const endRow = () => { row.push(cell); rows.push(row); row = []; cell = ''; };
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (quoted) {
        if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && src[i + 1] === '\n') i++; if (cell || row.length) endRow(); }
      else cell += ch;
    }
    if (cell || row.length) endRow();
    return rows.filter((r) => r.some((c) => c.trim()));
  }

  const norm = (v) => String(v || '').trim().toLowerCase();
  const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
  const text = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
  const oneOf = (v, list, other) => (list.includes(v) ? v : other);

  // ── The saved shape ─────────────────────────────────────────────
  function normalizeTx(tx) {
    if (!tx || typeof tx !== 'object') return null;
    const amount = Math.abs(Number(tx.amount) || 0);
    const date = parseDate(tx.date);
    if (!date || !amount) return null;
    const tags = (Array.isArray(tx.tags) ? tx.tags : text(tx.tags).split(/[|,]/)).map(text).filter(Boolean);
    const out = {
      id: text(tx.id) || uid(),
      date, amount,
      type: tx.type === 'income' ? 'income' : 'expense',
      category: text(tx.category) || 'Miscellaneous',
      subcategory: text(tx.subcategory),
      merchant: text(tx.merchant || tx.description),
      paymentMethod: text(tx.paymentMethod || tx.payment_method || tx.method),
      tags: [...new Set(tags)],
      needWant: oneOf(tx.needWant, ['need', 'want'], 'neutral'),
      fixedVariable: oneOf(tx.fixedVariable, ['fixed'], 'variable'),
      recurring: oneOf(tx.recurring, ['weekly', 'biweekly', 'monthly', 'yearly'], 'none'),
      notes: text(tx.notes),
      createdAt: Number.isFinite(Date.parse(tx.createdAt)) ? tx.createdAt : new Date().toISOString(),
    };
    if (tx.sample) out.sample = true;
    // Read from a receipt: what was bought, and which entries came from the same one.
    const items = (Array.isArray(tx.items) ? tx.items : []).map((i) => ({ name: text(i?.name).slice(0, 80), amount: Math.abs(Number(i?.amount)) || 0 })).filter((i) => i.name).slice(0, 200);
    if (items.length) out.items = items;
    if (text(tx.receiptId)) out.receiptId = text(tx.receiptId);
    return out;
  }

  const defaultRules = () => RULE_SEEDS.map(([t, category, needWant, fixedVariable]) => ({ id: uid(), field: 'merchant', text: t, category, subcategory: '', needWant, fixedVariable }));

  function normalizeRule(r) {
    if (!r || !text(r.text)) return null;
    const out = {
      id: text(r.id) || uid(), field: oneOf(r.field, ['merchant', 'notes', 'any'], 'merchant'), text: text(r.text),
      category: text(r.category) || 'Miscellaneous', subcategory: text(r.subcategory),
      needWant: oneOf(r.needWant, ['need', 'want', 'neutral'], ''), fixedVariable: oneOf(r.fixedVariable, ['fixed', 'variable'], ''),
    };
    if (r.createdAt) out.createdAt = text(r.createdAt);
    if (r.userMade) out.userMade = true;
    return out;
  }

  function normalizeGoal(g) {
    if (!g || typeof g !== 'object') return null;
    const out = { id: text(g.id) || uid(), name: text(g.name) || 'Savings goal', target: num(g.target), current: num(g.current), deadline: isKey(g.deadline) ? g.deadline : '' };
    if (g.createdAt) out.createdAt = text(g.createdAt);
    out.contributions = (Array.isArray(g.contributions) ? g.contributions : []).filter((c) => c && isKey(c.date) && num(c.amount)).map((c) => ({ date: c.date, amount: num(c.amount) }));
    if (g.sample) out.sample = true;
    return out;
  }

  const limits = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}).filter(([k, v]) => k && num(v)).map(([k, v]) => [k, num(v)]));

  function normalizeState(raw) {
    const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const g = s.game && typeof s.game === 'object' ? s.game : {};
    const history = {};
    for (const [ym, b] of Object.entries(s.budgetHistory && typeof s.budgetHistory === 'object' ? s.budgetHistory : {})) {
      if (/^\d{4}-\d{2}$/.test(ym) && b && typeof b === 'object') history[ym] = { overall: num(b.overall), cats: limits(b.cats) };
    }
    return {
      transactions: (Array.isArray(s.transactions) ? s.transactions : []).map(normalizeTx).filter(Boolean),
      categories: [...new Set([...CATEGORIES, ...(Array.isArray(s.categories) ? s.categories.map(text).filter(Boolean) : [])])],
      budgets: limits(s.budgets),
      monthlyBudget: num(s.monthlyBudget),
      budgetHistory: history,
      debtTarget: num(s.debtTarget),
      goals: (Array.isArray(s.goals) ? s.goals : []).map(normalizeGoal).filter(Boolean),
      rules: Array.isArray(s.rules) ? s.rules.map(normalizeRule).filter(Boolean) : defaultRules(),
      checkins: [...new Set((Array.isArray(s.checkins) ? s.checkins : []).filter(isKey))].slice(-500),
      theme: oneOf(s.theme, THEMES, 'dark'),
      lastBackupReminder: isKey(s.lastBackupReminder) ? s.lastBackupReminder : '',
      game: {
        enabled: g.enabled !== false, sound: g.sound !== false,
        weeklyGoal: Math.max(1, Math.min(7, Math.round(Number(g.weeklyGoal)) || 3)),
        title: text(g.title), seen: g.seen && typeof g.seen === 'object' ? g.seen : null,
      },
    };
  }

  // Does this look like one of our backups at all? Anything else must not replace real data.
  const isBackup = (raw) => !!raw && typeof raw === 'object' && Array.isArray(raw.transactions);

  // ── Rules, duplicates, sums ─────────────────────────────────────
  function applyRules(rules, merchant, notes = '') {
    const hay = { merchant: norm(merchant), notes: norm(notes), any: norm(`${merchant} ${notes}`) };
    const r = rules.find((rule) => norm(rule.text) && (hay[rule.field] ?? hay.any).includes(norm(rule.text)));
    return { matched: !!r, category: r?.category || 'Miscellaneous', subcategory: r?.subcategory || '', needWant: r?.needWant || 'neutral', fixedVariable: r?.fixedVariable || 'variable' };
  }

  const duplicateKey = (t) => [t.date, t.type, Number(t.amount || 0).toFixed(2), norm(t.merchant), norm(t.notes)].join('|');

  const sum = (list, fn = (t) => t.amount) => list.reduce((n, t) => n + (Number(fn(t)) || 0), 0);

  // [[key, total]] from most to least
  function groupSum(list, keyFn) {
    const m = new Map();
    for (const t of list) { const k = keyFn(t); m.set(k, (m.get(k) || 0) + t.amount); }
    return [...m].sort((a, b) => b[1] - a[1]);
  }

  function summary(list) {
    const expenses = list.filter((t) => t.type === 'expense');
    const income = sum(list.filter((t) => t.type === 'income')), spent = sum(expenses);
    return { income, spent, net: income - spent, expenses, count: list.length, recurring: sum(expenses.filter((t) => t.recurring !== 'none')), byCategory: groupSum(expenses, (t) => t.category) };
  }

  // Days with no expense, counted only from the first record on and only up to
  // today: days before the app was used say nothing about spending.
  function noSpendDays(all, from, to, now = today()) {
    if (!all.length) return 0;
    const first = all.reduce((a, t) => (t.date < a ? t.date : a), all[0].date);
    const start = !from || from < first ? first : from, end = !to || to > now ? now : to;
    if (start > end) return 0;
    const spent = new Set(all.filter((t) => t.type === 'expense' && t.date >= start && t.date <= end).map((t) => t.date));
    return dayCount(start, end) - spent.size;
  }

  function monthOf(state, ym) { return state.transactions.filter((t) => t.date.startsWith(ym)); }

  // Same number of days into the month before, so a half month is never compared with a whole one.
  function monthVsLast(state, now = today()) {
    const ym = now.slice(0, 7), prev = addMonths(ym, -1), day = Number(now.slice(8));
    const last = monthOf(state, prev).filter((t) => Number(t.date.slice(8)) <= day);
    return { now: summary(monthOf(state, ym).filter((t) => t.date <= now)), last: summary(last), hasLast: last.length > 0 };
  }

  function goalPlan(goal, now = today()) {
    const left = Math.max(0, goal.target - goal.current);
    const pct = goal.target ? Math.min(1, goal.current / goal.target) : 0;
    if (!left) return { pct, left, state: 'done' };
    if (!goal.deadline) return { pct, left, state: 'open' };
    if (goal.deadline < now) return { pct, left, state: 'late' };
    return { pct, left, state: 'dated', perMonth: left / Math.max(1, Math.ceil(dayCount(now, goal.deadline) / 30.44)) };
  }

  // Budgets here have no month of their own, so note what was in force each month.
  // Past months keep the limits they had. Returns true if something changed.
  function rememberBudget(state, now = today()) {
    const ym = now.slice(0, 7), had = JSON.stringify(state.budgetHistory[ym]);
    if (state.monthlyBudget || Object.keys(state.budgets).length) state.budgetHistory[ym] = { overall: state.monthlyBudget, cats: { ...state.budgets } };
    else delete state.budgetHistory[ym];
    return JSON.stringify(state.budgetHistory[ym]) !== had;
  }

  // ── For gamify.js, which is shared with PennyWise+ ───────────────
  function gameSnapshot(state, now = today()) {
    const ids = new Map();
    const idOf = (name) => { if (!ids.has(name)) ids.set(name, ids.size + 1); return ids.get(name); };
    const NEEDS = { need: 'needs', want: 'wants' };
    return {
      today: now,
      transactions: state.transactions.map((t) => ({ date: t.date, createdAt: t.createdAt, type: t.type, amount: t.amount, categoryId: idOf(t.category), needsWants: NEEDS[t.needWant] || null })),
      goals: state.goals.map((g) => ({ createdAt: g.createdAt, targetAmount: g.target, currentAmount: g.current, contributions: g.contributions })),
      budgets: Object.entries(state.budgetHistory).flatMap(([yearMonth, b]) => [
        ...(b.overall ? [{ yearMonth, categoryId: null, amount: b.overall }] : []),
        ...Object.entries(b.cats).map(([name, amount]) => ({ yearMonth, categoryId: idOf(name), amount })),
      ]),
      rules: state.rules.map((r) => ({ merchantPattern: r.text, createdAt: r.createdAt, userMade: r.userMade })),
      defaultRulePatterns: RULE_SEEDS.map((r) => r[0]),
      checkins: state.checkins,
      weeklyGoal: state.game.weeklyGoal,
    };
  }

  // ── CSV import ──────────────────────────────────────────────────
  const IMPORT_FIELDS = [
    ['date', 'Date', /date|posted/], ['amount', 'Amount', /^amount$|transaction amount|^net$/], ['type', 'Type (income or expense)', /^type$|transaction type/],
    ['debit', 'Money out', /debit|withdrawal|spent|charge/], ['credit', 'Money in', /credit|deposit|income/],
    ['merchant', 'Merchant', /merchant|vendor|payee|source/], ['description', 'Description', /description|desc|details|name/],
    ['category', 'Category', /^category/], ['paymentMethod', 'Payment method', /payment|method|account/], ['notes', 'Notes', /note|memo/], ['tags', 'Tags', /tag/],
    ['subcategory', 'Subcategory', /sub ?category/], ['needWant', 'Need or want', /need ?want/], ['fixedVariable', 'Fixed or variable', /fixed ?variable/], ['recurring', 'Repeats', /recurring/],
  ];
  // One header is never used twice, and each field takes the first that fits.
  function guessMapping(headers) {
    const taken = new Set(), map = {};
    const clean = headers.map((h) => norm(h).replace(/[_-]+/g, ' '));
    for (const [field, , re] of IMPORT_FIELDS) {
      const i = clean.findIndex((h, k) => !taken.has(k) && re.test(h));
      map[field] = i; if (i >= 0) taken.add(i);
    }
    return map;
  }

  // positive: what an unsigned amount means ('income' or 'expense')
  function readImport(rows, map, state, { positive = 'income' } = {}) {
    const seen = new Set(state.transactions.map(duplicateKey));
    const out = { items: [], duplicates: 0, errors: 0 };
    for (const row of rows.slice(1)) {
      const cell = (f) => (map[f] >= 0 ? String(row[map[f]] ?? '').trim() : '');
      const description = cell('description'), merchant = cell('merchant') || description;
      const notes = [cell('notes'), description && merchant !== description ? description : ''].filter(Boolean).join(' - ');
      let amount = parseMoney(cell('amount')), type = amount < 0 ? (positive === 'income' ? 'expense' : 'income') : positive;
      if (!amount) {
        const credit = Math.abs(parseMoney(cell('credit'))), debit = Math.abs(parseMoney(cell('debit')));
        amount = debit || credit; type = debit ? 'expense' : 'income';
      }
      const said = norm(cell('type'));
      if (/^(income|credit|deposit)/.test(said)) type = 'income';
      else if (/^(expense|debit|withdrawal|sale|payment)/.test(said)) type = 'expense';
      const rule = applyRules(state.rules, merchant, notes);
      const tx = normalizeTx({
        date: cell('date'), type, amount, merchant, notes,
        category: cell('category') || rule.category, subcategory: cell('subcategory') || rule.subcategory,
        paymentMethod: cell('paymentMethod'), tags: cell('tags') || 'imported',
        needWant: norm(cell('needWant')) || rule.needWant, fixedVariable: norm(cell('fixedVariable')) || rule.fixedVariable, recurring: norm(cell('recurring')),
      });
      if (!tx) { out.errors++; continue; }
      const key = duplicateKey(tx);
      if (seen.has(key)) { out.duplicates++; continue; }
      seen.add(key); out.items.push(tx);
    }
    return out;
  }

  const CSV_COLUMNS = ['date', 'type', 'amount', 'category', 'subcategory', 'merchant', 'paymentMethod', 'tags', 'needWant', 'fixedVariable', 'recurring', 'notes'];
  function toCSV(list) {
    const cell = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
    return [CSV_COLUMNS.map(cell).join(','), ...list.map((t) => CSV_COLUMNS.map((c) => cell(c === 'tags' ? t.tags.join('|') : t[c])).join(','))].join('\n');
  }

  // "47.50 groceries", "HEB 32", "+2200 paycheck"
  function parseQuick(input, state) {
    const m = String(input).match(/([+-]?)\s*\$?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?|\.\d{1,2})(?![\d.])/);
    if (!m || !num(m[2].replace(/,/g, ''))) return null;
    const rest = `${input.slice(0, m.index)} ${input.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim();
    const rule = applyRules(state.rules, rest);
    const cat = rest && state.categories.find((c) => norm(c) === norm(rest) || norm(c).split(/[/ ]/).includes(norm(rest)));
    return normalizeTx({
      date: today(), type: m[1] === '+' ? 'income' : 'expense', amount: m[2].replace(/,/g, ''),
      merchant: cat ? '' : rest, category: cat || rule.category, subcategory: rule.subcategory, needWant: rule.needWant, fixedVariable: rule.fixedVariable,
    });
  }

  // ── Sample data, always in the current and last month ────────────
  function sampleData(now = today()) {
    const ym = now.slice(0, 7), prev = addMonths(ym, -1);
    const rows = [
      [1, 'income', 2200, 'School/Work', 'Stipend', 'Direct Deposit', 'stipend', 'neutral', 'fixed', 'monthly'],
      [1, 'expense', 850, 'Rent/Housing', 'Apartment', 'Bank Transfer', 'rent', 'need', 'fixed', 'monthly'],
      [2, 'expense', 42.18, 'Groceries', 'HEB', 'Debit', 'food', 'need', 'variable', 'none'],
      [3, 'expense', 12.95, 'Eating Out', 'Torchys', 'Credit', 'tacos', 'want', 'variable', 'none'],
      [4, 'expense', 9.99, 'Subscriptions', 'Spotify', 'Credit', 'music', 'want', 'fixed', 'monthly'],
      [5, 'expense', 33.2, 'Gas', 'Shell', 'Credit', 'car', 'need', 'variable', 'none'],
      [6, 'expense', 18.5, 'Fitness', 'Rec Sports', 'Debit', 'health', 'need', 'variable', 'none'],
      [8, 'expense', 64.77, 'Shopping', 'Walmart', 'Debit', 'supplies', 'want', 'variable', 'none'],
      [11, 'expense', 57.4, 'Groceries', 'Kroger', 'Debit', 'food', 'need', 'variable', 'none'],
      [14, 'expense', 23.6, 'Eating Out', 'Chick-fil-A', 'Credit', 'lunch', 'want', 'variable', 'none'],
      [17, 'expense', 71.05, 'Utilities', 'City Power', 'Bank Transfer', 'home', 'need', 'fixed', 'monthly'],
      [20, 'expense', 38.9, 'Groceries', 'HEB', 'Debit', 'food', 'need', 'variable', 'none'],
      [24, 'expense', 29.99, 'Entertainment', 'Cinema', 'Credit', 'fun', 'want', 'variable', 'none'],
    ];
    const make = (month, scale) => rows.map(([d, type, amount, category, merchant, paymentMethod, tag, needWant, fixedVariable, recurring]) => {
      const date = `${month}-${pad(d)}`;
      return normalizeTx({ date, type, amount: Math.round((fixedVariable === 'fixed' ? amount : amount * scale) * 100) / 100, category, merchant, paymentMethod, tags: [tag], needWant, fixedVariable, recurring, notes: 'Sample transaction', createdAt: `${date}T12:00:00`, sample: true });
    });
    return {
      transactions: [...make(prev, 1.15), ...make(ym, 1)].filter((t) => t.date <= now),
      monthlyBudget: 1400,
      budgets: { Groceries: 250, 'Eating Out': 40, Gas: 120, Subscriptions: 50 },
      goal: { id: uid(), name: 'Emergency fund', target: 1000, current: 275, deadline: addDays(now, 180), createdAt: `${now}T12:00:00`, contributions: [], sample: true },
    };
  }

  return {
    KEY, LEGACY_KEY, THEMES, CATEGORIES, RULE_SEEDS, IMPORT_FIELDS,
    keyOf, today, toDate, addDays, addMonths, daysInMonth, isKey, dayCount, uid, norm, num,
    parseDate, parseMoney, parseCSV, parseQuick, normalizeState, normalizeTx, normalizeRule, normalizeGoal, isBackup,
    applyRules, duplicateKey, sum, groupSum, summary, noSpendDays, monthOf, monthVsLast, goalPlan, rememberBudget,
    gameSnapshot, guessMapping, readImport, toCSV, sampleData,
  };
})();

if (typeof module !== 'undefined') module.exports = Store;
