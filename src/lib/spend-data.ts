import { supabase } from "@/integrations/supabase/client";
import { getProduct } from "./benefits";
import { localDate } from "./points";
import { resolveUnlocks, spendUnlockYears, type SpendAnswer, type SpendUnlock, type SpendTx } from "./spend-unlocks";

export async function loadSpend(cardId: string) {
  const { data, error } = await supabase.from("spend_unlocks").select("*").eq("card_id", cardId);
  if (error) throw error;
  const txs: SpendTx[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await supabase.from("transactions").select("date,amount,tx_type").eq("card_id", cardId).order("id").range(offset, offset + 999);
    if (page.error) throw page.error;
    txs.push(...(page.data ?? []));
    if ((page.data?.length ?? 0) < 1000) break;
  }
  const stored: SpendUnlock[] = data ?? [];
  return { txs, stored, unlocks: resolveUnlocks(cardId, txs, stored, localDate()) };
}
export async function syncUnlocks(card: { id: string; product: string }, txs: SpendTx[]) {
  if (getProduct(card.product).id !== "sapphire_reserve") return [];
  const { data, error } = await supabase.from("spend_unlocks").select("*").eq("card_id", card.id);
  if (error) throw error;
  const stored: SpendUnlock[] = data ?? [];
  const resolved = resolveUnlocks(card.id, txs, stored, localDate());
  for (const u of stored.filter((u) => u.source === "calculated" && !resolved.some((r) => r.year === u.year))) {
    const result = await supabase.from("spend_unlocks").delete().eq("card_id", card.id).eq("year", u.year).eq("source", "calculated");
    if (result.error) throw result.error;
  }
  for (const u of resolved.filter((u) => u.source === "calculated")) {
    // Ignore conflicts on insert; conditional updates can never replace a user confirmation.
    const insert = await supabase.from("spend_unlocks").upsert(u, { onConflict: "card_id,year", ignoreDuplicates: true });
    if (insert.error) throw insert.error;
    const update = await supabase.from("spend_unlocks").update({ unlocked_on: u.unlocked_on }).eq("card_id", card.id).eq("year", u.year).eq("source", "calculated");
    if (update.error) throw update.error;
  }
  const latest = await supabase.from("spend_unlocks").select("*").eq("card_id", card.id);
  if (latest.error) throw latest.error;
  return latest.data ?? [];
}
/** Save the $75K answers as user-confirmed unlocks. "Haven't hit this year" removes a user unlock for this year. */
export async function saveSpendAnswers(cardId: string, picked: SpendAnswer[], today = localDate()) {
  for (const year of spendUnlockYears(picked, today)) {
    const r = await supabase.from("spend_unlocks").upsert({ card_id: cardId, year, unlocked_on: null, source: "user" }, { onConflict: "card_id,year" });
    if (r.error) throw r.error;
  }
  if (picked.includes("not_hit_this")) {
    const r = await supabase.from("spend_unlocks").delete().eq("card_id", cardId).eq("year", Number(today.slice(0, 4))).eq("source", "user");
    if (r.error) throw r.error;
  }
}
