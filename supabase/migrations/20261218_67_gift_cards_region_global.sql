-- Región Global (sirve en cualquier país), p. ej. Roblox
alter table public.gc_products drop constraint gc_products_region_ok;
alter table public.gc_products add constraint gc_products_region_ok check (region in ('USA', 'Venezuela', 'Global'));
