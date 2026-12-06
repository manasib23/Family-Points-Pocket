import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { BUCKETS } from "./points";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const RULES = `You classify Chase Sapphire purchases into ONE Ultimate Rewards earning bucket. Do not consider any specific card's earn rates; just pick the category.
Buckets: chase_travel (CL *Chase Travel / TRIPCHRG), hotels (hotels/resorts paid direct incl. foreign; Airbnb/VRBO are NOT hotels), flights (airlines incl. small seat/bag fees), dining (restaurants, bars, cafés, coffee, ice cream, delis, fast food, food delivery; TST* prefix strong signal; Levy/Compass venue food = dining), lyft (Lyft rides/bikes/Divvy/Pink; Lyft cancel fee is other), streaming (video, music and similar subscription streaming services such as Netflix, Spotify, Hulu), gas_ev (gas stations and EV charging), online_groceries (online grocery delivery or pickup such as Instacart; in-store grocery is other), vacation_rentals (Airbnb, VRBO and similar short-term rentals), other_travel (car rental, rideshare other than Lyft, transit, parking, tolls, cruises, trains, buses, travel agencies), other (in-store groceries, pharmacy, Amazon, Target, tuition, other subscriptions, retail, bakeries, airport grab-and-go like Hudson/CIBO EXPRESS), zero (payments, fees, interest, statement credits).
Chase's own "Category" column is only a hint (it may call an aquarium Food & Drink).
Use confidence "Low" for gray-zone calls, "High" when obvious.
Reply ONLY with JSON, no prose and no code fences: {"results":[{"i":number,"bucket":string,"reason":"one short line","confidence":"High"|"Low"}]}`;

// Small, fast, cheap model is plenty for merchant categorization.
const MODEL = process.env["ANTHROPIC_MODEL"] || "claude-haiku-5-5";

/** Pull the first JSON object out of a model reply, tolerating stray code fences. */
function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return {};
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return {};
  }
}

export const classifyMerchants = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      items: z.array(z.object({ description: z.string().max(200), category: z.string().max(80) })).max(1000),
      examples: z.array(z.object({ merchant: z.string().max(80), bucket: z.string().max(20) })).max(60),
    }).parse(input),
  )
  .handler(async ({ data }) => {
    if (data.items.length === 0) return { results: [] as { bucket: string; reason: string; confidence: string }[], error: null as string | null };
    const examples = data.examples.map((e) => `${e.merchant} => ${e.bucket}`).join("\n") || "(none yet)";
    type Result = { bucket: string; reason: string; confidence: string };
    try {
      const apiKey = process.env["ANTHROPIC_API_KEY"];
      if (!apiKey) throw new Error("Missing ANTHROPIC_API_KEY environment variable.");
      const { default: Anthropic } = await import("@anthropic-ai/sdk");
      const client = new Anthropic({ apiKey });

      const classifyBatch = async (items: { description: string; category: string }[]): Promise<Result[]> => {
        const list = items.map((it, i) => `${i}. ${it.description} [Chase category: ${it.category || "-"}]`).join("\n");
        const res = await client.messages.create({
          model: MODEL,
          max_tokens: 8000,
          system: RULES,
          messages: [{ role: "user", content: `Past confirmed merchants:\n${examples}\n\nClassify:\n${list}` }],
        });
        const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
        const parsed = extractJson(text) as { results?: { i: number; bucket: string; reason: string; confidence: string }[] };
        return items.map((_, i) => {
          const r = parsed.results?.find((x) => x.i === i);
          const bucket = r && (BUCKETS as readonly string[]).includes(r.bucket) ? r.bucket : "other";
          return { bucket, reason: r?.reason ?? "Best guess", confidence: r?.confidence === "High" ? "High" : "Low" };
        });
      };

      // Large files can have hundreds of new merchants; send them in batches of 100.
      const results: Result[] = [];
      for (let i = 0; i < data.items.length; i += 100) {
        results.push(...(await classifyBatch(data.items.slice(i, i + 100))));
      }
      return { results, error: null };
    } catch (e) {
      console.error("classifyMerchants failed", e);
      return { results: data.items.map(() => ({ bucket: "other", reason: "Couldn't check — guessed 1x", confidence: "Low" })), error: "Some purchases were counted at 1x while automatic sorting was unavailable." };
    }
  });
