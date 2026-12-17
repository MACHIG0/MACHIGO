-- Ayudantes: también agregan y quitan lugares populares (pestaña Lugares).
drop policy if exists places_delete on public.places;
drop policy if exists places_insert on public.places;
drop policy if exists places_select on public.places;
drop policy if exists places_update on public.places;
create policy places_select on public.places for select using (active or (select private.is_staff()));
create policy places_insert on public.places for insert to authenticated with check ((select private.is_staff()));
create policy places_update on public.places for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
create policy places_delete on public.places for delete to authenticated using ((select private.is_staff()));
