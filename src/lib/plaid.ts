import { supabase } from "@/integrations/supabase/client";
import type { CsvRow } from "./points";

const TOKEN_KEY = "plaid_link_token";

export function saveLinkToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function getLinkToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export async function createLinkToken(): Promise<string> {
  const { data, error } = await supabase.functions.invoke("bright-endpoint");
  if (error || !data?.link_token) throw new Error("Could not start bank connection");
  return data.link_token as string;
}

export async function saveConnection(public_token: string, institution_name?: string) {
const { error } = await supabase.functions.invoke("smart-worker", {
    body: { public_token, institution_name },
  });
  localStorage.removeItem(TOKEN_KEY);
  if (error) throw error;
}

// --- Sync from Chase: posted transactions from the "sync-transactions" edge function ---

const SYNC_FUNCTION = "sync-transactions";

export interface PlaidAccount { account_id: string; name: string; mask: string | null; type: string; subtype: string | null }
/** Amount is positive for purchases, as Plaid reports it. */
export interface PlaidTransaction { date: string; authorized_date: string | null; name: string; amount: number; category: string | string[] | null }

export async function getPlaidAccounts(): Promise<PlaidAccount[]> {
  const { data, error } = await supabase.functions.invoke(SYNC_FUNCTION, { body: { action: "accounts" } });
  if (error || !Array.isArray(data?.accounts)) throw new Error("Couldn't load your Chase accounts. Connect Chase first, then try again.");
  return data.accounts as PlaidAccount[];
}

export async function getPlaidRows(accountId: string): Promise<CsvRow[]> {
  const { data, error } = await supabase.functions.invoke(SYNC_FUNCTION, { body: { action: "sync", account_id: accountId } });
  if (error || !Array.isArray(data?.transactions)) throw new Error("Couldn't load transactions from Chase. Please try again.");
  return (data.transactions as PlaidTransaction[]).map(toCsvRow);
}

/** Converts a Plaid transaction to the Chase CSV row shape. The sign is flipped so purchases are negative, as in Chase CSVs. */
export function toCsvRow(t: PlaidTransaction): CsvRow {
  const name = t.name.trim();
  const upper = name.toUpperCase();
  let type: string;
  if (t.amount > 0) type = /MEMBERSHIP|INTEREST/.test(upper) ? "Fee" : "Sale";
  else if (t.amount < 0) type = /PAYMENT/.test(upper) ? "Payment" : /CREDIT/.test(upper) ? "Adjustment" : "Return";
  else type = "Sale";
  const category = Array.isArray(t.category) ? (t.category[0] ?? "") : (t.category ?? "");
  return {
    transactionDate: t.authorized_date || t.date,
    postDate: t.date,
    description: name,
    category,
    type,
    amount: t.amount === 0 ? 0 : -t.amount,
    memo: "",
  };
}
