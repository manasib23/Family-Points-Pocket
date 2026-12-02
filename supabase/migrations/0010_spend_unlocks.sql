CREATE TABLE public.spend_unlocks (
  card_id uuid NOT NULL REFERENCES public.cards(id) ON DELETE CASCADE,
  year integer NOT NULL CHECK (year BETWEEN 2000 AND 9999),
  unlocked_on date,
  source text NOT NULL CHECK (source IN ('calculated', 'user')),
  PRIMARY KEY (card_id, year)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.spend_unlocks TO authenticated;
GRANT ALL ON public.spend_unlocks TO service_role;
ALTER TABLE public.spend_unlocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "family view unlocks" ON public.spend_unlocks FOR SELECT TO authenticated USING (public.card_family_id(card_id) = (select public.my_family_id()));
CREATE POLICY "family add unlocks" ON public.spend_unlocks FOR INSERT TO authenticated WITH CHECK (public.card_family_id(card_id) = (select public.my_family_id()));
CREATE POLICY "family edit unlocks" ON public.spend_unlocks FOR UPDATE TO authenticated USING (public.card_family_id(card_id) = (select public.my_family_id())) WITH CHECK (public.card_family_id(card_id) = (select public.my_family_id()));
CREATE POLICY "family remove unlocks" ON public.spend_unlocks FOR DELETE TO authenticated USING (public.card_family_id(card_id) = (select public.my_family_id()));
