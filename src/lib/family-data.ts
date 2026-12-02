import { queryOptions, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { effectiveUsed } from "./credit-auto";
import { loadSpend } from "./spend-data";
import { expandedCredits, type SpendUnlock, type SpendTx } from "./spend-unlocks";
import { getProduct, currentPeriod, toISO, todayUTC, daysLeft, money, fullValue, isAvailable, type CreditRule } from "./benefits";

export interface Member { id: string; name: string; role: string; email: string | null; user_id: string | null; family_id: string; onboarded_at: string | null; card_plan: "admin" | "self" | "none" | null }
export interface Card { id: string; member_id: string; product: string; card_open_date: string; annual_fee: number }
export interface Snapshot { card_id: string; balance: number; is_estimate: boolean; recorded_at: string }
export interface Usage { id: string; card_id: string; credit_key: string; period_start: string; amount_used: number; auto_amount: number; manual_amount: number | null }

export const familyQuery = queryOptions({
  queryKey: ["family"],
  queryFn: async (): Promise<FamilyData> => {
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth.user?.id;
    const [m, c, s, u, f, h, st, tx] = await Promise.all([
      supabase.from("family_members").select("*").order("created_at"),
      supabase.from("cards").select("*").order("created_at"),
      supabase.from("points_snapshots").select("*").order("recorded_at", { ascending: false }),
      supabase.from("credit_usage").select("*"),
      supabase.from("families").select("*").limit(1).maybeSingle(),
      supabase.from("hidden_perks").select("card_id,credit_key"),
      supabase.from("statements").select("card_id,period_end,chase_total,estimated_total").order("period_end", { ascending: false }),
      supabase.from("transactions").select("card_id,created_at").order("created_at", { ascending: false }).limit(2000),
    ]);
    const err = m.error || c.error || s.error || u.error || f.error || h.error || st.error || tx.error;
    if (err) throw err;
    const spend = new Map(await Promise.all((c.data ?? []).filter((card) => getProduct(card.product).id === "sapphire_reserve").map(async (card) => [card.id, await loadSpend(card.id)] as const)));
    const members = (m.data ?? []) as Member[];
    const latest = new Map<string, Snapshot>();
    for (const snap of (s.data ?? []) as Snapshot[]) if (!latest.has(snap.card_id)) latest.set(snap.card_id, snap);
    const lastStatement = new Map<string, StatementSummary>();
    for (const x of (st.data ?? []) as StatementSummary[]) if (!lastStatement.has(x.card_id)) lastStatement.set(x.card_id, x);
    const lastUpload = new Map<string, string>();
    for (const x of tx.data ?? []) if (!lastUpload.has(x.card_id)) lastUpload.set(x.card_id, x.created_at);
    return {
      spend,
      lastUpload,
      familyId: f.data?.id ?? members[0]?.family_id ?? "",
      hidden: new Set((h.data ?? []).map((x) => `${x.card_id}:${x.credit_key}`)),
      lastStatement,
      familyName: f.data?.name ?? "Family",
      me: members.find((x) => x.user_id === uid) ?? null,
      members,
      cards: (c.data ?? []).map((x) => ({ ...x, annual_fee: Number(x.annual_fee) })) as Card[],
      latest,
      usage: (u.data ?? []).map((x) => ({ ...x, amount_used: effectiveUsed(x), auto_amount: Number(x.auto_amount), manual_amount: x.manual_amount == null ? null : Number(x.manual_amount) })) as Usage[],
    };
  },
});

export interface StatementSummary { card_id: string; period_end: string; chase_total: number; estimated_total: number }
export const isHidden = (d: { hidden: Set<string> }, cardId: string, key: string) => d.hidden.has(`${cardId}:${key}`);
export interface FamilyData { spend: Map<string, { txs: SpendTx[]; stored: SpendUnlock[]; unlocks: SpendUnlock[] }>; lastUpload: Map<string, string>; familyId: string; hidden: Set<string>; lastStatement: Map<string, StatementSummary>; familyName: string; me: Member | null; members: Member[]; cards: Card[]; latest: Map<string, Snapshot>; usage: Usage[] }

export function cardCredits(card: Card, d: { spend?: FamilyData["spend"] }, today = toISO(todayUTC())) {
  return expandedCredits(card.product, d.spend?.get(card.id)?.unlocks ?? [], today);
}

export function useRefreshFamily() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["family"] });
}

/** Friendly first name: "manasi.baheti" or "manasi@x.com" -> "Manasi", "Mary Smith" -> "Mary". */
export function firstName(raw: string) {
  const first = (raw.trim().split("@")[0] ?? raw).split(/[\s._-]+/).find(Boolean) ?? raw;
  return first.charAt(0).toUpperCase() + first.slice(1);
}

/** Label for a card column: member name, plus a number if they have several cards. */
export function cardLabel(card: Card, data: { members: Member[]; cards: Card[] }) {
  const member = data.members.find((m) => m.id === card.member_id);
  const theirs = data.cards.filter((c) => c.member_id === card.member_id);
  const name = member ? firstName(member.name) : "?";
  return theirs.length > 1 ? `${name} #${theirs.indexOf(card) + 1}` : name;
}

export function creditState(card: Card, rule: CreditRule, usage: Usage[], today = todayUTC()) {
  const p = currentPeriod(rule.reset, rule.windowStart ?? card.card_open_date, today, rule.expiresOn);
  const start = toISO(p.start);
  const row = usage.find((u) => u.card_id === card.id && u.credit_key === rule.key && u.period_start === start);
  const used = row?.amount_used ?? 0;
  return { periodStart: start, end: p.end, daysLeft: daysLeft(p.end, today), used, left: Math.max(0, fullValue(rule) - used) };
}

export function unusedList(data: { members: Member[]; cards: Card[]; usage: Usage[]; hidden: Set<string>; spend?: FamilyData["spend"] }) {
  const items: { id: string; text: string; left: number; daysLeft: number }[] = [];
  for (const card of data.cards) {
    for (const rule of cardCredits(card, data)) {
      if (!isAvailable(rule, todayUTC()) || isHidden(data, card.id, rule.key)) continue;
      const s = creditState(card, rule, data.usage);
      if (s.left <= 0) continue;
      const who = cardLabel(card, data);
      items.push({
        id: card.id + rule.key + (rule.windowStart ?? ""),
        text: `${who}'s ${rule.name} ${rule.amount ? `credit: ${money(s.left)} unused` : "perk: not turned on yet"}, ${s.daysLeft} day${s.daysLeft === 1 ? "" : "s"} left.`,
        left: s.left,
        daysLeft: s.daysLeft,
      });
    }
  }
  return items.sort((a, b) => a.daysLeft - b.daysLeft || b.left - a.left);
}

export async function saveUsage(cardId: string, creditKey: string, periodStart: string, amount: number) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Please sign in again.");
  const { error } = await supabase.from("credit_usage").upsert(
    { card_id: cardId, credit_key: creditKey, period_start: periodStart, manual_amount: amount, amount_used: amount, marked_by: auth.user.id, updated_at: new Date().toISOString() },
    { onConflict: "card_id,credit_key,period_start" },
  );
  if (error) throw error;
}

/** Clear the hand-entered value so the automatic amount shows again. */
export async function resetUsage(cardId: string, creditKey: string, periodStart: string) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Please sign in again.");
  const { data: row } = await supabase.from("credit_usage").select("auto_amount").eq("card_id", cardId).eq("credit_key", creditKey).eq("period_start", periodStart).maybeSingle();
  if (!row) return;
  const { error } = await supabase.from("credit_usage").update({ manual_amount: null, amount_used: Number(row.auto_amount), marked_by: auth.user.id, updated_at: new Date().toISOString() })
    .eq("card_id", cardId).eq("credit_key", creditKey).eq("period_start", periodStart);
  if (error) throw error;
}

/** One-line status for a person with no card yet, or how many cards they have. */
export function personStatus(m: Member, d: { cards: Card[] }): { text: string; done: boolean } {
  const cards = d.cards.filter((c) => c.member_id === m.id).length;
  if (cards) return { text: cards === 1 ? "Sapphire Reserve added" : `${cards} cards added`, done: true };
  if (m.card_plan === "none") return { text: m.user_id ? "Viewing only" : "Viewing only · invite not accepted yet", done: !!m.user_id };
  if (m.card_plan === "self") return { text: m.user_id ? "Hasn't added a card yet" : "Waiting on them to add their card", done: false };
  return { text: "No card yet", done: false };
}
