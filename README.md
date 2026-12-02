# Family Points Pocket

Turns a family's Chase Sapphire credit card activity into estimated Ultimate Rewards points balances and tracks which card credits are still unused. Built for Booth AI Essentials; originally prototyped in Lovable.

**Stack:** TanStack Start (React) · Supabase (database + logins) · Anthropic API (sorts purchases into points categories) · Vercel (hosting)

## How changes go live
1. Code changes are pushed to this GitHub repo.
2. Vercel sees the push and redeploys the site automatically (about a minute).
3. Database changes are the exception: paste new SQL from `supabase/migrations/` into Supabase → SQL Editor.

## One-time setup
1. **Supabase**: create a free project, open SQL Editor → New query, paste all of `supabase/setup.sql`, click Run.
2. **Anthropic**: create an API key at console.anthropic.com and add a little credit.
3. **Vercel**: import this repo, then add these environment variables (Project → Settings → Environment Variables):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `ANTHROPIC_API_KEY`
4. **Supabase → Authentication → URL Configuration**: set Site URL to your Vercel URL and add `https://YOUR-APP.vercel.app/**` to Redirect URLs.
5. The first person to sign up becomes the family admin.

## Local development (optional)
```sh
bun install
cp .env.example .env   # fill in real values
bun run dev
bun run test
```
