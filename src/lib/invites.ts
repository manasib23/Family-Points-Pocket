import { supabase } from "@/integrations/supabase/client";

export const inviteLink = (code: string) => `${window.location.origin}/join?code=${code}`;

/** Create a one-time, 7-day invite for a family member. Admin only (enforced by the database). */
export async function createInvite(familyId: string, memberId: string): Promise<string> {
  const { data, error } = await supabase.from("family_invites").insert({ family_id: familyId, member_id: memberId }).select("code").single();
  if (error || !data) throw error ?? new Error("Couldn't create the invite.");
  return data.code;
}

/** Share sheet on phones, clipboard elsewhere. Returns how it was shared. */
export async function shareInvite(code: string, name: string): Promise<"shared" | "copied"> {
  const url = inviteLink(code);
  const text = `Join our family on Family Points Pocket so we can track our card points and credits together.`;
  if (typeof navigator.share === "function") {
    try { await navigator.share({ title: `Invite for ${name}`, text, url }); return "shared"; }
    catch (e) { if (e instanceof DOMException && e.name === "AbortError") throw e; }
  }
  await navigator.clipboard.writeText(url);
  return "copied";
}
