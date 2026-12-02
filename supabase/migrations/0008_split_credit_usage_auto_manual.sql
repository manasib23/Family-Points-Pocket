ALTER TABLE public.credit_usage ADD COLUMN auto_amount numeric NOT NULL DEFAULT 0;
ALTER TABLE public.credit_usage ADD COLUMN manual_amount numeric;
UPDATE public.credit_usage SET manual_amount = amount_used WHERE amount_used <> 0;
COMMENT ON COLUMN public.credit_usage.amount_used IS 'DEPRECATED: mirror of coalesce(manual_amount, auto_amount); read manual_amount/auto_amount instead';
