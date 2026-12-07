// Pure points-estimation + statement helpers. No network, no AI — easy to test.
import { getProduct } from "./benefits";
/** Manual balances include pending points, so uploads must not add them again. */
export function startingPointsBalance(available: string, pending: string): number {
  const parse = (value: string) => {
    const normalized = value.trim().replace(/,/g, "");
    if (!/^\d+$/.test(normalized)) throw new Error("Please enter available and pending points as whole numbers (use 0 if none).");
    const n = Number(normalized);
    if (!Number.isSafeInteger(n)) throw new Error("That points balance is too large.");
    return n;
  };
  const total = parse(available) + parse(pending);
  if (!Number.isSafeInteger(total)) throw new Error("That points balance is too large.");
  return total;
}

/** ISO calendar date in the caller's local time zone, never UTC or a fixed zone. */
export function localDate(value: Date | string = new Date()): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Shared by setup and balance updates; call only from a browser save handler. */
export function manualPointsSnapshot(cardId: string, available: string, pending: string) {
  const a = startingPointsBalance(available, "0"), p = startingPointsBalance("0", pending);
  return { card_id: cardId, balance: a + p, available: a, pending: p, is_estimate: false, source: "manual", as_of_date: localDate() };
}

/** Earlier of local January 1 and the most recent renewal on or before today. */
export function firstUploadStartDate(cardOpenDate: string, today = new Date()): string {
  const year = today.getFullYear();
  const month = Number(cardOpenDate.slice(5, 7)) - 1;
  const day = Number(cardOpenDate.slice(8, 10));
  const renewalIn = (y: number) => new Date(y, month, Math.min(day, new Date(y, month + 1, 0).getDate()));
  let renewal = renewalIn(year);
  if (localDate(renewal) > localDate(today)) renewal = renewalIn(year - 1);
  return localDate(renewal) < `${year}-01-01` ? localDate(renewal) : `${year}-01-01`;
}

export type Bucket =
  | "chase_travel" | "hotels" | "flights" | "dining" | "lyft" | "other" | "zero"
  | "streaming" | "gas_ev" | "online_groceries" | "vacation_rentals" | "other_travel";
export const BUCKETS: Bucket[] = [
  "chase_travel", "hotels", "flights", "dining", "lyft", "other", "zero",
  "streaming", "gas_ev", "online_groceries", "vacation_rentals", "other_travel",
];
/** Buckets that earn differently on Reserve; the rest all fold into 1x "other" there. */
export const RESERVE_BUCKETS: Bucket[] = ["chase_travel", "hotels", "flights", "dining", "lyft", "other", "zero"];

const BUCKET_NAME: Record<Bucket, string> = {
  chase_travel: "Chase Travel", hotels: "Hotels booked direct", flights: "Flights booked direct", dining: "Dining", lyft: "Lyft",
  other: "Everything else", zero: "No points", streaming: "Streaming", gas_ev: "Gas & EV charging", online_groceries: "Online groceries",
  vacation_rentals: "Vacation rentals", other_travel: "Other travel",
};

/** Points per dollar for every bucket, per card product. */
export type RateTable = Record<Bucket, number>;
export const RESERVE_RATES: RateTable = {
  chase_travel: 8, hotels: 4, flights: 4, dining: 3, lyft: 5, other: 1, zero: 0,
  streaming: 1, gas_ev: 1, online_groceries: 1, vacation_rentals: 1, other_travel: 1,
};
export const PREFERRED_RATES: RateTable = {
  chase_travel: 5, dining: 3, streaming: 3, online_groceries: 3, gas_ev: 3, vacation_rentals: 3,
  hotels: 2, flights: 2, lyft: 2, other_travel: 2, other: 1, zero: 0,
};
export type RateProduct = "sapphire_preferred" | "sapphire_reserve";
/** Same fallback as getProduct(): unknown or missing products behave like Reserve. */
export const rateProduct = (product?: string): RateProduct => (getProduct(product ?? "sapphire_reserve").id === "sapphire_preferred" ? "sapphire_preferred" : "sapphire_reserve");
export const RATE_TABLES: Record<RateProduct, RateTable> = { sapphire_reserve: RESERVE_RATES, sapphire_preferred: PREFERRED_RATES };
export const ratesFor = (product?: string): RateTable => RATE_TABLES[rateProduct(product)];
export const bucketRate = (bucket: Bucket, product?: string): number => ratesFor(product)[bucket] ?? 1;
export const bucketLabel = (bucket: Bucket, product?: string): string => `${BUCKET_NAME[bucket]} (${bucketRate(bucket, product)}x)`;
/** Reserve has no separate earn rate for the newer buckets, so they count as 1x "other". */
const foldForReserve = (b: Bucket): Bucket => (RESERVE_BUCKETS.includes(b) ? b : "other");

/** The six lines Chase prints in the rewards summary. */
export type LineKey = "chase8" | "hotels4" | "flights4" | "dining3" | "all1" | "lyftBonus4";
export const LINES: LineKey[] = ["chase8", "hotels4", "flights4", "dining3", "all1", "lyftBonus4"];
export const LINE_LABEL: Record<LineKey, string> = {
  chase8: "8x on Chase Travel",
  hotels4: "4x on hotels",
  flights4: "4x on flights",
  dining3: "3x on dining",
  all1: "1x on all purchases",
  lyftBonus4: "4x bonus on Lyft",
};
export type Lines = Record<LineKey, number>;

export interface CsvRow { transactionDate: string; postDate: string; description: string; category: string; type: string; amount: number; memo: string }

/** Minimal CSV parser that handles quoted fields. */
export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); cur = "";
      if (row.some((c) => c.trim() !== "")) out.push(row);
      row = [];
    } else cur += ch;
  }
  row.push(cur);
  if (row.some((c) => c.trim() !== "")) out.push(row);
  return out;
}

/** MM/DD/YYYY or MM/DD/YY -> YYYY-MM-DD */
export function usDateToISO(s: string): string {
  const m = s.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return s.trim();
  const y = m[3]!.length === 2 ? `20${m[3]}` : m[3]!;
  return `${y}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}`;
}

/** Parse a Chase "Download account activity" CSV. Throws a plain-English error if the columns don't match. */
export function parseChaseCsv(text: string): CsvRow[] {
  const rows = parseCsv(text.replace(/^﻿/, ""));
  if (rows.length === 0) throw new Error("That file looks empty.");
  const head = rows[0]!.map((h) => h.trim().toLowerCase());
  const col = (name: string) => head.indexOf(name);
  const idx = { td: col("transaction date"), pd: col("post date"), desc: col("description"), cat: col("category"), type: col("type"), amt: col("amount"), memo: col("memo") };
  if (idx.td < 0 || idx.pd < 0 || idx.desc < 0 || idx.amt < 0 || idx.type < 0)
    throw new Error("This doesn't look like a Chase activity file. It needs Transaction Date, Post Date, Description, Type and Amount columns.");
  return rows.slice(1).filter((r) => r[idx.desc]).map((r) => ({
    transactionDate: usDateToISO(r[idx.td] ?? ""),
    postDate: usDateToISO(r[idx.pd] ?? ""),
    description: (r[idx.desc] ?? "").trim(),
    category: idx.cat >= 0 ? (r[idx.cat] ?? "").trim() : "",
    type: (r[idx.type] ?? "").trim(),
    amount: parseFloat((r[idx.amt] ?? "0").replace(/[$,]/g, "")) || 0,
    memo: idx.memo >= 0 ? (r[idx.memo] ?? "").trim() : "",
  }));
}

export const dedupeKey = (r: Pick<CsvRow, "transactionDate" | "postDate" | "description" | "amount">) =>
  `${r.transactionDate}|${r.postDate}|${r.description}|${r.amount.toFixed(2)}`;

/** Normalised merchant name used as the merchant-memory key. */
export function merchantKey(desc: string): string {
  return desc.toUpperCase().replace(/#?\d[\d\-.]*/g, " ").replace(/[^A-Z*& ]/g, " ").replace(/\s+/g, " ").trim().slice(0, 32);
}

export type TxKind = "sale" | "return" | "ignore" | "credit";
export function txKind(type: string): TxKind {
  const t = type.toLowerCase();
  if (t === "sale") return "sale";
  if (t === "return") return "return";
  if (t === "adjustment") return "credit";
  return "ignore"; // Payment, Fee, etc.
}

export interface RuleResult { bucket: Bucket; confidence: "High" | "Low"; reason: string }

/** Clear-cut rules from the Points Estimator v2. Returns null when an AI call is needed. */
export function ruleBucket(desc: string): RuleResult | null {
  const d = desc.toUpperCase();
  const hit = (bucket: Bucket, reason: string, confidence: "High" | "Low" = "High"): RuleResult => ({ bucket, confidence, reason });
  if (/AUTOMATIC PAYMENT|PAYMENT THANK|MEMBERSHIP FEE|INTEREST CHARGE|LATE FEE|CASH ADVANCE|BALANCE TRANSFER/.test(d)) return hit("zero", "Payment or fee");
  if (/CHASE TRAVEL|TRIPCHRG/.test(d)) return hit("chase_travel", "Booked through Chase Travel");
  if (/LYFT/.test(d)) return /CANCEL/.test(d) ? hit("other", "Lyft cancel fee isn't a ride") : hit("lyft", "Lyft ride, bike or Pink");
  if (/DIVVY/.test(d)) return hit("lyft", "Divvy bikes are Lyft");
  if (/NETFLIX|SPOTIFY|HULU|DISNEY ?PLUS|HBO ?MAX|PEACOCK|PARAMOUNT\+?|YOUTUBE ?(TV|PREMIUM)|SIRIUSXM|PANDORA/.test(d)) return hit("streaming", "Streaming service");
  if (/INSTACART|FRESHDIRECT|THRIVE MARKET|PEAPOD/.test(d)) return hit("online_groceries", "Online grocery service");
  if (/CHARGEPOINT|EVGO|TESLA SUPERCHARGER|ELECTRIFY AMERICA/.test(d)) return hit("gas_ev", "EV charging");
  if (/DOORDASH|\bDD \*/.test(d)) return hit("dining", "Food delivery counts as dining");
  if (/AIRBNB|VRBO/.test(d)) return hit("vacation_rentals", "Airbnb/VRBO are vacation rentals, not hotels");
  if (/ALASKA AIR|UNITED|AVELO|DELTA|AMERICAN AIR|AA\.COM|SOUTHWEST|JETBLUE|SPIRIT AIR|FRONTIER|AIR CANADA|BRITISH AIRWAYS|LUFTHANSA|AIR FRANCE|KLM|HAWAIIAN AIR/.test(d)) return hit("flights", "Airline booked direct");
  if (/\bHTL\b|HOTEL|RESORT|MARRIOTT|HILTON|HYATT|\bIHG\b|WESTIN|SHERATON|FOUR SEASONS/.test(d)) return hit("hotels", "Hotel booked direct");
  if (/LEVY|COMPASS/.test(d)) return hit("dining", "Venue food service counts as dining", "Low");
  if (/^TST\*/.test(d)) return /MARKET/.test(d) ? hit("other", "Toast merchant named as a market", "Low") : hit("dining", "Toast (TST*) merchants are usually dining", "Low");
  if (/BAKERY|PASTRY/.test(d)) return hit("other", "Bakeries usually earn 1x", "Low");
  if (/CIBO EXPRESS|\bAREAS\b|HUDSON/.test(d)) return hit("other", "Airport grab-and-go earns 1x", "Low");
  if (/STARBUCKS|DUNKIN|COFFEE|CAFE|MCDONALD|CHIPOTLE|RESTAURANT|PIZZA|GRILL|BURGER|SUSHI|TACO/.test(d)) return hit("dining", "Restaurant or café");
  if (/UBER ?EATS/.test(d)) return hit("other", "Everyday purchase");
  if (/UBER|VENTRA|\bMTA\b|PARKING/.test(d)) return hit("other_travel", "Rideshare, transit or parking");
  if (/AMAZON|TARGET|WHOLE FOODS|MARIANO|JEWEL|WALGREENS|CVS|COSTCO/.test(d)) return hit("other", "Everyday purchase");
  if (/SHELL|\bBP\b|EXXON|CHEVRON|MOBIL\b/.test(d)) return hit("gas_ev", "Gas station");
  return null;
}

/** "Offer:" rows are Chase Offers cash back: no points effect and never a card credit. */
export const isChaseOffer = (desc: string) => /^\s*offer:/i.test(desc);

/** Family memory key for a credit label: uppercased, no dollar amounts, digits or extra spaces. */
export function labelKey(desc: string): string {
  return desc.toUpperCase().replace(/\$[\d,]*(\.\d+)?/g, " ").replace(/\d/g, " ").replace(/\s+/g, " ").trim();
}

/** Remembered answers: label_key -> credit key or "not_perk". */
export type LabelMemory = ReadonlyMap<string, string>;
export const NOT_PERK = "not_perk";

/** Which statement credit an Adjustment row is for: known labels, then family memory ("not_perk" possible). */
export function creditKeyFor(desc: string, memory?: LabelMemory): string | null {
  if (isChaseOffer(desc)) return null;
  return knownCreditKey(desc) ?? memory?.get(labelKey(desc)) ?? null;
}

function knownCreditKey(desc: string): string | null {
  const d = desc.toUpperCase();
  if (/TRAVEL CREDIT/.test(d)) return "travel";
  if (/\bSWA\b|SOUTHWEST/.test(d)) return "southwest";
  if (/HOTEL CREDIT/.test(d)) return "chase_hotels";
  if (/DINING CREDIT|EXCLUSIVE TABLES|OPENTABLE/.test(d)) return "dining";
  if (/STUBHUB|VIAGOGO/.test(d)) return "stubhub";
  return null; // Other labels go through a future "confirm once" flow.
}

/** Looks like a card perk credit (word CREDIT or "$300/YEAR"-style cadence), never a Chase Offer. */
export function isPerkCredit(desc: string): boolean {
  if (isChaseOffer(desc)) return false;
  return /\bCREDIT\b/i.test(desc) || /\$\d[\d,]*\s*\/\s*(YR|YEAR|MO|MONTH)\b/i.test(desc);
}

/** Generic transaction shape so a bank feed (e.g. Plaid) can use the same matcher. Credits are positive. */
export interface MatchInput { date: string; description: string; amount: number; type?: string }
export interface MatchedCredit { key: string; date: string; description: string; amount: number }

/** Does this line look like a statement credit (money back, not a payment or refund of a purchase)? */
export function looksLikeCredit(t: MatchInput) {
  if (t.type) return t.type.toLowerCase() === "adjustment";
  return t.amount > 0 && !/PAYMENT|THANK YOU|AUTOPAY/i.test(t.description);
}

/** Match statement-credit lines to Chase credit keys. Pure: takes any list of transactions. */
export function matchCredits(txs: MatchInput[], memory?: LabelMemory) {
  const matched: MatchedCredit[] = [];
  const unmatched: MatchInput[] = [];
  for (const t of txs) {
    if (isChaseOffer(t.description) || !looksLikeCredit(t)) continue;
    const key = creditKeyFor(t.description, memory);
    if (key === NOT_PERK) continue;
    if (key) matched.push({ key, date: t.date, description: t.description, amount: Math.abs(t.amount) });
    else if (isPerkCredit(t.description)) unmatched.push({ ...t, amount: Math.abs(t.amount) });
  }
  return { matched, unmatched };
}

/** Pull credit lines ("MM/DD DESCRIPTION -12.34") out of a Chase PDF statement's text. */
export function parsePdfCredits(raw: string, periodEnd: string | null): CsvRow[] {
  const endY = periodEnd ? Number(periodEnd.slice(0, 4)) : new Date().getFullYear();
  const endM = periodEnd ? Number(periodEnd.slice(5, 7)) : 12;
  const out: CsvRow[] = [];
  const re = /(\d{2})\/(\d{2})\s+([^\n]*?[A-Za-z][^\n]*?)\s+-\$?([\d,]+\.\d{2})(?!\d)/g;
  for (const m of raw.matchAll(re)) {
    const mm = Number(m[1]), dd = Number(m[2]);
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) continue;
    const desc = m[3]!.replace(/\s+/g, " ").trim();
    if (/PAYMENT|THANK YOU|AUTOPAY/i.test(desc)) continue;
    const y = mm > endM ? endY - 1 : endY;
    const date = `${y}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
    out.push({ transactionDate: date, postDate: date, description: desc, category: "", type: "Adjustment", amount: parseFloat(m[4]!.replace(/,/g, "")), memo: "" });
  }
  return out;
}

/** A transaction in Chase sign convention: purchases negative, returns/credits positive. */
export interface EstTx { id?: string; date: string; postDate: string; amount: number; kind: TxKind; bucket: Bucket | null; creditKey?: string | null }

const TRAVEL_BUCKETS: Bucket[] = ["flights", "hotels", "chase_travel", "lyft", "other"];

/**
 * Reserve's six Chase lines for a set of transactions (one cycle). Newer buckets fold into "other" first.
 * $300 travel credits strip points from the purchase they offset (the matching same-amount
 * purchase, else the latest earlier travel purchase). On Lyft only the 1x base is removed.
 * Each line is rounded away from zero once — never per transaction.
 */
export function computeLines(rawTxs: EstTx[]): Lines {
  const txs = rawTxs.map((t) => (t.bucket && foldForReserve(t.bucket) !== t.bucket ? { ...t, bucket: foldForReserve(t.bucket) } : t));
  const dollars: Record<Bucket, number> = { chase_travel: 0, hotels: 0, flights: 0, dining: 0, lyft: 0, other: 0, zero: 0, streaming: 0, gas_ev: 0, online_groceries: 0, vacation_rentals: 0, other_travel: 0 };
  let lyftBaseOff = 0;
  for (const t of txs) if ((t.kind === "sale" || t.kind === "return") && t.bucket) dollars[t.bucket] += -t.amount;
  const purchases = txs.filter((t) => t.kind === "sale" && t.bucket && TRAVEL_BUCKETS.includes(t.bucket));
  for (const c of txs.filter((t) => t.kind === "credit" && t.creditKey === "travel")) {
    const amt = Math.abs(c.amount);
    const before = purchases.filter((p) => p.postDate <= c.postDate).sort((a, b) => b.postDate.localeCompare(a.postDate));
    const target = before.find((p) => Math.abs(Math.abs(p.amount) - amt) < 0.005) ?? before.find((p) => p.bucket !== "other") ?? before[0];
    const b = target?.bucket ?? "other";
    if (b === "lyft") lyftBaseOff += amt;
    else dollars[b] -= amt;
  }
  const away = (n: number) => (Math.abs(n) < 1e-9 ? 0 : n > 0 ? Math.ceil(n - 1e-9) : -Math.ceil(-n - 1e-9));
  return {
    chase8: away(dollars.chase_travel * 8),
    hotels4: away(dollars.hotels * 4),
    flights4: away(dollars.flights * 4),
    dining3: away(dollars.dining * 3),
    all1: away(dollars.other + dollars.lyft - lyftBaseOff),
    lyftBonus4: away(dollars.lyft * 4),
  };
}

/**
 * Estimated points for a set of transactions on any product. Reserve uses the six Chase lines;
 * Preferred has no printed lines, so dollars are summed per earn rate and rounded away from zero once per rate.
 */
export function estimatePoints(txs: EstTx[], product?: string): number {
  if (rateProduct(product) === "sapphire_reserve") return linesTotal(computeLines(txs));
  const rates = ratesFor(product);
  const dollarsByRate = new Map<number, number>();
  for (const t of txs) if ((t.kind === "sale" || t.kind === "return") && t.bucket) dollarsByRate.set(rates[t.bucket], (dollarsByRate.get(rates[t.bucket]) ?? 0) - t.amount);
  let total = 0;
  for (const [rate, dollars] of dollarsByRate) total += roundAway(dollars * rate);
  return total;
}
const roundAway = (n: number) => (Math.abs(n) < 1e-9 ? 0 : n > 0 ? Math.ceil(n - 1e-9) : -Math.ceil(-n - 1e-9));
export const linesTotal = (l: Partial<Lines>) => LINES.reduce((s, k) => s + (l[k] ?? 0), 0);

/** Which buckets feed each statement line (for flagging transactions after a true-up). */
export const LINE_BUCKETS: Record<LineKey, Bucket[]> = {
  chase8: ["chase_travel"], hotels4: ["hotels"], flights4: ["flights"], dining3: ["dining"], all1: ["other", "lyft"], lyftBonus4: ["lyft"],
};

export interface ParsedStatement { periodStart: string | null; periodEnd: string | null; lines: Partial<Lines>; total: number | null; newBalance: number | null }

/** Best-effort read of a Chase statement's text. The user reviews every value before saving. */
export function parseStatementText(raw: string): ParsedStatement {
  const t = raw.replace(/\s+/g, " ");
  const num = (s?: string) => (s == null ? null : parseInt(s.replace(/,/g, ""), 10));
  const grab = (re: RegExp) => { const m = t.match(re); return m ? num(m[m.length - 1]) : null; };
  const lines: Partial<Lines> = {};
  const set = (k: LineKey, re: RegExp) => { const v = grab(re); if (v != null && !isNaN(v)) lines[k] = v; };
  set("chase8", /8\s*X[^0-9]{0,40}?Chase Travel[^0-9-]{0,40}(-?[\d,]+)/i);
  set("hotels4", /4\s*X[^0-9]{0,20}?hotels?[^0-9-]{0,40}(-?[\d,]+)/i);
  set("flights4", /4\s*X[^0-9]{0,20}?flights?[^0-9-]{0,40}(-?[\d,]+)/i);
  set("dining3", /3\s*X[^0-9]{0,20}?dining[^0-9-]{0,40}(-?[\d,]+)/i);
  set("all1", /1\s*X[^0-9]{0,20}?(?:all|other)[^0-9-]{0,40}(-?[\d,]+)/i);
  set("lyftBonus4", /4\s*X\s*bonus[^0-9]{0,20}?Lyft[^0-9-]{0,40}(-?[\d,]+)/i);
  const total = grab(/Total points earned[^0-9-]{0,40}(-?[\d,]+)/i);
  const newBalance = grab(/(?:New points balance|Total points available for redemption|New balance[^$0-9]{0,10}points)[^0-9]{0,40}([\d,]+)/i);
  const p = t.match(/Opening\/Closing Date\s*(\d{1,2}\/\d{1,2}\/\d{2,4})\s*-\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
  return { periodStart: p ? usDateToISO(p[1]!) : null, periodEnd: p ? usDateToISO(p[2]!) : null, lines, total, newBalance };
}

/**
 * Suggested card-year start (ISO), or null. Chase starts the credit year at the first statement
 * closing date on or after the latest annual fee. "Interest charge" rows post on closing dates;
 * without one we fall back to the fee date itself.
 */
export function findAnnualFeeDate(rows: CsvRow[]): string | null {
  const fee = rows
    .filter((r) => /annual\s+(membership\s+)?fee/i.test(r.description) && r.amount !== 0)
    .map((r) => r.transactionDate).sort().at(-1);
  if (!fee) return null;
  const closing = rows
    .filter((r) => /interest\s+charge/i.test(r.description))
    .map((r) => r.postDate || r.transactionDate)
    .filter((d) => d >= fee).sort()[0];
  return closing ?? fee;
}

/** Statement close date in a month: the close day, or the month's last day if shorter. */
export function closeDateIn(year: number, month0: number, day: number): string {
  const last = new Date(year, month0 + 1, 0).getDate();
  return `${year}-${String(month0 + 1).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

/** Close dates strictly after `after` and on or before `through` (ISO dates). */
export function closeDatesBetween(day: number, after: string, through: string): string[] {
  const out: string[] = [];
  let y = Number(after.slice(0, 4)), m = Number(after.slice(5, 7)) - 1;
  for (let i = 0; i < 1200; i++) {
    const c = closeDateIn(y, m, day);
    if (c > through) break;
    if (c > after) out.push(c);
    m++; if (m > 11) { m = 0; y++; }
  }
  return out;
}

export interface PointsBase { available: number; pending: number; asOf: string; fromStatement: boolean }
export interface PointsSplit { available: number; pending: number; estimated: boolean }

/** Display-only split: pending rolls into available on each statement close date after the base. */
export function splitPoints(base: PointsBase, txs: EstTx[], closeDay: number, today: string, product?: string): PointsSplit {
  let available = base.available, carried = base.pending, estimated = false, prev = base.asOf;
  const after = txs.filter((t) => t.postDate > base.asOf);
  for (const c of closeDatesBetween(closeDay, base.asOf, today)) {
    available += carried + estimatePoints(after.filter((t) => t.postDate > prev && t.postDate <= c), product);
    carried = 0; prev = c; estimated = true;
  }
  return { available, pending: carried + estimatePoints(after.filter((t) => t.postDate > prev), product), estimated };
}

/** Newest purchases first, by post date (falling back to transaction date), as shown in "See how we counted". */
export function newestFirst<T extends { date: string; post_date: string | null }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (b.post_date ?? b.date).localeCompare(a.post_date ?? a.date) || b.date.localeCompare(a.date));
}
