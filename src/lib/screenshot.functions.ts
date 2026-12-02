import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SouthwestTile } from "@/lib/spend-unlocks";

const MODEL = process.env["ANTHROPIC_MODEL"] || "claude-haiku-5-5";

const PROMPTS = {
  points: `This is a screenshot of a Chase Ultimate Rewards page. Find the Available points (the big number) and the Pending points shown next to it.
Reply ONLY with JSON: {"available": number|null, "pending": number|null}. Use plain integers with no commas. Use null if a number is not visible.`,
  renewal: `This is a screenshot of a Chase card Benefits page. Find the date the annual travel credit (or card member year) renews.
Reply ONLY with JSON: {"date": "YYYY-MM-DD"|null}. Use null if no renewal date is visible.`,
  spend: `This is a screenshot of Chase's "$500 Southwest Airlines Chase Travel credit" benefit page. It shows one or more boxes titled "Credit through YYYY", each with a status: Locked, In use, or Redeemed.
Reply ONLY with JSON: {"tiles":[{"through": number, "status": "locked"|"in_use"|"redeemed"|"other"}]}. List every box you can see. Use an empty list if there are none.`,
} as const;

function extractJson(text: string): Record<string, unknown> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return {};
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return {}; }
}

export type ScreenshotRead =
  | { kind: "points"; available: number | null; pending: number | null; error: null }
  | { kind: "renewal"; date: string | null; error: null }
  | { kind: "spend"; tiles: SouthwestTile[]; error: null }
  | { kind: "failed"; error: string };

const whole = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null);

/** Read the fields for one add-card step from a Chase screenshot. Never throws to the browser; returns error instead. */
export const readChaseScreenshot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      kind: z.enum(["points", "renewal", "spend"]),
      mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
      // Browser shrinks images first; this caps the request well under Vercel's body limit.
      data: z.string().max(3_500_000),
    }).parse(input),
  )
  .handler(async ({ data }): Promise<ScreenshotRead> => {
    try {
      const apiKey = process.env["ANTHROPIC_API_KEY"];
      if (!apiKey) throw new Error("Missing ANTHROPIC_API_KEY environment variable.");
      const { default: Anthropic } = await import("@anthropic-ai/sdk");
      const client = new Anthropic({ apiKey });
      const res = await client.messages.create({
        model: MODEL,
        max_tokens: 500,
        messages: [{
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: data.mediaType, data: data.data } },
            { type: "text", text: PROMPTS[data.kind] },
          ],
        }],
      });
      const json = extractJson(res.content.map((b) => (b.type === "text" ? b.text : "")).join(""));
      if (data.kind === "points") return { kind: "points", available: whole(json["available"]), pending: whole(json["pending"]), error: null };
      if (data.kind === "renewal") {
        const date = typeof json["date"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(json["date"]) ? json["date"] : null;
        return { kind: "renewal", date, error: null };
      }
      const raw = Array.isArray(json["tiles"]) ? json["tiles"] : [];
      const tiles = raw.flatMap((t): SouthwestTile[] => {
        const o = t as { through?: unknown; status?: unknown };
        const through = whole(o.through);
        const status = o.status === "locked" || o.status === "in_use" || o.status === "redeemed" ? o.status : "other";
        return through ? [{ through, status }] : [];
      });
      return { kind: "spend", tiles, error: null };
    } catch (e) {
      console.error("readChaseScreenshot failed", e);
      return { kind: "failed", error: "Couldn't read that screenshot. Please type it in instead." };
    }
  });
