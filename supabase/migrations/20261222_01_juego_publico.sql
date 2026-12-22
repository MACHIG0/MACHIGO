alter table public.app_settings add column if not exists game_public boolean not null default false;
comment on column public.app_settings.game_public is 'Juego de prueba visible para todos (false = solo el administrador lo ve)';
