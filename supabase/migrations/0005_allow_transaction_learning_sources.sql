ALTER TABLE public.transactions DROP CONSTRAINT transactions_categorized_by_check;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_categorized_by_check CHECK (categorized_by IN ('rule', 'ai', 'manual', 'known', 'memory', 'recon', 'user'));
