alter table public.app_settings drop constraint app_settings_promo_action_check;
alter table public.app_settings add constraint app_settings_promo_action_check check (promo_action = any (array['ruleta','puntos','vitrina','pasajero','url','cerrar','giftcards']));
