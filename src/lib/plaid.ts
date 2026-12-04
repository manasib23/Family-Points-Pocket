import { supabase } from "@/integrations/supabase/client";

const TOKEN_KEY = "plaid_link_token";

export function saveLinkToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function getLinkToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export async function createLinkToken(): Promise<string> {
  const { data, error } = await supabase.functions.invoke("create-link-token");
  if (error || !data?.link_token) throw new Error("Could not start bank connection");
  return data.link_token as string;
}

export async function saveConnection(public_token: string, institution_name?: string) {
  const { error } = await supabase.functions.invoke("exchange-public-token", {
    body: { public_token, institution_name },
  });
  localStorage.removeItem(TOKEN_KEY);
  if (error) throw error;
}
