ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS post_date date,
  ADD COLUMN IF NOT EXISTS tx_type text,
  ADD COLUMN IF NOT EXISTS bucket text,
  ADD COLUMN IF NOT EXISTS confidence text,
  ADD COLUMN IF NOT EXISTS reason text,
  ADD COLUMN IF NOT EXISTS needs_review boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dedupe_key text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS transactions_card_dedupe ON public.transactions(card_id, dedupe_key);

DROP POLICY IF EXISTS "admin write tx" ON public.transactions;
CREATE POLICY "family add tx" ON public.transactions FOR INSERT TO authenticated WITH CHECK (card_family_id(card_id) = my_family_id());
CREATE POLICY "family edit tx" ON public.transactions FOR UPDATE TO authenticated USING (card_family_id(card_id) = my_family_id()) WITH CHECK (card_family_id(card_id) = my_family_id());
CREATE POLICY "admin delete tx" ON public.transactions FOR DELETE TO authenticated USING (card_family_id(card_id) = my_family_id() AND is_family_admin());

CREATE TABLE public.merchant_memory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  merchant_key text NOT NULL,
  bucket text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (family_id, merchant_key)
);
GRANT SELECT, INSERT, UPDATE ON public.merchant_memory TO authenticated;
GRANT ALL ON public.merchant_memory TO service_role;
ALTER TABLE public.merchant_memory ENABLE ROW LEVEL SECURITY;
CREATE POLICY "view memory" ON public.merchant_memory FOR SELECT TO authenticated USING (family_id = my_family_id());
CREATE POLICY "add memory" ON public.merchant_memory FOR INSERT TO authenticated WITH CHECK (family_id = my_family_id());
CREATE POLICY "edit memory" ON public.merchant_memory FOR UPDATE TO authenticated USING (family_id = my_family_id()) WITH CHECK (family_id = my_family_id());

CREATE TABLE public.statements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NOT NULL REFERENCES public.cards(id) ON DELETE CASCADE,
  period_start date NOT NULL,
  period_end date NOT NULL,
  chase_buckets jsonb NOT NULL DEFAULT '{}'::jsonb,
  estimated_buckets jsonb NOT NULL DEFAULT '{}'::jsonb,
  chase_total integer NOT NULL,
  estimated_total integer NOT NULL DEFAULT 0,
  new_balance integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (card_id, period_end)
);
GRANT SELECT, INSERT, UPDATE ON public.statements TO authenticated;
GRANT ALL ON public.statements TO service_role;
ALTER TABLE public.statements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "view statements" ON public.statements FOR SELECT TO authenticated USING (card_family_id(card_id) = my_family_id());
CREATE POLICY "add statements" ON public.statements FOR INSERT TO authenticated WITH CHECK (card_family_id(card_id) = my_family_id());
CREATE POLICY "edit statements" ON public.statements FOR UPDATE TO authenticated USING (card_family_id(card_id) = my_family_id()) WITH CHECK (card_family_id(card_id) = my_family_id());

CREATE TABLE public.hidden_perks (
  card_id uuid NOT NULL REFERENCES public.cards(id) ON DELETE CASCADE,
  credit_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (card_id, credit_key)
);
GRANT SELECT, INSERT, DELETE ON public.hidden_perks TO authenticated;
GRANT ALL ON public.hidden_perks TO service_role;
ALTER TABLE public.hidden_perks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "view hidden" ON public.hidden_perks FOR SELECT TO authenticated USING (card_family_id(card_id) = my_family_id());
CREATE POLICY "add hidden" ON public.hidden_perks FOR INSERT TO authenticated WITH CHECK (card_family_id(card_id) = my_family_id());
CREATE POLICY "remove hidden" ON public.hidden_perks FOR DELETE TO authenticated USING (card_family_id(card_id) = my_family_id());
