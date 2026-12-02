CREATE TABLE public.credit_label_memory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  label_key text NOT NULL,
  credit_key text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (family_id, label_key)
);
GRANT SELECT, INSERT, UPDATE ON public.credit_label_memory TO authenticated;
GRANT ALL ON public.credit_label_memory TO service_role;
ALTER TABLE public.credit_label_memory ENABLE ROW LEVEL SECURITY;
CREATE POLICY "view label memory" ON public.credit_label_memory FOR SELECT TO authenticated USING (family_id = public.my_family_id());
CREATE POLICY "add label memory" ON public.credit_label_memory FOR INSERT TO authenticated WITH CHECK (family_id = public.my_family_id());
CREATE POLICY "edit label memory" ON public.credit_label_memory FOR UPDATE TO authenticated USING (family_id = public.my_family_id()) WITH CHECK (family_id = public.my_family_id());
