'use strict';
// ═══════════════════════════════════════════════════════════════════
// PENNYWISE+ — gamify.js   |   Rank: XP, levels, streaks, quests, awards
// ═══════════════════════════════════════════════════════════════════
//
// Everything here is DERIVED from records the app already keeps
// (transactions, goals, budgets, rules). Nothing is counted up and stored:
//   1. It cannot drift. Delete a typo and its XP goes with it; restore a
//      backup and your rank comes back exactly.
//   2. It cannot be farmed. Every source has a per-day cap, so logging the
//      same coffee forty times earns what logging it a few times does, and a
//      CSV import of a year of history counts as one day of bookkeeping.
//   3. It rewards the habit, never the money. XP comes from keeping records,
//      planning and saving on purpose. No XP is ever tied to how much you
//      earn or how much you have, and spending is never a target.
//
// The only things stored (settings key `gamify`) are preferences, which
// celebrations have already been shown, the chosen title, and "nothing to
// log today" check-ins — a no-spend day is a real day of bookkeeping too.
//
// Pure functions take a plain snapshot, so tools/test-gamify.mjs can run them
// in Node without a browser.

const Gamify = (() => {
  // ── DATES (local calendar days) ───────────────────────────────────
  const pad = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const isKey = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  function dayOf(v) {
    if (isKey(v)) return v;
    const t = Date.parse(v);
    return Number.isFinite(t) ? keyOf(new Date(t)) : null;
  }
  const keyToDate = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const addDays = (k, n) => { const d = keyToDate(k); d.setDate(d.getDate() + n); return keyOf(d); };
  // Weeks start on Monday.
  const weekOf = (k) => { const d = keyToDate(k); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return keyOf(d); };
  const monthOf = (k) => k.slice(0, 7);
  const lastDayOfMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return keyOf(new Date(y, m, 0, 12)); };
  const nextMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`; };

  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  const n0 = (v) => Math.round(v).toLocaleString('en-US');

  // ── LEVELS & RANKS ────────────────────────────────────────────────
  // Total XP to reach level L is 60·(L−1)². Someone who logs most days and
  // keeps a budget earns ~400–500 XP a week: level 5 in about two weeks,
  // level 10 in two to three months, level 20 after most of a year.
  const MAX_LEVEL = 99;
  const xpForLevel = (L) => 60 * (L - 1) ** 2;
  function levelFor(xp) {
    const L = Math.min(MAX_LEVEL, Math.floor(1 + Math.sqrt(Math.max(0, xp) / 60)));
    const floor = xpForLevel(L), next = L >= MAX_LEVEL ? floor : xpForLevel(L + 1);
    return { level: L, floor, next, into: xp - floor, span: next - floor, pct: L >= MAX_LEVEL ? 1 : (xp - floor) / (next - floor) };
  }

  // Coin ranks. `metal` picks the colour of the level dial.
  const RANKS = [
    { min: 1,  name: 'Penny',         metal: 'bronze',   blurb: 'Every record starts here.' },
    { min: 5,  name: 'Nickel',        metal: 'silver',   blurb: 'You know where your money goes.' },
    { min: 10, name: 'Dime',          metal: 'silver',   blurb: 'Small, steady and worth more than it looks.' },
    { min: 15, name: 'Quarter',       metal: 'silver',   blurb: 'A quarter of the way to fluent with money.' },
    { min: 20, name: 'Half Dollar',   metal: 'silver',   blurb: 'Planning is a habit now.' },
    { min: 30, name: 'Silver Dollar', metal: 'silver',   blurb: 'Your books are in better shape than most.' },
    { min: 45, name: 'Gold Eagle',    metal: 'gold',     blurb: 'Years of steady records.' },
    { min: 60, name: 'Platinum',      metal: 'platinum', blurb: 'The rarest coin in the drawer.' },
  ];
  function rankFor(level) {
    let i = 0;
    RANKS.forEach((r, k) => { if (level >= r.min) i = k; });
    return { ...RANKS[i], index: i, next: RANKS[i + 1] || null };
  }

  // ── FLAME ─────────────────────────────────────────────────────────
  // The day streak's flame changes as it grows, so there is something to look
  // forward to between milestones. Colour only: no XP is tied to a stage.
  const FLAMES = [
    { min: 0,   id: 'kindled', name: 'Kindled' },
    { min: 7,   id: 'roaring', name: 'Roaring' },
    { min: 30,  id: 'blue',    name: 'Blue flame' },
    { min: 100, id: 'eternal', name: 'Eternal' },
  ];
  function flameFor(days) {
    let i = 0;
    FLAMES.forEach((f, k) => { if (days >= f.min) i = k; });
    return { ...FLAMES[i], index: i, next: FLAMES[i + 1] || null };
  }

  // The one thing closest to done: the next award tier or flame stage.
  function nextUp(badges, daily) {
    const list = badges.filter((b) => b.next).map((b) => ({
      kind: 'badge', icon: b.icon, tier: b.tier, name: `${TIERS[b.tier]} ${b.name}`, pct: b.pct,
      left: b.next - b.value, have: b.value, need: b.next, unit: b.unit, title: BADGE_TITLES[b.id]?.[b.tier - 1] || null,
    }));
    const flame = flameFor(daily.current);
    if (daily.current > 0 && flame.next) {
      list.push({ kind: 'flame', icon: 'flame', flame: flame.next.id, name: flame.next.name, pct: (daily.current - flame.min) / (flame.next.min - flame.min),
        left: flame.next.min - daily.current, have: daily.current, need: flame.next.min, unit: 'day streak', title: null });
    }
    return list.sort((a, b) => b.pct - a.pct || a.left - b.left)[0] || null;
  }

  // ── XP RULES ──────────────────────────────────────────────────────
  // [xp each, max per day]. The caps are what make it un-farmable.
  const XP = {
    entry:        [5, 15],   // a transaction recorded (by the day it was entered, not its date)
    sorted:       [2, 15],   // an entry tagged as a need or a want
    logDay:       [10, 1],   // any bookkeeping that day, or a "nothing to log" check-in
    contribution: [15, 3],   // money put toward a savings goal
    goalMade:     [20, 2],
    ruleMade:     [10, 3],   // an auto-categorize rule you wrote
  };
  const BUDGET_MONTH_XP = 50;       // a month with a budget in place
  const UNDER_BUDGET_XP = 150;      // a finished month at or under the overall budget
  const CATEGORY_KEPT_XP = 10;      // each category budget kept in a finished month (max 10 a month)
  const GOAL_REACHED_XP = 200;
  const WEEK_GOAL_XP = 50;          // a week that met your check-in goal
  const ALL_QUESTS_XP = 40;         // all three of a week's quests done
  // A finished month only counts as "kept" if it was actually tracked — not
  // logging anything must never look like not spending anything.
  const MIN_TRACKED_DAYS = 6;
  const STREAK_MILESTONES = [[7, 50], [14, 75], [30, 150], [60, 200], [100, 400], [180, 500], [365, 1000]];

  // ── QUESTS ────────────────────────────────────────────────────────
  // Three a week, one per slot, chosen by the week alone so a past week's
  // quests never change after the fact.
  const QUESTS = {
    days3:   { slot: 'habit', icon: 'calendar-check', label: 'Log on 3 different days',      hint: 'Any entry counts, or "Nothing to log today"', xp: 40, test: (w) => w.logDays >= 3, prog: (w) => [Math.min(3, w.logDays), 3] },
    entries: { slot: 'habit', icon: 'receipt',        label: 'Record 10 entries',            hint: 'Quick add is the fastest way',               xp: 40, test: (w) => w.entries >= 10, prog: (w) => [Math.min(10, w.entries), 10] },
    days5:   { slot: 'habit', icon: 'flame',          label: 'Log on 5 different days',      hint: 'A minute a day is enough',                    xp: 60, test: (w) => w.logDays >= 5, prog: (w) => [Math.min(5, w.logDays), 5] },
    sort5:   { slot: 'plan',  icon: 'tag',            label: 'Tag 5 entries as need or want', hint: 'In the entry form, under Need / Want',       xp: 30, test: (w) => w.sorted >= 5, prog: (w) => [Math.min(5, w.sorted), 5] },
    save:    { slot: 'plan',  icon: 'piggy-bank',     label: 'Add money to a savings goal',  hint: 'Goals → Add funds',                           xp: 40, test: (w) => w.contributions > 0 },
    budget:  { slot: 'plan',  icon: 'wallet',         label: 'Have a budget for this month', hint: 'Budget → set an overall or category limit',   xp: 30, test: (w) => w.budgetSet },
    rule:    { slot: 'plan',  icon: 'wand-sparkles',  label: 'Write an auto-categorize rule', hint: 'Rules → Add rule',                          xp: 30, test: (w) => w.rulesMade > 0 },
    less:    { slot: 'bonus', icon: 'trending-down',  label: 'Spend less than last week',    hint: 'Counts once you have logged on 3 days',       xp: 50, test: (w) => w.logDays >= 3 && w.lastSpent > 0 && w.spent < w.lastSpent, prog: (w) => [Math.min(3, w.logDays), 3] },
    nospend: { slot: 'bonus', icon: 'sparkles',       label: 'Have 2 no-spend days',         hint: 'Days with no expenses, in a week you logged on 3+ days', xp: 50, test: (w) => w.logDays >= 3 && w.noSpend >= 2, prog: (w) => [Math.min(2, w.logDays >= 3 ? w.noSpend : 0), 2] },
    sortall: { slot: 'bonus', icon: 'list-checks',    label: 'Tag every expense this week',  hint: 'At least 5 expenses, each a need or a want',  xp: 50, test: (w) => w.expenses >= 5 && w.sortedExpenses === w.expenses, prog: (w) => [w.sortedExpenses, Math.max(5, w.expenses)] },
  };
  const SLOTS = ['habit', 'plan', 'bonus'];
  function questsFor(weekKey) {
    return SLOTS.map((slot) => {
      const ids = Object.keys(QUESTS).filter((k) => QUESTS[k].slot === slot);
      return ids[hash(`${weekKey}:${slot}`) % ids.length];
    });
  }

  // ── AWARDS ────────────────────────────────────────────────────────
  // Tiered tracks: bronze → silver → gold → platinum.
  const TIERS = ['Bronze', 'Silver', 'Gold', 'Platinum'];
  const BADGES = [
    { id: 'entries',  icon: 'receipt',        name: 'Bookkeeper',    unit: 'entries',          th: [10, 100, 500, 2000], desc: 'Transactions recorded' },
    { id: 'days',     icon: 'calendar-check', name: 'Steady Hand',   unit: 'days',             th: [7, 30, 100, 365],    desc: 'Days with money logged' },
    { id: 'streak',   icon: 'flame',          name: 'Unbroken',      unit: 'day streak',       th: [7, 30, 100, 365],    desc: 'Longest run of days in a row' },
    { id: 'weeks',    icon: 'calendar-days',  name: 'Clockwork',     unit: 'weeks in a row',   th: [4, 12, 26, 52],      desc: 'Longest run of weeks meeting your check-in goal' },
    { id: 'planner',  icon: 'wallet',         name: 'Planner',       unit: 'months',           th: [1, 3, 6, 12],        desc: 'Months with a budget in place' },
    { id: 'under',    icon: 'shield-check',   name: 'Under Budget',  unit: 'months',           th: [1, 3, 6, 12],        desc: 'Finished months at or under your overall budget' },
    { id: 'saver',    icon: 'piggy-bank',     name: 'Saver',         unit: 'deposits',         th: [1, 10, 50, 150],     desc: 'Times you added money to a savings goal' },
    { id: 'goals',    icon: 'target',         name: 'Goal Getter',   unit: 'goals reached',    th: [1, 3, 5, 10],        desc: 'Savings goals fully funded' },
    { id: 'sorted',   icon: 'tag',            name: 'Sorted',        unit: 'tagged entries',   th: [25, 100, 500, 2000], desc: 'Entries tagged as a need or a want' },
    { id: 'rules',    icon: 'wand-sparkles',  name: 'Automator',     unit: 'rules',            th: [1, 5, 15, 30],       desc: 'Auto-categorize rules you wrote' },
    { id: 'quests',   icon: 'scroll-text',    name: 'Questing',      unit: 'quests',           th: [5, 25, 75, 200],     desc: 'Weekly quests completed' },
  ];
  // Cosmetic, earned and chosen: every rank reached, and silver / gold /
  // platinum in any award track, unlocks a title to show under your level.
  const BADGE_TITLES = {
    entries: ['Record Keeper', 'Ledger Pro', 'Master of Ledgers'],
    days:    ['Regular', 'Daily Ledger', 'Ever Present'],
    streak:  ['On a Roll', 'Unbroken', 'Iron Habit'],
    weeks:   ['Clockwork', 'Metronome', 'Like Clockwork'],
    planner: ['Planner', 'Strategist', 'Architect'],
    under:   ['Budget Keeper', 'Frugal', 'Budget Master'],
    saver:   ['Saver', 'Stacker', 'Vault Builder'],
    goals:   ['Goal Getter', 'Finisher', 'Dream Funder'],
    sorted:  ['Sorted', 'Clear Eyed', 'Needs First'],
    rules:   ['Automator', 'Rule Maker', 'Autopilot'],
    quests:  ['Questing', 'Questsmith', 'Quest Master'],
  };
  const TITLE_ID_RE = /^(rank:[0-7]|badge:[a-z]+:[234])$/;
  function titleFor(id) {
    if (typeof id !== 'string' || !TITLE_ID_RE.test(id)) return null;
    const [kind, a, t] = id.split(':');
    if (kind === 'rank') return RANKS[Number(a)]?.name || null;
    return BADGE_TITLES[a]?.[Number(t) - 2] || null;
  }

  // ── SNAPSHOT → DAY FACTS ──────────────────────────────────────────
  // snap = { transactions, goals, budgets, rules, defaultRulePatterns, checkins, weeklyGoal, today }
  function blankDay() {
    return { entries: 0, sorted: 0, checkin: false, contributions: 0, goalsMade: 0, rulesMade: 0, spent: 0, hasExpenseDate: false };
  }

  function collect(snap) {
    const days = new Map();
    const at = (k) => { if (!days.has(k)) days.set(k, blankDay()); return days.get(k); };
    const today = snap.today;
    const spentByDate = new Map();      // by the transaction's own date
    const tracked = new Map();          // month → set of log days

    for (const t of snap.transactions || []) {
      const k = dayOf(t.createdAt) || dayOf(t.date);
      if (!k || k > today) continue;
      const d = at(k);
      d.entries++;
      if (t.needsWants === 'needs' || t.needsWants === 'wants') d.sorted++;
      if (t.type === 'expense' && isKey(t.date)) spentByDate.set(t.date, (spentByDate.get(t.date) || 0) + (Number(t.amount) || 0));
    }
    for (const c of snap.checkins || []) { const k = dayOf(c); if (k && k <= today) at(k).checkin = true; }
    for (const g of snap.goals || []) {
      const k = dayOf(g.createdAt); if (k && k <= today) at(k).goalsMade++;
      for (const c of Array.isArray(g.contributions) ? g.contributions : []) {
        const ck = dayOf(c?.date); if (ck && ck <= today && Number(c.amount) > 0) at(ck).contributions++;
      }
    }
    const defaults = new Set(snap.defaultRulePatterns || []);
    for (const r of snap.rules || []) {
      if (defaults.has(r.merchantPattern) && !r.userMade) continue;
      const k = dayOf(r.createdAt); if (k && k <= today) at(k).rulesMade++;
    }
    for (const [k, d] of days) {
      if (isLit(d)) { const m = monthOf(k); if (!tracked.has(m)) tracked.set(m, new Set()); tracked.get(m).add(k); }
    }
    return { days, spentByDate, tracked };
  }

  const isLit = (d) => !!d && (d.entries > 0 || d.checkin || d.contributions > 0);

  function dayXP(d) {
    const c = (key, n) => Math.min(n, XP[key][1]) * XP[key][0];
    return c('entry', d.entries) + c('sorted', d.sorted) + c('logDay', isLit(d) ? 1 : 0)
      + c('contribution', d.contributions) + c('goalMade', d.goalsMade) + c('ruleMade', d.rulesMade);
  }

  // ── STREAKS ───────────────────────────────────────────────────────
  // Daily: consecutive days with any bookkeeping. Every 7 days in a row bank
  // a freeze (max 2); a missed day spends one automatically. Today never
  // breaks the streak — it is not over yet.
  function dailyStreak(days, today) {
    const lit = [...days.keys()].filter((k) => isLit(days.get(k))).sort();
    const out = { current: 0, longest: 0, bank: 0, frozen: [], milestones: [], todayDone: isLit(days.get(today)) };
    if (!lit.length) return out;
    let streak = 0, since = 0, bank = 0;
    for (let k = lit[0], guard = 0; k <= today && guard < 4000; k = addDays(k, 1), guard++) {
      if (isLit(days.get(k))) {
        streak++; since++;
        if (since === 7) { bank = Math.min(2, bank + 1); since = 0; }
        for (const [n, xp] of STREAK_MILESTONES) if (streak === n) out.milestones.push({ n, xp, day: k });
        out.longest = Math.max(out.longest, streak);
      } else if (k === today) {
        // still to come
      } else if (streak > 0 && bank > 0) {
        bank--; out.frozen.push(k);
      } else { streak = 0; since = 0; }
    }
    return { ...out, current: streak, bank };
  }

  // Weekly: consecutive Monday–Sunday weeks with at least `goal` log days.
  // The week in progress counts once met and never breaks the run early.
  function weeklyStreak(days, today, goal) {
    const perWeek = new Map();
    for (const [k, d] of days) if (isLit(d)) perWeek.set(weekOf(k), (perWeek.get(weekOf(k)) || 0) + 1);
    const thisWeek = weekOf(today);
    const out = { goal, current: 0, longest: 0, thisWeek: perWeek.get(thisWeek) || 0, metWeeks: [] };
    const weeks = [...perWeek.keys()].sort();
    if (!weeks.length) return out;
    let run = 0;
    for (let w = weeks[0], guard = 0; w <= thisWeek && guard < 800; w = addDays(w, 7), guard++) {
      if ((perWeek.get(w) || 0) >= goal) { run++; out.metWeeks.push(w); out.longest = Math.max(out.longest, run); }
      else if (w !== thisWeek) run = 0;
    }
    return { ...out, current: run };
  }

  // ── WEEK FACTS (for quests) ───────────────────────────────────────
  function weekFacts(weekKey, ctx) {
    const { days, spentByDate, budgetMonths, today } = ctx;
    const w = { logDays: 0, entries: 0, sorted: 0, contributions: 0, rulesMade: 0, spent: 0, lastSpent: 0, noSpend: 0,
                expenses: 0, sortedExpenses: 0, budgetSet: false };
    for (let i = 0; i < 7; i++) {
      const k = addDays(weekKey, i);
      if (k > today) break;
      const d = days.get(k);
      if (isLit(d)) w.logDays++;
      if (d) { w.entries += d.entries; w.sorted += d.sorted; w.contributions += d.contributions; w.rulesMade += d.rulesMade; }
      const s = spentByDate.get(k) || 0;
      w.spent += s;
      if (s === 0 && k < today) w.noSpend++;
      if (budgetMonths.has(monthOf(k))) w.budgetSet = true;
      w.lastSpent += spentByDate.get(addDays(k, -7)) || 0;
    }
    const exp = ctx.expensesByWeek.get(weekKey);
    if (exp) { w.expenses = exp.n; w.sortedExpenses = exp.sorted; }
    return w;
  }

  // ── EVERYTHING ────────────────────────────────────────────────────
  function compute(snap) {
    const today = snap.today;
    const goal = Math.max(1, Math.min(7, Math.round(Number(snap.weeklyGoal) || 3)));
    const { days, spentByDate, tracked } = collect(snap);

    const expensesByWeek = new Map();
    for (const t of snap.transactions || []) {
      if (t.type !== 'expense' || !isKey(t.date) || t.date > today) continue;
      const wk = weekOf(t.date);
      const e = expensesByWeek.get(wk) || { n: 0, sorted: 0 };
      e.n++; if (t.needsWants === 'needs' || t.needsWants === 'wants') e.sorted++;
      expensesByWeek.set(wk, e);
    }

    // Budgets by month: overall (categoryId null) and per category.
    const budgetMonths = new Map();
    for (const b of snap.budgets || []) {
      if (!(Number(b.amount) > 0) || typeof b.yearMonth !== 'string') continue;
      const m = budgetMonths.get(b.yearMonth) || { overall: 0, cats: new Map() };
      if (b.categoryId === null || b.categoryId === undefined) m.overall = Number(b.amount);
      else m.cats.set(Number(b.categoryId), Number(b.amount));
      budgetMonths.set(b.yearMonth, m);
    }
    const spentByMonth = new Map(), spentByMonthCat = new Map();
    for (const t of snap.transactions || []) {
      if (t.type !== 'expense' || !isKey(t.date)) continue;
      const ym = monthOf(t.date), amt = Number(t.amount) || 0;
      spentByMonth.set(ym, (spentByMonth.get(ym) || 0) + amt);
      const key = `${ym}|${Number(t.categoryId)}`;
      spentByMonthCat.set(key, (spentByMonthCat.get(key) || 0) + amt);
    }

    let xp = 0;
    const ledger = { daily: 0, months: 0, goals: 0, weeks: 0, quests: 0, streak: 0 };
    let logDays = 0, entries = 0, sorted = 0, contributions = 0, rulesMade = 0;
    for (const [, d] of days) {
      const v = dayXP(d); xp += v; ledger.daily += v;
      if (isLit(d)) logDays++;
      entries += d.entries; sorted += d.sorted; contributions += d.contributions; rulesMade += d.rulesMade;
    }

    // Months
    const thisMonth = monthOf(today);
    let plannedMonths = 0, underMonths = 0;
    const monthLog = [];
    for (const [ym, b] of [...budgetMonths].sort()) {
      if (ym > thisMonth) continue;
      plannedMonths++; xp += BUDGET_MONTH_XP; ledger.months += BUDGET_MONTH_XP;
      const finished = lastDayOfMonth(ym) < today;
      const trackedDays = tracked.get(ym)?.size || 0;
      if (!finished || trackedDays < MIN_TRACKED_DAYS) continue;
      const spent = spentByMonth.get(ym) || 0;
      if (b.overall > 0 && spent <= b.overall) { underMonths++; xp += UNDER_BUDGET_XP; ledger.months += UNDER_BUDGET_XP; monthLog.push(ym); }
      let kept = 0;
      for (const [cat, amt] of b.cats) if ((spentByMonthCat.get(`${ym}|${cat}`) || 0) <= amt) kept++;
      const v = Math.min(10, kept) * CATEGORY_KEPT_XP; xp += v; ledger.months += v;
    }

    // Goals reached
    let goalsReached = 0;
    for (const g of snap.goals || []) {
      if (Number(g.targetAmount) > 0 && Number(g.currentAmount) >= Number(g.targetAmount)) { goalsReached++; xp += GOAL_REACHED_XP; ledger.goals += GOAL_REACHED_XP; }
    }

    // Streaks
    const daily = dailyStreak(days, today);
    for (const m of daily.milestones) { xp += m.xp; ledger.streak += m.xp; }
    const weekly = weeklyStreak(days, today, goal);
    xp += weekly.metWeeks.length * WEEK_GOAL_XP; ledger.weeks += weekly.metWeeks.length * WEEK_GOAL_XP;

    // Quests, every week from the first record to this one
    const ctx = { days, spentByDate, budgetMonths, today, expensesByWeek };
    const thisWeek = weekOf(today);
    const litKeys = [...days.keys()].filter((k) => isLit(days.get(k))).sort();
    let questsDone = 0;
    if (litKeys.length) {
      for (let w = weekOf(litKeys[0]), guard = 0; w <= thisWeek && guard < 800; w = addDays(w, 7), guard++) {
        if (w === thisWeek) continue;
        const f = weekFacts(w, ctx);
        let done = 0;
        for (const id of questsFor(w)) if (QUESTS[id].test(f)) { done++; xp += QUESTS[id].xp; ledger.quests += QUESTS[id].xp; }
        if (done === 3) { xp += ALL_QUESTS_XP; ledger.quests += ALL_QUESTS_XP; }
        questsDone += done;
      }
    }
    const nowFacts = weekFacts(thisWeek, ctx);
    const quests = questsFor(thisWeek).map((id) => {
      const q = QUESTS[id];
      const done = q.test(nowFacts);
      const [have, need] = q.prog ? q.prog(nowFacts) : [done ? 1 : 0, 1];
      return { id, key: `${thisWeek}:${id}`, icon: q.icon, label: q.label, hint: q.hint, xp: q.xp, done, have: done ? need : have, need };
    });
    const doneNow = quests.filter((q) => q.done);
    for (const q of doneNow) { xp += q.xp; ledger.quests += q.xp; }
    if (doneNow.length === 3) { xp += ALL_QUESTS_XP; ledger.quests += ALL_QUESTS_XP; }
    questsDone += doneNow.length;

    // Awards
    const values = {
      entries, days: logDays, streak: daily.longest, weeks: weekly.longest, planner: plannedMonths, under: underMonths,
      saver: contributions, goals: goalsReached, sorted, rules: rulesMade, quests: questsDone,
    };
    const badges = BADGES.map((b) => {
      const v = values[b.id] || 0;
      let tier = 0; b.th.forEach((t, i) => { if (v >= t) tier = i + 1; });
      const nextTh = b.th[tier] ?? null;
      const prevTh = tier ? b.th[tier - 1] : 0;
      return { ...b, value: v, tier, tierName: tier ? TIERS[tier - 1] : null, next: nextTh,
               pct: nextTh ? Math.max(0, Math.min(1, (v - prevTh) / (nextTh - prevTh))) : 1 };
    });

    const lv = levelFor(xp);
    const rank = rankFor(lv.level);
    const titles = RANKS.map((r, i) => ({ id: `rank:${i}`, name: r.name, unlocked: i <= rank.index, req: `Reach level ${r.min}` }));
    for (const b of badges) (BADGE_TITLES[b.id] || []).forEach((name, k) => {
      const t = k + 2; titles.push({ id: `badge:${b.id}:${t}`, name, unlocked: b.tier >= t, req: `${TIERS[t - 1]} ${b.name} · ${n0(b.th[t - 1])} ${b.unit}` });
    });

    // This week, Monday → Sunday, for the dots on the player card
    const week = [];
    for (let i = 0; i < 7; i++) {
      const k = addDays(thisWeek, i);
      week.push({ key: k, lit: isLit(days.get(k)), frozen: daily.frozen.includes(k), future: k > today, today: k === today });
    }

    return {
      xp, ...lv, rank, ledger, daily, weekly, quests, badges, titles, week, today,
      flame: flameFor(daily.current), nextUp: nextUp(badges, daily),
      totals: values, todayDone: daily.todayDone, checkedInToday: !!days.get(today)?.checkin,
      hasActivity: litKeys.length > 0,
    };
  }

  // XP that one thing would earn, for the "how XP works" list.
  const RULES_TEXT = [
    ['receipt', 'Record an entry', `${XP.entry[0]} XP, up to ${XP.entry[1]} a day`],
    ['tag', 'Tag an entry as a need or a want', `${XP.sorted[0]} XP, up to ${XP.sorted[1]} a day`],
    ['calendar-check', 'Any bookkeeping that day', `${XP.logDay[0]} XP a day`],
    ['piggy-bank', 'Add money to a savings goal', `${XP.contribution[0]} XP, up to ${XP.contribution[1]} a day`],
    ['target', 'Create a savings goal', `${XP.goalMade[0]} XP`],
    ['wand-sparkles', 'Write an auto-categorize rule', `${XP.ruleMade[0]} XP`],
    ['wallet', 'Have a budget for the month', `${BUDGET_MONTH_XP} XP a month`],
    ['shield-check', 'Finish a tracked month under budget', `${UNDER_BUDGET_XP} XP, plus ${CATEGORY_KEPT_XP} per category kept`],
    ['badge-check', 'Fully fund a savings goal', `${GOAL_REACHED_XP} XP`],
    ['calendar-days', 'Meet your weekly check-in goal', `${WEEK_GOAL_XP} XP a week`],
    ['scroll-text', 'Weekly quests', `30–60 XP each, ${ALL_QUESTS_XP} more for all three`],
    ['flame', 'Streak milestones', '7, 14, 30, 60, 100, 180 and 365 days'],
  ];

  return {
    compute, levelFor, xpForLevel, rankFor, questsFor, titleFor, flameFor, isLit,
    RANKS, BADGES, TIERS, FLAMES, QUESTS, XP, RULES_TEXT, TITLE_ID_RE, MIN_TRACKED_DAYS,
    _util: { dayOf, addDays, weekOf, keyOf },
  };
})();

if (typeof module !== 'undefined') module.exports = Gamify;
