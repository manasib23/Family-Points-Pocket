// Card benefit rules, keyed by card product. Add new card products here.
export type ResetPeriod = "anniversary_year" | "calendar_year" | "half_year" | "monthly" | "one_time" | "every_4_years" | "spend_unlock";

export interface CreditRule {
  key: string;
  name: string;
  /** Dollar value. 0 = a perk with no dollar amount (just "used / not used"). */
  amount: number;
  reset: ResetPeriod;
  expiresOn?: string;
  requiresSpend?: number;
  windowStart?: string;
  unlockYear?: number;
  needsActivation: boolean;
  autoDetectable: boolean;
  howTo: string;
}

export interface CardProduct {
  id: string;
  name: string;
  defaultFee: number;
  credits: CreditRule[];
}

type R = Omit<CreditRule, "needsActivation" | "autoDetectable"> & { needsActivation?: boolean; autoDetectable?: boolean };
const rules = (list: R[]): CreditRule[] => list.map((r) => ({ needsActivation: false, autoDetectable: false, ...r }));

const PREFERRED: CardProduct = {
  id: "sapphire_preferred",
  name: "Chase Sapphire Preferred",
  defaultFee: 95,
  credits: rules([
    { key: "chase_hotels", name: "Chase Travel hotel", amount: 100, reset: "anniversary_year", autoDetectable: true, howTo: "Book a hotel through Chase Travel and pay with cash, not points." },
    { key: "doordash", name: "DoorDash promo", amount: 10, reset: "monthly", howTo: "One non-restaurant DoorDash order, using the card you enrolled with." },
    { key: "dashpass", name: "DashPass", amount: 0, reset: "one_time", needsActivation: true, howTo: "Turn on the free DashPass membership in the DoorDash app with this card." },
    { key: "apple", name: "Apple TV", amount: 0, reset: "one_time", expiresOn: "2026-12-31", needsActivation: true, howTo: "Activate the free Apple TV subscription from your Chase account." },
    { key: "global_entry", name: "Global Entry / TSA PreCheck / NEXUS", amount: 120, reset: "every_4_years", autoDetectable: true, howTo: "Pay the Global Entry, TSA PreCheck or NEXUS application fee with this card." },
  ]),
};

const RESERVE: CardProduct = {
  id: "sapphire_reserve",
  name: "Chase Sapphire Reserve",
  defaultFee: 795,
  credits: rules([
    { key: "travel", name: "Travel", amount: 300, reset: "anniversary_year", autoDetectable: true, howTo: "Pay for any flight, hotel, train, taxi or parking with this card. It's refunded automatically." },
    { key: "edit_hotels", name: "The Edit hotels", amount: 500, reset: "calendar_year", autoDetectable: true, howTo: "Book a 2+ night stay from \"The Edit\" on Chase Travel. Up to $250 back per booking, two bookings a year." },
    { key: "chase_hotels", name: "Select Chase Travel hotels", amount: 250, reset: "one_time", expiresOn: "2026-12-31", autoDetectable: true, howTo: "2+ night prepaid stay at IHG, Omni, Montage, Pendry, Virgin, Minor or Pan Pacific." },
    { key: "dining", name: "Dining", amount: 150, reset: "half_year", autoDetectable: true, howTo: "Only Sapphire Reserve Exclusive Tables restaurants on OpenTable." },
    { key: "stubhub", name: "StubHub / viagogo", amount: 150, reset: "half_year", needsActivation: true, howTo: "Buy concert or game tickets on StubHub or viagogo with this card." },
    { key: "doordash", name: "DoorDash", amount: 15, reset: "monthly", howTo: "$15 restaurant promo each month in the DoorDash app. Requires DashPass." },
    { key: "lyft", name: "Lyft", amount: 10, reset: "monthly", howTo: "Discount in the Lyft app; add the card to Lyft." },
    { key: "peloton", name: "Peloton", amount: 10, reset: "monthly", needsActivation: true, howTo: "Pay for a Peloton membership with this card." },
    { key: "global_entry", name: "Global Entry / TSA PreCheck / NEXUS", amount: 120, reset: "every_4_years", autoDetectable: true, howTo: "Pay the Global Entry, TSA PreCheck or NEXUS application fee with this card." },
    { key: "apple", name: "Apple TV + Apple Music", amount: 0, reset: "one_time", expiresOn: "2027-06-22", needsActivation: true, howTo: "Activate the free Apple TV and Apple Music subscriptions from your Chase account." },
    { key: "dashpass", name: "DashPass", amount: 0, reset: "one_time", needsActivation: true, howTo: "Turn on the free DashPass membership in the DoorDash app with this card." },
    { key: "ihg", name: "IHG Platinum Elite status", amount: 0, reset: "one_time", needsActivation: true, howTo: "Activate IHG Platinum Elite status from your Chase account." },
    { key: "lounges", name: "Lounge Network", amount: 0, reset: "one_time", needsActivation: true, howTo: "Activate airport lounge access from your Chase account." },
    { key: "southwest", name: "Southwest via Chase Travel", amount: 500, reset: "spend_unlock", requiresSpend: 75000, autoDetectable: true, howTo: "Book Southwest flights through Chase Travel with this card." },
    { key: "shops", name: "The Shops at Chase", amount: 250, reset: "spend_unlock", requiresSpend: 75000, howTo: "Buy from The Shops at Chase in your Chase account." },
    { key: "hyatt_explorist", name: "World of Hyatt Explorist status", amount: 0, reset: "spend_unlock", requiresSpend: 75000, needsActivation: true, howTo: "Activate World of Hyatt Explorist status in your Chase account." },
    { key: "ihg_diamond", name: "IHG One Rewards Diamond Elite status", amount: 0, reset: "spend_unlock", requiresSpend: 75000, needsActivation: true, howTo: "Activate IHG One Rewards Diamond Elite status in your Chase account." },
    { key: "swa_alist", name: "Southwest A-List status", amount: 0, reset: "spend_unlock", requiresSpend: 75000, needsActivation: true, howTo: "Activate Southwest A-List status in your Chase account." },
  ]),
};

export const CARD_PRODUCTS: Record<string, CardProduct> = { sapphire_preferred: PREFERRED, sapphire_reserve: RESERVE };
export const DEFAULT_PRODUCT = RESERVE;
/** Older saved product names. */
const ALIASES: Record<string, string> = { chase_sapphire_reserve: "sapphire_reserve", chase_sapphire_preferred: "sapphire_preferred" };

export function getProduct(id: string): CardProduct {
  return CARD_PRODUCTS[id] ?? CARD_PRODUCTS[ALIASES[id] ?? ""] ?? RESERVE;
}

/** Which Credits section a perk belongs in: Chase statement credits, partner-app monthly promos, or turn-on-once perks. */
export type CreditSection = "chase" | "app" | "perk";
const APP_KEYS = new Set(["doordash", "lyft"]);
export function creditSection(r: CreditRule): CreditSection {
  if (r.amount === 0) return "perk";
  return APP_KEYS.has(r.key) ? "app" : "chase";
}

/** Value used when marking a credit fully used (perks with no dollar amount count as 1). */
export const fullValue = (r: CreditRule) => r.amount || 1;

/** False once a credit's last day (expiresOn) has passed. */
export function isAvailable(r: CreditRule, today: Date) {
  return !r.expiresOn || today <= parseISO(r.expiresOn);
}

export const RESET_LABEL: Record<ResetPeriod, string> = {
  anniversary_year: "Every card year",
  half_year: "Every 6 months",
  calendar_year: "Every January",
  monthly: "Every month",
  one_time: "One time",
  every_4_years: "Every 4 years",
  spend_unlock: "After $75,000 yearly spend",
};

// ---------- Date helpers (UTC, "YYYY-MM-DD") ----------
const DAY = 86_400_000;
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));
export const toISO = (d: Date) => d.toISOString().slice(0, 10);
export const parseISO = (s: string) => {
  const [y = 1970, m = 1, d = 1] = s.slice(0, 10).split("-").map(Number);
  return utc(y, m - 1, d);
};
export const todayUTC = () => {
  const n = new Date();
  return utc(n.getFullYear(), n.getMonth(), n.getDate());
};

/** Current period [start, end) for a reset rule. */
export function currentPeriod(reset: ResetPeriod, cardOpenDate: string, today: Date, expiresOn?: string) {
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth();
  switch (reset) {
    case "spend_unlock": {
      if (!expiresOn) throw new Error("Spend-unlocked credits need an explicit window");
      return { start: parseISO(cardOpenDate), end: new Date(parseISO(expiresOn).getTime() + DAY) };
    }
    case "monthly":
      return { start: utc(y, m, 1), end: utc(y, m + 1, 1) };
    case "half_year":
      return m < 6 ? { start: utc(y, 0, 1), end: utc(y, 6, 1) } : { start: utc(y, 6, 1), end: utc(y + 1, 0, 1) };
    case "calendar_year":
      return { start: utc(y, 0, 1), end: utc(y + 1, 0, 1) };
    case "one_time": {
      const start = parseISO(cardOpenDate);
      const end = expiresOn ? new Date(parseISO(expiresOn).getTime() + DAY) : utc(start.getUTCFullYear() + 100, 0, 1);
      return { start, end };
    }
    case "every_4_years": {
      const open = parseISO(cardOpenDate);
      let k = Math.max(0, Math.floor((y - open.getUTCFullYear()) / 4));
      let start = utc(open.getUTCFullYear() + 4 * k, open.getUTCMonth(), open.getUTCDate());
      if (start > today && k > 0) start = utc(open.getUTCFullYear() + 4 * --k, open.getUTCMonth(), open.getUTCDate());
      return { start, end: utc(start.getUTCFullYear() + 4, open.getUTCMonth(), open.getUTCDate()) };
    }
    case "anniversary_year": {
      const open = parseISO(cardOpenDate);
      const om = open.getUTCMonth();
      const od = open.getUTCDate();
      let start = utc(y, om, od);
      if (start > today) start = utc(y - 1, om, od);
      const end = utc(start.getUTCFullYear() + 1, om, od);
      return { start, end };
    }
  }
}

export function daysLeft(end: Date, today: Date) {
  return Math.max(0, Math.round((end.getTime() - today.getTime()) / DAY));
}

export type UsageStatus = "used" | "partial" | "unused";
export function usageStatus(used: number, amount: number): UsageStatus {
  if (used >= amount) return "used";
  if (used > 0) return "partial";
  return "unused";
}

export function isStale(recordedAt: string, today: Date) {
  return today.getTime() - parseISO(recordedAt).getTime() > 30 * DAY;
}

/** Total credits used inside the card's current card year. */
export function creditsUsedThisCardYear(
  cardOpenDate: string,
  usage: { period_start: string; amount_used: number }[],
  today: Date,
) {
  const { start, end } = currentPeriod("anniversary_year", cardOpenDate, today);
  return usage
    .filter((u) => {
      const p = parseISO(u.period_start);
      return p >= start && p < end;
    })
    .reduce((s, u) => s + Number(u.amount_used), 0);
}

/** Chase shows used credit rounded down to whole dollars; math keeps cents. */
export const usedMoney = (n: number) => `$${Math.floor(n + 1e-9).toLocaleString("en-US")}`;
export const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
export const niceDate = (d: Date | string) =>
  (typeof d === "string" ? parseISO(d) : d).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
