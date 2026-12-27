-- Cada quien puede ver qué testimonios propios ya dejó (RLS limita a los suyos).
grant select (order_id, kind, status, author_id) on public.testimonials to authenticated;
