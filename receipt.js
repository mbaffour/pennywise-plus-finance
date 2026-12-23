'use strict';
// ═══════════════════════════════════════════════════════════════════
// receipt.js   |   Photo of a receipt → store, date, items, categories
// ═══════════════════════════════════════════════════════════════════
// The same file ships in PennyWise+ and PennyWise+ Finance: change both together.
//
// The photo is read on the device by Tesseract (vendor/ocr, about 7 MB, loaded
// the first time someone scans). Nothing is uploaded. Text recognition makes
// mistakes, so nothing is saved until the person has seen the result, and the
// receipt's own total always wins over the sum of the lines that were read.

const Receipt = (() => {
  // ── What kind of thing is it? ──────────────────────────────────
  // Each app maps these kinds to its own categories. Receipts abbreviate, so
  // short forms (CHKN, MLK) are listed beside the words. First match wins.
  const KINDS = [
    ['pets', 'dog|cat food|cat litter|kitty|pet|puppy|purina|friskies|pedigree|meow mix'],
    ['health', 'tylenol|advil|ibuprofen|acetaminophen|aspirin|vitamins?|multivit|allergy|zyrtec|claritin|cough|cold ?& ?flu|nyquil|dayquil|bandages?|band-?aids?|first aid|rx|prescription|copay|pharmacy|antacid|tums|melatonin|probiotic|thermometer|contact solution'],
    ['household', 'paper ?towels?|ppr ?twl|toilet ?paper|tp|bath ?tissue|tissues?|kleenex|bounty|charmin|detergent|det|tide|laundry|bleach|clorox|lysol|cleaner|sponges?|trash ?bags?|garbage|foil|plastic ?wrap|ziploc|napkins?|paper plates|(plastic|foam|paper) cups|batter(y|ies)|light ?bulbs?|candles?|dish ?(soap|liquid)|laundry soap|dawn|cascade|swiffer|febreze|towels?|pillow|sheets?|hanger|storage|tools?|screws?|paint|lumber|nails'],
    ['personal', 'shampoo|shmp|conditioner|cond|soap|body ?wash|deodorant|deod|toothpaste|tpaste|toothbrush|floss|mouthwash|razors?|shave|shaving|lotion|sunscreen|makeup|mascara|lipstick|cosmetics?|tampons?|pads|hair ?cut|hair|nail|cotton swabs?|q-?tips|colgate|crest|dove|haircut|manicure'],
    ['school', 'notebooks?|pens?|pencils?|binder|folder|crayons?|markers?|highlighters?|index cards|copy ?paper|printer|ink|textbook|calculator|backpack|stapler'],
    ['clothing', 'shirts?|t-?shirt|tee|jeans|pants|shorts|socks?|shoes?|sneakers?|dress|skirt|jacket|coat|hoodie|sweater|underwear|bra|boxers?|belt|hat|cap|gloves?|scarf|leggings?'],
    ['electronics', 'cable|charger|usb|hdmi|headphones?|earbuds?|adapter|phone case|sd card|keyboard|mouse|laptop|tablet|monitor|tv'],
    ['entertainment', 'movie|ticket|admission|game|toys?|lego|book|magazine|dvd|blu-?ray|puzzle|popcorn combo'],
    ['gifts', 'gift ?card|gift|greeting card|card|balloons?|wrapping|bouquet|flowers?|roses'],
    ['gas', 'unleaded|regular unl|diesel|fuel|premium unl|octane'],
    ['groceries', 'milk|mlk|eggs?|bread|brd|butter|btr|cheese|chs|chz|yogurt|ygrt|cream|crm|chicken|chkn|chk|beef|bf|pork|prk|turkey|trky|bacon|sausage|ham|fish|salmon|shrimp|tuna|rice|pasta|noodles?|spaghetti|flour|sugar|salt|pepper|spice|oil|vinegar|sauce|sce|ketchup|mustard|mayo|cereal|oats?|oatmeal|granola|bananas?|apples?|oranges?|grapes?|berr(y|ies)|strawberr(y|ies)|blueberr(y|ies)|lemons?|limes?|avocados?|mango(es)?|melon|pineapple|tomato(es)?|tom|potato(es)?|pot|onions?|garlic|carrots?|lettuce|spinach|broccoli|celery|cucumbers?|peppers?|corn|beans?|lentils?|peas|mushrooms?|cilantro|herbs?|salad|soup|broth|tortillas?|tort|chips|crackers?|cookies?|candy|chocolate|snacks?|nuts?|almonds?|peanuts?|pnut|pb|jelly|jam|honey|syrup|coffee|cof|tea|juice|jce|soda|coke|pepsi|sprite|water|wtr|gatorade|beer|wine|ice|frozen|frzn|pizza|waffles?|pancake|muffins?|bagels?|buns?|rolls?|cake|pie|yams?|plantains?|organic|org|produce|deli|bakery|meat|dairy|gv|great value|hcf|kroger'],
    ['eating', 'burger|fries|combo|meal|sandwich|wrap|taco|burrito|quesadilla|nuggets?|latte|cappuccino|espresso|frapp\\w*|mocha|americano|cold brew|entree|appetizer|dessert|milkshake|shake|smoothie|wings|ramen|sushi|fountain|small|medium|large|sm|med|lg'],
  ].map(([k, w]) => [k, new RegExp(`(^|[^a-z])(${w})(?![a-z])`, 'i')]);

  // Shops worth recognising by name. The kind is what an unknown line from there most likely is.
  const STORES = [
    ['H-?E-?B', 'H-E-B', 'groceries'], ['wal[\\s*-]?mart', 'Walmart', 'groceries'], ['kroger', 'Kroger', 'groceries'], ['aldi', 'ALDI', 'groceries'], ['lidl', 'Lidl', 'groceries'],
    ['trader joe.?s', "Trader Joe's", 'groceries'], ['whole foods', 'Whole Foods', 'groceries'], ['publix', 'Publix', 'groceries'], ['safeway', 'Safeway', 'groceries'], ['costco', 'Costco', 'groceries'], ["sam.?s club", "Sam's Club", 'groceries'],
    ['food lion', 'Food Lion', 'groceries'], ['wegmans', 'Wegmans', 'groceries'], ['albertsons', 'Albertsons', 'groceries'], ['randalls', 'Randalls', 'groceries'], ['fiesta mart', 'Fiesta Mart', 'groceries'], ['tesco', 'Tesco', 'groceries'],
    ['target', 'Target', 'shopping'], ['dollar general', 'Dollar General', 'shopping'], ['dollar tree', 'Dollar Tree', 'shopping'], ['family dollar', 'Family Dollar', 'shopping'], ['amazon', 'Amazon', 'shopping'], ['ross', 'Ross', 'clothing'], ['old navy', 'Old Navy', 'clothing'], ['tj ?maxx', 'TJ Maxx', 'clothing'], ['ikea', 'IKEA', 'household'],
    ['home depot', 'The Home Depot', 'household'], ["lowe.?s", "Lowe's", 'household'], ['best buy', 'Best Buy', 'electronics'],
    ['walgreens', 'Walgreens', 'health'], ['cvs', 'CVS', 'health'],
    ['chick-?fil-?a', 'Chick-fil-A', 'eating'], ["mcdonald.?s", "McDonald's", 'eating'], ['starbucks', 'Starbucks', 'eating'], ['chipotle', 'Chipotle', 'eating'], ['subway', 'Subway', 'eating'], ['taco bell', 'Taco Bell', 'eating'], ["wendy.?s", "Wendy's", 'eating'], ['burger king', 'Burger King', 'eating'], ['whataburger', 'Whataburger', 'eating'], ['panera', 'Panera Bread', 'eating'], ['dunkin', 'Dunkin', 'eating'], ['panda express', 'Panda Express', 'eating'], ["domino.?s", "Domino's", 'eating'], ['pizza hut', 'Pizza Hut', 'eating'],
    ['shell', 'Shell', 'gas'], ['chevron', 'Chevron', 'gas'], ['exxon', 'Exxon', 'gas'], ['valero', 'Valero', 'gas'], ["buc-?ee.?s", "Buc-ee's", 'gas'], ['7-?eleven', '7-Eleven', 'gas'],
    ['petsmart', 'PetSmart', 'pets'], ['petco', 'Petco', 'pets'], ['barnes ?& ?noble', 'Barnes & Noble', 'entertainment'], ['staples', 'Staples', 'school'], ['office depot', 'Office Depot', 'school'],
  ].map(([re, name, kind]) => [new RegExp(`(^|[^a-z])${re}(?![a-z])`, 'i'), name, kind]);
  const PLACE = [['eating', /restaurant|cafe|café|coffee|grill|kitchen|diner|pizz|taqueria|bakery|\bbar\b|bistro|server|table/i], ['groceries', /market|grocer|foods?\b|supermarket/i], ['health', /pharmacy|drug/i], ['gas', /gas station|fuel|petrol/i]];

  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const cents = (n) => Math.round(n * 100);
  const kindOfItem = (name) => KINDS.find(([, re]) => re.test(name))?.[0] || '';
  const store = (name) => STORES.find(([re]) => re.test(name));
  const kindOfStore = (name) => store(name)?.[2] || PLACE.find(([, re]) => re.test(name))?.[0] || '';
  const tidy = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (m, a, b) => a + b.toUpperCase()) : s);

  // ── Text → receipt ─────────────────────────────────────────────
  // A price ends the line, perhaps with a minus after it, a tax letter or two, and a
  // speck the reader took for a character.
  const PRICE = /(^|[\s$£€])([-−(]?\s?[$£€]?\s?\d{1,3}(?:,\d{3})+[.]\s?\d{2}|[-−(]?\s?[$£€]?\s?\d{1,5}\s?[.,]\s?\d{2})\)?\s?([-−]?)(?:\s*[A-Za-z*+]{1,3}\d?){0,2}(?:\s+[^\s.]{1,2})?\s*[.,:;|'"_~-]*\s*$/;
  const TOTAL = /\b(grand\s*)?t[o0]ta[l1i|](?![a-z])|\b(amount|balance)\s*(due|owed)\b/i;
  const NOT_TOTAL = /sub|sav|tax|items?\b|discount|points|number|\bqty/i;
  const TAX = /\b(sales\s*)?tax\d?\b|\b(vat|gst|hst|pst)\b/i;
  const TIP = /\b(tip|gratuity|service charge)\b/i;
  const OFF = /\b(coupon|discount|promo|savings?|saved|instant\s*sav\w*|member\s*sav\w*|loyalty|markdown|% off|\$ off)\b/i;
  const PAID = /\b(visa|master\s?card|amex|american express|discover|debit|credit|cash|tend(er(ed)?)?|card|payment|paid|ebt|snap|apple pay|google pay|check)\b/i;
  const NOISE = /\b(change|auth\w*|approv\w*|account|acct|ref(erence)?|trans\w*|terminal|aid|tvr|tsi|balance|rewards?|points|you saved|items sold|item count|# ?items|invoice|order\s*(no|#|num)|store\s*#|cashier|register|phone|tel|purchase|suggested|previous)\b/i;
  // "2 @ 1.50" or "1.25 lb at 0.58/lb": a count and a unit price, with no product in it
  const isQty = (l) => /\d/.test(l) && !/[a-z]{2,}/i.test(l.replace(/\b(x|at|for|ea|each|[lti]bs?|kg|oz|gal\w*|pcs?|qty|net|wt|[a-z])\b|\d+(k?[a-z])?\b/gi, ' '));
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

  function priceOf(line) {
    const m = line.match(PRICE);
    if (!m) return null;
    const raw = m[2].replace(/\s/g, ''), n = Number(raw.replace(/,(?=\d{3})/g, '').replace(',', '.').replace(/[^\d.]/g, ''));
    return Number.isFinite(n) ? { value: /^[-−(]/.test(raw) || m[3] ? -n : n, at: m.index + m[1].length } : null;
  }

  function findDate(lines, today) {
    const pad = (n) => String(n).padStart(2, '0');
    const ok = (y, m, d) => {
      y = Number(y); if (y < 100) y += 2000; m = Number(m); d = Number(d);
      const t = new Date(y, m - 1, d), key = `${y}-${pad(m)}-${pad(d)}`;
      // A receipt cannot be from the future. Far in the past is a misread digit.
      return t.getMonth() === m - 1 && t.getDate() === d && key <= today && y >= Number(today.slice(0, 4)) - 5 ? key : '';
    };
    for (const line of lines) {
      let m = line.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/), k = m && ok(m[1], m[2], m[3]);
      if (k) return k;
      m = line.match(/(?:^|[^\d])(\d{1,2})\s?[-/.]\s?(\d{1,2})\s?[-/.]\s?(20\d{2}|\d{2})(?!\d)/);
      k = m && (ok(m[3], m[1], m[2]) || ok(m[3], m[2], m[1]));      // month first, then day first
      if (k) return k;
      m = line.match(/([a-z]{3})[a-z]*\.?\s*(\d{1,2})(?:st|nd|rd|th)?,?\s*(20\d{2}|\d{2})\b/i);
      k = m && MONTHS.includes(m[1].toLowerCase()) && ok(m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, m[2]);
      if (k) return k;
      m = line.match(/\b(\d{1,2})[\s-]?([a-z]{3})[a-z]*\.?[\s,'-]*(20\d{2}|\d{2})\b/i);
      k = m && MONTHS.includes(m[2].toLowerCase()) && ok(m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, m[1]);
      if (k) return k;
    }
    return '';
  }

  function findMerchant(lines) {
    // A shop we know, in the heading only: "Shell" or "Target" further down may be a product.
    const head = lines.slice(0, 8);
    for (const line of head) { const s = store(line); if (s) return s[1]; }
    const letters = (l) => (l.match(/[a-z]/gi) || []).length;
    const name = head.find((l) => letters(l) >= 3 && letters(l) / l.replace(/\s/g, '').length > 0.65 && !priceOf(l)
      && !/welcome|receipt|thank|invoice|\b(st|street|ave|avenue|rd|road|blvd|hwy|suite|drive|dr)\b\.?|www\.|\.com|\b[A-Z]{2}\s+\d{5}|store\s*#?\d|tel|phone|manager|cashier/i.test(l));
    return name ? tidy(name.replace(/^[^a-z0-9]+|[^a-z0-9.!)']+$/gi, '').trim()) : '';
  }

  function cleanName(s) {
    return tidy(s.replace(/[|_~*=]+/g, ' ').replace(/\b\d{6,}\w*\b/g, ' ')                   // bar codes
      .replace(/^\W*\d{1,2}\s*[x@]{0,2}\s+(?=[a-z])/i, ' ').replace(/\s[-$£€.]+\s*$/, ' ').replace(/^[^a-z0-9]+/i, '')
      .replace(/\s+([FTNXOB]{1,2}|\d)\s*$/, '').replace(/[^a-z0-9%)'.]+$/i, '').replace(/\s+/g, ' ').trim());
  }

  function parse(text, today) {
    const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const out = { merchant: findMerchant(lines), date: findDate(lines, today), total: 0, tax: 0, tip: 0, off: 0, items: [] };
    const totals = [], paid = []; let subtotal = 0, pending = '', waiting = '', done = false;
    for (const line of lines) {
      const p = priceOf(line), label = p ? line.slice(0, p.at) : line, words = /[a-z]{2}/i.test(label);
      // "TOTAL" with its amount on the next line
      if (waiting && p && !words) { if (waiting === 'total') totals.push(p.value); else subtotal ||= p.value; waiting = ''; continue; }
      waiting = '';
      if (/sub\s*-?\s*t[o0]t/i.test(label)) { if (p) subtotal = p.value; else waiting = 'sub'; done = true; continue; }
      if (TOTAL.test(label) && !NOT_TOTAL.test(label)) { if (p) totals.push(p.value); else waiting = 'total'; done = true; continue; }
      if (!p) { pending = !done && words && !NOISE.test(line) && !/\d{3}[-.\s)]\s?\d{3,4}/.test(line) ? label : ''; continue; }
      if (TAX.test(label)) { out.tax += Math.abs(p.value); pending = ''; continue; }
      if (TIP.test(label) && !/suggest|%/i.test(label)) { out.tip = Math.abs(p.value); continue; }
      if (PAID.test(label) && (done || !kindOfItem(label))) { paid.push(p.value); done = true; continue; }
      if (NOISE.test(label) || NOT_TOTAL.test(label) && TOTAL.test(label)) continue;
      if (done) continue;                                                        // below the total is not shopping
      if (OFF.test(label) || p.value < 0) { out.off += Math.abs(p.value); pending = ''; continue; }
      if (isQty(label) || !words) {                                           // "2 @ 1.50   3.00" belongs to its neighbour
        const last = out.items[out.items.length - 1];
        if (pending && p.value > 0) out.items.push({ name: cleanName(pending), amount: p.value });
        else if (words && !last && cleanName(label)) out.items.push({ name: cleanName(label), amount: p.value });
        pending = ''; continue;
      }
      const name = cleanName(label);
      if (name.replace(/[^a-z]/gi, '').length >= 2 && p.value > 0) out.items.push({ name, amount: p.value });
      pending = '';
    }
    const sum = out.items.reduce((n, i) => n + i.amount, 0), worked = subtotal ? subtotal + out.tax + out.tip : 0;
    // Two readings that agree beat one large misread number.
    const agrees = [...totals].reverse().find((t) => [worked, sum + out.tax + out.tip, sum + out.tax + out.tip - out.off, ...paid].some((v) => v && Math.abs(cents(t) - cents(v)) <= 1));
    out.total = Math.round(100 * (agrees || Math.max(0, ...totals) || worked || paid[0] || (sum + out.tax + out.tip - out.off))) / 100;
    if (out.total < 0) out.total = 0;
    // Shops often print the savings but list prices already reduced.
    if (out.off && Math.abs(cents(sum + out.tax + out.tip) - cents(out.total)) <= 1) out.off = 0;
    return out;
  }

  // ── Items → entries, one per category ──────────────────────────
  // Tax, tip and money off are shared out in proportion. Anything the lines do not
  // explain goes to `rest`, so the entries always add up to the total exactly.
  function split({ total, tax = 0, tip = 0, off = 0, items }, rest) {
    const whole = cents(total), by = new Map();
    for (const i of items) { const g = by.get(i.category) || { category: i.category, sum: 0, items: [] }; g.sum += cents(i.amount); g.items.push({ name: i.name, amount: i.amount }); by.set(i.category, g); }
    const sum = [...by.values()].reduce((n, g) => n + g.sum, 0), extra = cents(tax) + cents(tip) - cents(off);
    let gap = whole - sum - extra;
    const share = gap < 0 ? whole - sum : extra;
    if (gap > 1 || !sum) { const g = by.get(rest) || { category: rest, sum: 0, items: [] }; g.gap = Math.max(0, sum ? gap : whole); by.set(rest, g); }
    const list = [...by.values()].map((g) => ({ category: g.category, items: g.items, c: g.sum + (sum ? Math.round(share * g.sum / sum) : 0) + (g.gap || 0) }));
    const big = list.reduce((a, b) => (b.c > a.c ? b : a), list[0]);
    if (big) big.c += whole - list.reduce((n, g) => n + g.c, 0);
    return list.filter((g) => g.c > 0).sort((a, b) => b.c - a.c).map((g) => ({ category: g.category, amount: g.c / 100, items: g.items }));
  }
  const gapOf = (r) => (cents(r.total) - cents(r.tax || 0) - cents(r.tip || 0) + cents(r.off || 0) - r.items.reduce((n, i) => n + cents(i.amount), 0)) / 100;

  // ── History: what was bought before ────────────────────────────
  // `past` is every entry as { merchant, date, amount, category, receiptId, items }.
  function lastCategory(past, name) {
    const n = norm(name); let best = null;
    for (const t of past) if (t.items && (!best || t.date >= best.date) && t.items.some((i) => norm(i.name) === n)) best = t;
    return best?.category;
  }
  // Entries typed by hand only: a split receipt says nothing about the shop as a whole.
  function lastAt(past, merchant) {
    const n = norm(merchant);
    return n ? past.reduce((best, t) => (!t.receiptId && norm(t.merchant) === n && (!best || t.date >= best.date) ? t : best), null)?.category : undefined;
  }
  function alreadyHave(past, r) {
    const sums = new Map();
    for (const t of past) if (t.date === r.date && norm(t.merchant) === norm(r.merchant)) { const k = t.receiptId || Symbol('one'); sums.set(k, (sums.get(k) || 0) + cents(t.amount)); }
    return [...sums.values()].includes(cents(r.total));
  }
  // [{ name, times, total, last, lastDate }], most often bought first
  function purchases(list) {
    const by = new Map();
    for (const t of [...list].sort((a, b) => a.date.localeCompare(b.date))) for (const i of t.items || []) {
      const p = by.get(norm(i.name)) || { times: 0, total: 0 };
      by.set(norm(i.name), { ...p, name: i.name, times: p.times + 1, total: p.total + i.amount, last: i.amount, lastDate: t.date, category: t.category });
    }
    return [...by.values()].sort((a, b) => b.times - a.times || b.total - a.total);
  }
  const cleanItems = (list) => (Array.isArray(list) ? list : []).map((i) => ({ name: String(i?.name || '').trim().slice(0, 80), amount: Math.abs(Number(i?.amount)) || 0 })).filter((i) => i.name).slice(0, 200);

  // ── Photo → text ───────────────────────────────────────────────
  const base = typeof document !== 'undefined' && document.currentScript ? new URL('vendor/ocr/', document.currentScript.src).href : '';
  let engine = null;
  const loadEngine = () => (engine ||= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = `${base}tesseract.min.js`; s.onload = ok; s.onerror = () => { engine = null; s.remove(); no(new Error('engine')); };
    document.head.append(s);
  }));

  async function picture(file) {
    let img;
    try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error('photo'); }
    const draw = (limit, turn = 0) => {
      const k = Math.min(limit / Math.max(img.width, img.height), Math.max(1, Math.min(2, 1000 / Math.min(img.width, img.height))));
      const w = Math.round(img.width * k), h = Math.round(img.height * k), c = document.createElement('canvas');
      [c.width, c.height] = turn % 2 ? [h, w] : [w, h];
      const g = c.getContext('2d', { willReadFrequently: true });
      g.translate(c.width / 2, c.height / 2); g.rotate(turn * Math.PI / 2); g.drawImage(img, -w / 2, -h / 2, w, h);
      return c;
    };
    return { draw, close: () => img.close?.() };
  }

  // Black on white against the brightness nearby, so a shadow across the paper does not swallow the text.
  function sharpen(c) {
    const g = c.getContext('2d', { willReadFrequently: true }), { width: w, height: h } = c, im = g.getImageData(0, 0, w, h), d = im.data;
    const sum = new Float64Array((w + 1) * (h + 1)), grey = new Uint8ClampedArray(w * h);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++, i++) {
      row += grey[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row;
    }
    const r = Math.max(12, Math.round(Math.min(w, h) / 40));
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      const mean = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      // Keep soft edges: the reader does better with them than with hard pixels.
      const v = Math.max(0, Math.min(255, (grey[i] / (mean || 1) - 0.62) * 255 / 0.28));
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return c;
  }

  const score = (r) => r.items.length * 2 + (r.total ? 3 : 0) + (r.date ? 2 : 0) + (r.items.length && Math.abs(gapOf(r)) < 0.02 ? 6 : 0);

  async function read(file, { today, progress = () => {}, signal = {} } = {}) {
    const pic = await picture(file);
    await loadEngine();
    let turn = 0, recheck = false;
    const worker = await Tesseract.createWorker('eng', 1, {
      workerPath: `${base}worker.min.js`, corePath: `${base}tesseract-core-simd-lstm.wasm.js`, langPath: base.replace(/\/$/, ''), cacheMethod: 'none', workerBlobURL: false,
      logger: (m) => progress(m.status === 'recognizing text' ? 0.25 + 0.75 * m.progress : 0.1, m.status === 'recognizing text' ? (recheck ? 'Checking the prices again' : turn ? 'Trying it the other way up' : 'Reading the receipt') : 'Getting the reader ready'),
      errorHandler: () => {},
    });
    try {
      await worker.setParameters({ tessedit_pageseg_mode: '6', user_defined_dpi: '200' });
      let best = null;
      const attempt = async (canvas) => {
        const { data } = await worker.recognize(canvas), r = { ...parse(data.text, today), text: data.text, turn };
        if (!best || score(r) > score(best)) best = { ...r, date: r.date || best?.date || '', merchant: r.merchant || best?.merchant || '' };
      };
      // A phone may save the photo sideways: turn it only when nothing useful was read.
      for (turn of [0, 1, 3, 2]) {
        if (signal.stopped) return null;
        await attempt(sharpen(pic.draw(2400, turn)));
        if (score(best) >= 4) break;
      }
      // The lines do not add up, so a digit was misread: read the photo untouched, and at another size.
      for (const again of [() => pic.draw(2400, best.turn), () => sharpen(pic.draw(1700, best.turn))]) {
        if (signal.stopped) return null;
        if (score(best) >= 4 && Math.abs(gapOf(best)) >= 0.02) { recheck = true; turn = best.turn; await attempt(again()); }
      }
      best.photo = pic.draw(1100, best.turn).toDataURL('image/jpeg', 0.7);
      return best;
    } finally { worker.terminate(); pic.close(); }
  }

  // ── The sheet: pick a photo, watch it being read, check, save ──
  // host = { categories: [[id, name]], fallback: id, kinds: {kind: id}, past(), rule(text, isItem) → id, today(), money(n), icon(name), keepsPhoto, save({...}) }
  const esc = (v) => String(v ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));

  // Left to itself, `accept="image/*"` shows only the gallery on newer Android phones and a file
  // window on computers, so the camera is a button of its own.
  const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

  function pick(host, camera) {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.id = 'receipt-file'; input.hidden = true;
    if (camera) input.setAttribute('capture', 'environment');      // straight to the phone's own camera, at full quality
    input.onchange = () => { const f = input.files[0]; input.remove(); if (f) { document.querySelector('dialog.rcpt')?.close(); sheet(host, f); } };
    document.getElementById('receipt-file')?.remove();
    document.body.append(input); input.click();
  }

  function open(host) {
    const d = document.createElement('dialog');
    let stream = null;
    const stop = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; };
    d.className = 'rcpt'; d.setAttribute('aria-labelledby', 'rcpt-title');
    d.onclose = () => { stop(); d.remove(); };
    const frame = (title, body, foot = '') => { d.innerHTML = `<form method="dialog" novalidate><header><h2 id="rcpt-title">${title}</h2><button type="button" class="rcpt-x" data-r="close" aria-label="Close">${host.icon('x')}</button></header><div class="rcpt-body">${body}</div>${foot && `<footer>${foot}</footer>`}</form>`; };
    const start = (note = '') => frame('Scan a receipt', `${note && `<p class="rcpt-note" role="alert">${note}</p>`}
      <div class="rcpt-pick"><button type="button" data-r="camera">${host.icon('camera')}<b>Take a photo</b></button><button type="button" data-r="choose">${host.icon('folder-open')}<b>Choose a photo</b></button></div>
      <small class="rcpt-hint">Lay the receipt flat, in good light, and fill the picture with it. It is read on this device and never uploaded.</small>`);

    async function live() {
      const problem = { NotAllowedError: 'The camera is blocked for this site. Allow it in your browser\'s site settings and try again, or choose a photo.', NotFoundError: 'No camera was found on this device. Choose a photo instead.', NotReadableError: 'Another app is using the camera. Close it and try again, or choose a photo.' };
      frame('Take a photo', '<div class="rcpt-live"><video playsinline muted autoplay></video><p role="status">Starting the camera. Your browser may ask you to allow it.</p></div>', '<button type="button" class="btn btn-secondary" data-r="back">Back</button><button type="button" class="btn primary btn-primary" data-r="snap" disabled>Take photo</button>');
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotFoundError');
        const got = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
        const video = d.querySelector('video');
        if (!d.open || !video) { got.getTracks().forEach((t) => t.stop()); return; }     // closed while the browser was asking
        stream = got; video.srcObject = got; await video.play();
        d.querySelector('.rcpt-live p').hidden = true; const b = d.querySelector('[data-r=snap]'); b.disabled = false; b.focus();
      } catch (err) { stop(); if (d.open) start(problem[err.name] || 'The camera could not be started. Choose a photo instead.'); }
    }
    function snap() {
      const v = d.querySelector('video'), c = document.createElement('canvas');
      c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
      c.toBlob((blob) => { d.close(); if (blob) sheet(host, blob); }, 'image/jpeg', 0.95);
    }
    d.addEventListener('click', (e) => {
      const what = e.target.closest('[data-r]')?.dataset.r;
      if (what === 'close') d.close();
      else if (what === 'choose') pick(host, false);
      else if (what === 'camera') { if (isPhone()) pick(host, true); else live(); }
      else if (what === 'back') { stop(); start(); }
      else if (what === 'snap') snap();
    });
    start(); document.body.append(d); d.showModal();
  }

  function sheet(host, file) {
    const d = document.createElement('dialog'), signal = {}, past = host.past();
    d.className = 'rcpt'; d.setAttribute('aria-labelledby', 'rcpt-title');
    d.onclose = () => { signal.stopped = true; d.remove(); };
    const frame = (title, body, foot = '') => { d.innerHTML = `<form method="dialog" novalidate><header><h2 id="rcpt-title">${title}</h2><button type="button" class="rcpt-x" data-r="close" aria-label="Close">${host.icon('x')}</button></header><div class="rcpt-body">${body}</div>${foot ? `<footer>${foot}</footer>` : ''}</form>`; };
    d.addEventListener('click', (e) => { if (e.target.closest('[data-r=close]')) d.close(); if (e.target.closest('[data-r=again]')) { d.close(); open(host); } });
    document.body.append(d);

    const url = URL.createObjectURL(file);
    frame('Reading your receipt', `<div class="rcpt-wait"><img src="${url}" alt="Your photo"><p id="rcpt-step" role="status">Getting the reader ready</p><span class="rcpt-bar"><i></i></span><small>It is read on this device and never uploaded.</small></div>`);
    d.showModal();
    const step = (n, words) => { const b = d.querySelector('.rcpt-bar i'); if (b) { b.style.width = `${Math.round(n * 100)}%`; const s = d.querySelector('#rcpt-step'); if (s.textContent !== words) s.textContent = words; } };
    read(file, { today: host.today(), progress: step, signal }).then((r) => { if (r && !signal.stopped) review(r); }).catch((err) => {
      if (signal.stopped) return;
      const why = { photo: 'This browser cannot open that picture. Try a JPEG or PNG, or a screenshot of it.', engine: 'The reader could not be loaded. It needs a connection the first time.' }[err.message] || 'The receipt could not be read on this device.';
      frame('That did not work', `<p>${why}</p>`, '<button type="button" class="btn btn-secondary" data-r="close">Close</button><button type="button" class="btn primary btn-primary" data-r="again">Try another photo</button>');
    }).finally(() => URL.revokeObjectURL(url));

    function review(r) {
      const storeCat = () => host.rule(r.merchant) ?? lastAt(past, r.merchant) ?? host.kinds[kindOfStore(r.merchant)] ?? host.kinds[kindOfStore(r.text)] ?? host.fallback;
      const guess = (name) => {
        // What the person chose last time, their own rules, then the word lists, then the shop.
        const said = lastCategory(past, name) ?? host.rule(name, true); if (said != null) return said;
        const at = kindOfStore(r.merchant), kind = kindOfItem(name);
        // Coffee at a café is eating out, not groceries.
        return host.kinds[at === 'eating' && ['groceries', ''].includes(kind) ? 'eating' : kind] ?? storeCat();
      };
      const known = new Set(host.categories.map(([id]) => id)), safe = (id) => (known.has(id) ? id : host.fallback);
      const noDate = !r.date; r.date ||= host.today();
      r.items.forEach((i) => { i.category = safe(guess(i.name)); });
      let mode = 'split', showPhoto = false;
      const select = (value, n) => `<select data-k="category" data-i="${n}" aria-label="Category">${host.categories.map(([id, t]) => `<option value="${esc(id)}"${id === value ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
      const row = (i, n) => `<li><input data-k="name" data-i="${n}" value="${esc(i.name)}" aria-label="Item" placeholder="Item"><input data-k="amount" data-i="${n}" type="number" inputmode="decimal" step="0.01" min="0" value="${i.amount ? i.amount.toFixed(2) : ''}" aria-label="Price" placeholder="0.00">${select(i.category, n)}<button type="button" class="rcpt-x" data-r="drop" data-i="${n}" aria-label="Remove ${esc(i.name || 'item')}">${host.icon('x')}</button></li>`;
      const entries = () => { const all = split(r, safe(storeCat())); if (mode === 'split' || all.length < 2) return all; return [{ category: all[0].category, amount: r.total, items: all.flatMap((e) => e.items) }]; };
      const nameOf = (id) => host.categories.find((c) => c[0] === id)?.[1] || '';

      const draw = () => {
        frame('Check the receipt', `${r.total ? '' : '<p class="rcpt-note">Not much could be read. Fill in what is missing, or try again with the receipt flat, in good light and filling the picture.</p>'}
          <div class="rcpt-top"><label class="wide">Store<input data-k="merchant" value="${esc(r.merchant)}" maxlength="120"></label><label>Date<input data-k="date" type="date" value="${r.date}" max="${host.today()}"></label><label>Total<input data-k="total" type="number" inputmode="decimal" step="0.01" min="0" value="${r.total ? r.total.toFixed(2) : ''}" placeholder="0.00"></label></div>
          <p class="rcpt-note" data-note="date"${noDate ? '' : ' hidden'}>No date was found, so this is set to today.</p><p class="rcpt-note" data-note="twice" hidden>You already have an entry like this one.</p>
          <div class="rcpt-head"><h3>${r.items.length === 1 ? '1 item' : `${r.items.length} items`}</h3><button type="button" class="rcpt-link" data-r="photo">${showPhoto ? 'Hide photo' : 'Show photo'}</button></div>
          ${showPhoto ? `<img class="rcpt-photo" src="${r.photo}" alt="The receipt">` : ''}
          <ul class="rcpt-items">${r.items.map(row).join('')}</ul><button type="button" class="btn btn-secondary" data-r="add">${host.icon('plus')} Add an item</button>
          <div class="rcpt-sum" data-sum></div>`,
        '<button type="button" class="btn btn-secondary" data-r="again">Retake</button><button class="btn primary btn-primary" data-save>Save</button>');
        sums();
      };
      const sums = () => {
        const list = entries(), gap = gapOf(r), many = split(r, safe(storeCat())).length > 1, line = (a, b, c = '') => `<div class="${c}"><span>${a}</span><b>${b}</b></div>`;
        d.querySelector('[data-sum]').innerHTML = `${r.tax ? line('Tax', host.money(r.tax)) : ''}${r.tip ? line('Tip', host.money(r.tip)) : ''}${r.off ? line('Money off', `-${host.money(r.off)}`) : ''}
          ${!r.items.length || Math.abs(gap) < 0.02 ? '' : gap > 0 ? line(`Not listed above, goes to ${esc(nameOf(safe(storeCat())))}`, host.money(gap), 'warn') : line('Items come to more than the total. Check the prices', host.money(-gap), 'warn')}
          ${many ? `<div class="rcpt-mode" role="radiogroup" aria-label="Save as">${[['split', 'One entry per category'], ['one', 'One entry']].map(([v, t]) => `<label><input type="radio" name="rcpt-mode" value="${v}"${mode === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>` : ''}
          ${list.map((e) => line(esc(nameOf(e.category)), host.money(e.amount))).join('')}`;
        d.querySelector('[data-note=twice]').hidden = !(r.total && alreadyHave(past, r));
        const b = d.querySelector('[data-save]'); b.disabled = !(r.total > 0 && r.date); b.textContent = r.total ? `Save ${host.money(r.total)}` : 'Save';
      };
      const edit = (e) => {
        const { k, i } = e.target.dataset;
        if (e.target.name === 'rcpt-mode') { mode = e.target.value; sums(); return; }
        if (!k) return;
        const v = ['amount', 'total'].includes(k) ? Math.max(0, Number(e.target.value) || 0) : e.target.value;
        if (i === undefined) {
          r[k] = v;
          if (k === 'date') d.querySelector('[data-note=date]').hidden = true;
          // A corrected shop name can change what its unknown items are.
          if (k === 'merchant' && e.type === 'change') { r.items.forEach((x) => { if (!x.chosen) x.category = safe(guess(x.name)); }); draw(); return; }
        } else {
          const x = r.items[i];
          if (k === 'category') { x.category = host.categories[e.target.selectedIndex][0]; x.chosen = true; } else x[k] = v;
          if (k === 'name' && e.type === 'change' && !x.chosen) { x.category = safe(guess(x.name)); const s = d.querySelector(`select[data-i="${i}"]`); s.selectedIndex = host.categories.findIndex(([id]) => id === x.category); }
        }
        sums();
      };
      d.addEventListener('input', edit); d.addEventListener('change', edit);
      d.addEventListener('click', (e) => {
        const b = e.target.closest('[data-r]'), what = b?.dataset.r;
        if (what === 'drop') { r.items.splice(Number(b.dataset.i), 1); draw(); }
        if (what === 'add') { r.items.push({ name: '', amount: 0, category: safe(storeCat()) }); draw(); [...d.querySelectorAll('[data-k=name]')].at(-1).focus(); }
        if (what === 'photo') { showPhoto = !showPhoto; draw(); }
      });
      d.addEventListener('submit', (e) => {
        e.preventDefault(); if (!(r.total > 0 && r.date)) return;
        r.items = r.items.filter((i) => i.name.trim() && i.amount > 0);
        const list = entries();
        d.close();
        host.save({ merchant: r.merchant.trim(), date: r.date, total: r.total, entries: list, receiptId: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, photo: r.photo });
      });
      draw();
    }
  }

  return { parse, split, gapOf, kindOfItem, kindOfStore, lastCategory, lastAt, alreadyHave, purchases, cleanItems, read, open, sheet };
})();
if (typeof module !== 'undefined') module.exports = Receipt;
