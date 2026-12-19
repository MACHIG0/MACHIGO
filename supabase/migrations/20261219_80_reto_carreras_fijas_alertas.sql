-- Reto MachiGo: límites pensados para las carreras fijas + aviso al admin de cuentas sospechosas.
-- Antes: 2 al día con la misma persona; conductor máx. 8 con el mismo pasajero; pasajero máx. 3 al día.
-- Ahora: 4 al día con la misma persona (ida y vuelta dos veces), sin tope total con un mismo pasajero;
--        pasajero máx. 6 al día. El GPS, el 1 km, los cupones y las cuentas duplicadas se siguen revisando.

create or replace function private.reto_scored(p_kind text)
returns table (uid uuid, other uuid, trip_id bigint, completed_at timestamptz, dest_label text, km numeric, estado text, motivo text)
language sql stable security definer set search_path = '' as $$
  with s as (select * from public.app_settings where id = 1),
  b as (select case when p_kind = 'conductor' then r.driver_id else r.passenger_id end uid,
               case when p_kind = 'conductor' then r.passenger_id else r.driver_id end other, r.*
        from s, private.reto_trips(s.reto_start, s.reto_start + make_interval(days => case when p_kind = 'conductor' then s.reto_driver_days else s.reto_pass_days end)) r
        where s.reto_start is not null),
  c1 as (select b.*, (b.estado = 'valido' and row_number() over (partition by b.uid, b.other, b.day, b.estado = 'valido' order by b.completed_at, b.trip_id) <= 4) ok1 from b),
  c2 as (select c1.*, (c1.ok1 and (p_kind = 'conductor' or row_number() over (partition by c1.uid, c1.day, c1.ok1 order by c1.completed_at, c1.trip_id) <= 6)) ok2 from c1)
  select uid, other, trip_id, completed_at, dest_label, km,
    case when estado <> 'valido' then estado when ok2 then 'valido' else 'no' end,
    case when estado <> 'valido' or ok2 then motivo
         when not ok1 then 'Ya contaron 4 viajes ese día con la misma persona'
         else 'Ya contaron 6 viajes ese día' end
  from c2;
$$;

-- Avisos ya enviados (para no repetir el mismo aviso).
create table public.reto_alerts (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('conductor', 'pasajero')),
  flag text not null,
  at timestamptz not null default now(),
  primary key (user_id, kind, flag)
);
alter table public.reto_alerts enable row level security;
revoke all on public.reto_alerts from anon, authenticated;

-- Señales para revisar (no descalifican solas: el admin decide en la pestaña 🏆 Reto).
create or replace function private.reto_flags(p_kind text)
returns table (uid uuid, flag text, txt text)
language sql stable security definer set search_path = '' as $$
  with sc as (select * from private.reto_scored(p_kind) where estado in ('valido', 'revision')),
  a as (select sc.uid, count(*) filter (where estado = 'valido') n, count(*) filter (where estado = 'revision') rev,
               count(*) filter (where estado = 'valido' and km < 1.5) cortos
        from sc group by sc.uid),
  top as (select z.uid, max(z.c) c from (select sc.uid, sc.other, count(*) c from sc where estado = 'valido' group by 1, 2) z group by z.uid),
  nue as (select sc.uid, count(distinct sc.other) c from sc join public.profiles p on p.id = sc.other, public.app_settings s
          where s.id = 1 and sc.estado = 'valido' and p.created_at >= s.reto_start group by sc.uid),
  f as (
    select a.uid, 'una_persona' flag, round(100.0 * t.c / a.n) || '% de sus viajes con la misma persona' txt
      from a join top t on t.uid = a.uid where a.n >= 15 and t.c >= 0.6 * a.n
    union all select a.uid, 'cortos', a.cortos || ' de ' || a.n || ' viajes de menos de 1,5 km'
      from a where a.n >= 15 and a.cortos >= 0.7 * a.n
    union all select n.uid, 'nuevas', n.c || ' cuentas nuevas creadas durante el reto'
      from nue n where n.c >= 5
    union all select a.uid, 'gps', a.rev || ' viajes sin confirmar por GPS'
      from a where a.rev >= 5)
  select f.uid, f.flag, f.txt from f where not exists (select 1 from public.reto_dq d where d.user_id = f.uid);
$$;

-- Cada hora (de 8 a. m. a 8 p. m.): si aparece una señal nueva, avisa a los administradores.
create or replace function private.reto_alert_check() returns void language plpgsql security definer set search_path = '' as $$
declare v_h int := extract(hour from now() at time zone 'America/Caracas'); r record; v_lines text[] := '{}'; v_n int := 0; adm record;
begin
  if not private.reto_live() or v_h < 8 or v_h > 20 then return; end if;
  for r in
    select f.uid, k.kind, f.flag, f.txt
    from (values ('conductor'), ('pasajero')) k(kind), lateral private.reto_flags(k.kind) f
    where not exists (select 1 from public.reto_alerts x where x.user_id = f.uid and x.kind = k.kind and x.flag = f.flag)
  loop
    insert into public.reto_alerts (user_id, kind, flag) values (r.uid, r.kind, r.flag) on conflict do nothing;
    v_n := v_n + 1;
    if v_n <= 3 then v_lines := v_lines || (private.short_name(r.uid) || ' (' || r.kind || '): ' || r.txt); end if;
  end loop;
  if v_n = 0 then return; end if;
  for adm in select id from public.profiles where role = 'admin' loop
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', adm.id, 'url', './?v=a', 'tag', 'reto-alerta',
      'title', '🚩 Reto MachiGo: ' || v_n || case when v_n = 1 then ' señal para revisar' else ' señales para revisar' end,
      'body', array_to_string(v_lines, ' · ') || case when v_n > 3 then ' · y ' || (v_n - 3) || ' más' else '' end || '. Revísalo en la pestaña 🏆 Reto.'));
  end loop;
end;
$$;

select cron.schedule('reto-alertas', '7 * * * *', 'select private.reto_alert_check()');
