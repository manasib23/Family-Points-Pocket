# Notes for AI assistants working on this repo

Stack: TanStack Start (React) + Supabase (database/auth) + Anthropic API (merchant categorization), deployed on Vercel.
Package manager: **Bun** (`bun install`, `bun run build`, `bun run test`). npm's installer crashes on this dependency tree.

- Card benefit rules live only in src/lib/benefits.ts (CARD_PRODUCTS); add new card products there so every screen picks them up.
- Credit usage rows are keyed by (card, credit_key, period_start); period math is in benefits.ts and covered by benefits.test.ts.
- New sign-ups are linked to a family by a DB trigger: matching member email first, else a new family with them as admin.
- Family invites are accepted only through the accept_invite DB function (security definer) so joining a family can't be faked from the browser; /join stores a pending code across sign-in.
- Perks with amount 0 are on/off: "used" is stored as 1 (fullValue) and excluded from Worth it? dollar totals.
- Points math (CSV parsing, bucket rules, six-line rounding, travel-credit offsets, statement text parsing) lives in src/lib/points.ts as pure code covered by points.test.ts; upload/true-up flows that touch the database live in src/lib/activity.ts so a future Plaid feed can reuse importRows().
- CSV categorization order is credit/payment rules, KNOWN_MERCHANTS, family merchant_memory, ruleBucket, then AI (src/lib/classify.functions.ts, Anthropic API, server-only); known and family merchants supply AI examples, with global entries winning conflicts.
- Hidden perks are stored per card in hidden_perks and filtered out of Credits, Home and Worth it?.
- Credits page sections come from creditSection() in benefits.ts (zero-amount = turn-on perk, partner-app promos = app, else Chase statement credit) so new perks sort themselves.
- Statement-credit matching is the pure matchCredits() in points.ts over a generic transaction list, so a future bank feed can reuse it; PDF credit lines are imported as Adjustment rows to share CSV dedupe.
- Display names use firstName() in family-data.ts; people rename themselves via set_my_name and others via update_member (both DB functions). Each Family-tab row has a gear (PersonSettings) for name, invite, sign out and remove.
- Manual points entry shares PointsFields and startingPointsBalance(); available plus pending are saved together to avoid divergent setup and update math.
- Manual points saves share manualPointsSnapshot() and persist browser-local as_of_date; estimates use that date or localDate(recorded_at) for legacy rows. Never use a fixed time zone; CSV imports never mutate renewal dates.
- First-upload dates use firstUploadStartDate() after browser hydration: the earlier of local January 1 and the latest renewal on or before today.
- reconcileStatement() uses computeLines() to learn only a unique AI-only whole-merchant move matching all six lines within one point.
- Available vs pending display comes from pure splitPoints() in points.ts; all math still uses the snapshot total. Chase "Offer:" rows are zero-bucket and never credits; credit periods use transaction date.
- credit_usage keeps auto_amount (recomputed by syncCredits via autoCreditAmounts in credit-auto.ts) and nullable manual_amount (user edits); display = manual ?? auto.
- Unrecognized perk-credit answers live in credit_label_memory (family-wide, keyed by labelKey() in points.ts; "not_perk" skips silently).
- Spend qualification and overlapping windows are pure logic in spend-unlocks.ts; spend-data.ts persists calculated unlocks without overwriting user confirmations.
- Database changes: add a new numbered file in supabase/migrations/ AND tell the owner to paste it into the Supabase SQL Editor (Supabase does not auto-apply from GitHub). supabase/setup.sql is the one-shot fresh-install script.
- Never commit secrets. Keys live in Vercel environment variables (see .env.example).
- Add card is a step wizard (src/components/add-card-wizard.tsx): fee, points, renewal date, the $75K question for Reserve cards, then a CSV upload step. Nothing saves until Add card; the upload step comes after because it needs the saved card. CsvUpload lives in src/components/csv-upload.tsx, shared with the activity page.
- The $75K question (SpendQuestion in spend-question.tsx) is used by the wizard; answer rules and Chase tile mapping are pure code in spend-unlocks.ts.
- Screenshot reading is server-only in src/lib/screenshot.functions.ts (Anthropic API, same ANTHROPIC_API_KEY); the browser shrinks images to JPEG first and AI results only prefill editable fields.
- First-time setup lives in src/routes/_authenticated/setup.tsx. The _authenticated layout sends anyone whose family_members.onboarded_at is null there (strict null, so a missing column never redirects); finish_my_setup() (security definer) marks it done. Admins get the full flow; invited members get a short welcome.
- family_members.card_plan records how a person's card gets added: 'admin' (admin adds it), 'self' (they add it after an invite), 'none' (viewing only). Everyone in a family can add people, invite them and add anyone's cards (migration 0012); only the admin removes people or deletes cards. Renames and card_plan changes go through update_member() so roles and logins can't be edited from the browser. Invite create/share helpers are in src/lib/invites.ts.
- Look: Inter, cool gray page, white cards, navy primary (tokens in src/styles.css). On computers the _authenticated layout shows a navy top bar with tabs and Upload statement; phones keep the bottom tab bar. /credits uses a wide container (max-w-6xl); other pages stay max-w-xl.
- Credits is a table per section (CreditTable): a row per credit, a column per card, green progress cells for Chase credits (click to edit) and Used/On toggles for app credits and perks. LastUpdated shows each card's last upload (stale after 35 days) next to the Upload button. Unused shows neutral gray, not red.
