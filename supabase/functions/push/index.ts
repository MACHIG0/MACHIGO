// MachiGo · Envía notificaciones push.
// La llama la base de datos (trigger) con una clave secreta; nadie más puede usarla.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import webpush from 'npm:web-push@3.6.7';

const URL = Deno.env.get('SUPABASE_URL')!;
let KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
if (!KEY) {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}'); KEY = k.default ?? Object.values(k)[0] ?? ''; } catch { /* sin clave */ }
}
const db = createClient(URL, KEY, { auth: { persistSession: false } });

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
const VEH: Record<string, string> = { moto: 'moto', carro: 'carro' };
const KIND: Record<string, string> = { comida: 'comida', ropa: 'ropa', paquete: 'un paquete', documentos: 'documentos', otro: 'un pedido' };
const money = (n: number) => '$' + Number(n || 0).toFixed(2);
const km = (n: number) => Number(n || 0).toFixed(1).replace('.', ',') + ' km';

type Sub = { id: number; endpoint: string; p256dh: string; auth: string };

async function send(subs: Sub[], msg: Record<string, unknown>, ttl = 300) {
  const dead: number[] = [];
  const res = await Promise.allSettled(subs.map(s =>
    webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: ttl, urgency: 'high' })
      .catch((e: { statusCode?: number }) => { if (e.statusCode === 404 || e.statusCode === 410) dead.push(s.id); throw e; })));
  if (dead.length) await db.from('push_subscriptions').delete().in('id', dead);
  return { sent: res.filter(r => r.status === 'fulfilled').length, failed: res.filter(r => r.status === 'rejected').length, removed: dead.length };
}

async function notifyAdmins(t: Record<string, any>, env: boolean) {
  const { data: admins } = await db.from('profiles').select('id').eq('role', 'admin');
  const ids = (admins ?? []).map(a => a.id);
  if (!ids.length) return { sent: 0 };
  const [{ data: subs }, { data: ppl }, { data: d }] = await Promise.all([
    db.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', ids),
    db.from('profiles').select('id, full_name').in('id', [t.driver_id, t.passenger_id]),
    db.from('drivers').select('plate').eq('id', t.driver_id).single()
  ]);
  const nm = (id: string, fb: string) => (ppl ?? []).find(p => p.id === id)?.full_name || fb;
  const first = (s: string) => s.trim().split(/\s+/)[0];
  const route = [t.origin_label, t.dest_label].filter(Boolean).join(' → ');
  return send(subs ?? [], {
    title: `✅ ${first(nm(t.driver_id, 'Un conductor'))}${d?.plate ? ' (' + d.plate + ')' : ''} aceptó ${env ? 'un envío' : 'un viaje'}`,
    body: `${nm(t.passenger_id, 'Cliente')} · ${VEH[t.vehicle_type] ?? ''} · ${km(t.distance_km)} · ${money(t.total)}${route ? ' · ' + route : ''}`,
    tag: 'adm-' + t.id, url: './?v=a', kind: 'status'
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const { data: cfg } = await db.from('push_config').select('*').eq('id', 1).single();
  if (!cfg) return json({ error: 'config' }, 500);
  if (req.headers.get('x-hook-secret') !== cfg.hook_secret) return json({ error: 'forbidden' }, 403);
  const body = await req.json().catch(() => ({}));

  // Crear las claves VAPID una sola vez
  if (body.action === 'init') {
    if (cfg.vapid_private) return json({ ok: true, created: false });
    const k = webpush.generateVAPIDKeys();
    await db.from('push_config').update({ vapid_public: k.publicKey, vapid_private: k.privateKey }).eq('id', 1);
    return json({ ok: true, created: true });
  }
  if (!cfg.vapid_private) return json({ error: 'sin claves' }, 500);
  webpush.setVapidDetails('https://machig0.github.io/MACHIGO/', cfg.vapid_public, cfg.vapid_private);

  // Gift cards
  if (body.event === 'gc_new' || body.event === 'gc_status') {
    const { data: o } = await db.from('gc_orders').select('id, ref, user_id, brand, label, amount_bs, method, status').eq('id', body.gc).single();
    if (!o) return json({ error: 'gift card' }, 404);
    const bsTxt = 'Bs ' + Number(o.amount_bs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (body.event === 'gc_new') {
      if (o.status !== 'pendiente') return json({ ok: true, skipped: 'estado' });
      const { data: admins } = await db.from('profiles').select('id').eq('role', 'admin');
      const ids = (admins ?? []).map(a => a.id);
      if (!ids.length) return json({ ok: true, sent: 0 });
      const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', ids);
      return json(await send(subs ?? [], {
        title: `🎁 Gift card por entregar · ${o.ref}`,
        body: `${o.brand} ${o.label} · ${bsTxt} por ${o.method === 'zelle' ? 'Zelle' : 'Pago Móvil'}. Verifica el pago, compra en Binance y pega el código.`,
        tag: 'gc-' + o.id, url: './?v=agc', kind: 'new_trip'
      }, 3600));
    }
    const text: Record<string, [string, string]> = {
      entregado: [`🎁 ¡Tu gift card ${o.brand} llegó!`, `${o.label} · Abre MachiGo para ver tu código. No lo compartas con nadie.`],
      rechazado: [`Tu pedido ${o.ref} no se pudo completar`, 'Abre MachiGo para ver el motivo.']
    };
    const m = text[o.status];
    if (!m) return json({ ok: true, skipped: 'sin mensaje' });
    const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', o.user_id);
    return json(await send(subs ?? [], { title: m[0], body: m[1], tag: 'gc-' + o.id, url: './?v=gc', kind: 'status' }, 86400));
  }

  // Actividad de conductores (avisos, bajas y «¡Conéctate hoy!»): el texto lo arma la base de datos
  if (body.event === 'drv_activity') {
    if (!body.user || !body.title) return json({ error: 'datos' }, 400);
    const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', body.user);
    return json(await send(subs ?? [], { title: String(body.title).slice(0, 120), body: String(body.body ?? '').slice(0, 300), tag: String(body.tag ?? 'act'), url: ['./?v=a', './?v=g', './?v=p', './?v=biz', './?v=t', './?v=am'].includes(body.url) ? body.url : './?v=d', kind: 'status' }, Math.min(43200, Math.max(60, Number(body.ttl) || 43200))));
  }

  // Pedidos de la Vitrina
  if (['order_new', 'order_status', 'order_late', 'order_paid', 'order_pay', 'order_ready'].includes(body.event)) {
    const { data: o } = await db.from('orders').select('*, businesses(name, owner_id)').eq('id', body.order).single();
    if (!o) return json({ error: 'pedido' }, 404);
    const b = o.businesses as unknown as { name: string; owner_id: string | null } | null;
    const subsOf = async (ids: string[]) => ids.length ? ((await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', ids)).data ?? []) : [];
    const adminIds = async () => ((await db.from('profiles').select('id').eq('role', 'admin')).data ?? []).map(a => a.id).filter(id => id !== b?.owner_id);
    const what = `${o.customer_name ?? 'Un cliente'} · ${o.items_count} producto${o.items_count === 1 ? '' : 's'} · ${money(o.subtotal)} · ${o.fulfillment === 'delivery' ? 'Delivery' : 'Retira en tienda'}`;
    if (body.event === 'order_new') {
      if (o.status !== 'nuevo') return json({ ok: true, skipped: 'estado' });
      const [own, adm] = await Promise.all([
        b?.owner_id ? send(await subsOf([b.owner_id]), { title: o.fulfillment === 'delivery' ? `🛍️ Pedido nuevo #${o.id} · conductor asegurado` : `🛍️ Pedido nuevo #${o.id}`, body: what, tag: 'order-' + o.id, url: './?v=biz', kind: 'status' }) : null,
        send(await subsOf(await adminIds()), { title: `🛍️ Pedido en ${b?.name ?? 'una tienda'} · #${o.id}`, body: what, tag: 'adm-order-' + o.id, url: './?v=a', kind: 'status' })
      ]);
      return json({ owner: own, admin: adm });
    }
    if (body.event === 'order_late') {
      if (!['nuevo', 'aceptado'].includes(o.status)) return json({ ok: true, skipped: 'estado' });
      const nuevo = o.status === 'nuevo';
      const [own, adm] = await Promise.all([
        b?.owner_id ? send(await subsOf([b.owner_id]), nuevo
          ? { title: `⏰ El pedido #${o.id} espera por ti`, body: `${o.customer_name ?? 'Un cliente'} pidió hace 15 minutos. Toca para aceptarlo.`, tag: 'order-' + o.id, url: './?v=biz', kind: 'new_trip' }
          : { title: `⏰ ¿Ya está listo el pedido #${o.id}?`, body: o.fulfillment === 'delivery' ? 'Márcalo como listo para que el conductor pase a buscarlo.' : 'Márcalo como listo para avisarle al cliente.', tag: 'order-' + o.id, url: './?v=biz', kind: 'new_trip' }, 1800) : null,
        send(await subsOf(await adminIds()), { title: `⚠️ Pedido atrasado en ${b?.name ?? 'una tienda'} · #${o.id}`, body: `${nuevo ? 'Lleva 15 min sin aceptar' : 'Lleva 15 min sin estar listo'} · ${what}`, tag: 'adm-order-' + o.id, url: './?v=a', kind: 'status' }, 1800)
      ]);
      return json({ owner: own, admin: adm });
    }
    if (body.event === 'order_ready') {
      if (o.status !== 'listo' || !o.trip_id) return json({ ok: true, skipped: 'estado' });
      const { data: tr } = await db.from('trips').select('driver_id, status').eq('id', o.trip_id).single();
      if (!tr?.driver_id || !['aceptado', 'llego'].includes(tr.status)) return json({ ok: true, skipped: 'sin conductor' });
      return json(await send(await subsOf([tr.driver_id]), {
        title: `📦 El pedido #${o.id} ya está listo`,
        body: `Ve a ${b?.name ?? 'la tienda'} a recogerlo y llévaselo a ${o.customer_name ?? 'el cliente'}.`,
        tag: 'ready-' + o.id, url: './?v=d', kind: 'new_trip'
      }, 3600));
    }
    if (body.event === 'order_paid') {
      if (o.pay_status !== 'reportado' || !b?.owner_id) return json({ ok: true, skipped: 'estado' });
      return json(await send(await subsOf([b.owner_id]), {
        title: `💸 Te pagaron el pedido #${o.id}`,
        body: `${o.customer_name ?? 'El cliente'} dice que pagó ${money(o.subtotal)} por ${o.pay_method === 'zelle' ? 'Zelle' : 'Pago Móvil'}${o.pay_ref ? ' · Ref ' + o.pay_ref : ''}. Revisa tu banco y confírmalo.`,
        tag: 'pay-' + o.id, url: './?v=biz', kind: 'new_trip'
      }, 3600));
    }
    if (body.event === 'order_pay') {
      const ok = o.pay_status === 'confirmado';
      if (!ok && o.pay_status !== 'rechazado') return json({ ok: true, skipped: 'estado' });
      return json(await send(await subsOf([o.customer_id]), ok
        ? { title: `✅ ${b?.name ?? 'El negocio'} recibió tu pago`, body: `Pedido #${o.id}. ¡Gracias!`, tag: 'pay-' + o.id, url: './?v=orders', kind: 'status' }
        : { title: `❌ ${b?.name ?? 'El negocio'} no encontró tu pago`, body: `${o.pay_note ?? 'Revisa la captura.'} Abre MachiGo para enviarlo otra vez.`, tag: 'pay-' + o.id, url: './?v=orders', kind: 'status' }, 3600));
    }
    const name = b?.name ?? 'El negocio';
    const text: Record<string, [string, string]> = {
      aceptado: [`${name} aceptó tu pedido`, 'Lo están preparando.'],
      rechazado: [`${name} no pudo tomar tu pedido`, o.reject_reason ?? 'Abre MachiGo para ver los detalles.'],
      listo: o.fulfillment === 'retiro' ? [`Tu pedido está listo`, `Ya puedes retirarlo en ${name}.`] : [`Tu pedido está listo`, `Tu conductor va a buscarlo a ${name}.`],
      entregado: o.fulfillment === 'retiro' ? [`Pedido entregado`, `¿Qué tal ${name}? Califícalo en MachiGo.`] : [`¡Tu pedido llegó!`, `¿Qué tal ${name}? Califícalo en MachiGo.`]
    };
    const m = text[o.status];
    if (!m || !m[0]) return json({ ok: true, skipped: 'sin mensaje' });
    const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', o.customer_id);
    return json(await send(subs ?? [], { title: m[0], body: m[1], tag: 'order-' + o.id, url: './?v=orders', kind: 'status' }));
  }

  const { data: t } = await db.from('trips').select('*').eq('id', body.trip).single();
  if (!t) return json({ error: 'viaje' }, 404);
  const env = t.service === 'envio';

  // Nadie ha tomado el viaje en 3 minutos: aviso al equipo (admin y ayudantes) y al pasajero
  if (body.event === 'stuck') {
    if (t.status !== 'buscando') return json({ ok: true, skipped: 'estado' });
    const tz = t.zone ?? 'mq';
    const [{ data: team }, { data: on }] = await Promise.all([
      db.from('profiles').select('id').or('role.eq.admin,staff.eq.true'),
      db.from('drivers').select('id, zone').eq('status', 'aprobado').eq('online', true).eq('vehicle_type', t.vehicle_type)
    ]);
    const nOn = (on ?? []).filter(d => (d.zone ?? 'mq') === tz).length;
    const zn = tz === 'sj' ? 'San José · Las Piedras · Calle Larga · Los Chichíes' : 'Machiques';
    const tIds = (team ?? []).map(x => x.id).filter(id => id !== t.passenger_id);
    const [{ data: ts }, { data: ps }] = await Promise.all([
      db.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', tIds.length ? tIds : ['00000000-0000-0000-0000-000000000000']),
      db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', t.passenger_id)
    ]);
    const a = await send(ts ?? [], {
      title: `⚠️ ${env ? 'Envío' : 'Viaje'} #${t.id} sin conductor (3 min)`,
      body: `${VEH[t.vehicle_type]} · ${zn} · ${nOn} ${nOn === 1 ? 'conductor conectado' : 'conductores conectados'} en la zona${t.origin_label ? ' · ' + t.origin_label : ''}`,
      tag: 'stuck-' + t.id, url: './?v=a', kind: 'status'
    });
    const b = await send(ps ?? [], {
      title: '🔎 Seguimos buscando tu conductor',
      body: 'Ya les avisamos otra vez a los conductores de tu zona. Deja la app abierta: te avisamos apenas alguien acepte.',
      tag: 'trip-' + t.id, url: './?v=p', kind: 'status'
    });
    return json({ team: a, passenger: b, online: nOn });
  }

  if (body.event === 'new_trip') {
    if (t.status !== 'buscando') return json({ ok: true, skipped: 'estado' });
    // Si el pasajero eligió a un conductor (QR o lista de cercanos), solo se le avisa a él (aunque esté desconectado)
    const q = db.from('drivers').select('id, zone').eq('status', 'aprobado').eq('vehicle_type', t.vehicle_type).neq('id', t.passenger_id);
    // Claxon (cada minuto mientras sigue esperando): a todos los conductores libres; de noche (10 pm a 6 am) solo a los conectados
    const hr = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Caracas', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
    const all = body.again && !t.requested_driver && hr >= 6 && hr < 22;
    const { data: drivers } = await (t.requested_driver ? q.eq('id', t.requested_driver) : all ? q : q.eq('online', true));
    // Zonas: solo los conductores que están en la zona donde recogen al pasajero (Machiques o San José · Las Piedras · Calle Larga · Los Chichíes)
    const tz = t.zone ?? 'mq';
    let ids = (drivers ?? []).filter(d => t.requested_driver || (d.zone ?? 'mq') === tz).map(d => d.id);
    if (body.again && ids.length) {
      const { data: busy } = await db.from('trips').select('driver_id').in('status', ['aceptado', 'llego', 'en_viaje']).in('driver_id', ids);
      const b = new Set((busy ?? []).map(x => x.driver_id)); ids = ids.filter(id => !b.has(id));
    }
    if (!ids.length) return json({ ok: true, sent: 0 });
    const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', ids);
    const gain = Number(t.total) - Number(t.commission);
    if (body.again) {
      const mins = Math.max(1, Math.round((Date.now() - new Date(t.created_at).getTime()) / 60000));
      return json(await send(subs ?? [], {
        title: env ? '📯 ¡Un envío sigue esperando conductor!' : '📯 ¡Un pasajero sigue esperando!',
        body: `${t.big_load ? '👥 Pedido grande: lleva a alguien que te ayude · ' : ''}Lleva ${mins} min esperando · ${VEH[t.vehicle_type]} · ${km(t.distance_km)} · Ganas ${money(gain)}${t.origin_label ? ' · ' + t.origin_label : ''}`,
        tag: 'trip-' + t.id, url: './?v=d', kind: 'new_trip', horn: true
      }, 60));
    }
    return json(await send(subs ?? [], {
      title: t.requested_driver ? (t.requested_until ? '🎯 Un pasajero te eligió: acepta en 1 minuto' : '🎯 Un pasajero te eligió por tu QR') : env ? `Nuevo envío en ${VEH[t.vehicle_type]}: ${KIND[t.pkg_kind] ?? 'pedido'}` : `Nuevo viaje en ${VEH[t.vehicle_type]}`,
      body: `${t.big_load ? '👥 Pedido grande: lleva a alguien que te ayude a cargarlo · ' : ''}${km(t.distance_km)} · Ganas ${money(gain)}${t.origin_label ? ' · ' + t.origin_label : ''}`,
      tag: 'trip-' + t.id, url: './?v=d', kind: 'new_trip'
    }));
  }

  if (body.event === 'honk') {
    if (t.status !== 'llego') return json({ ok: true, skipped: 'estado' });
    const { data: h } = await db.from('trip_honks').select('sound_id, honk_sounds(name, emoji)').eq('id', body.honk).eq('trip_id', t.id).single();
    if (!h) return json({ ok: true, skipped: 'ruido' });
    const s = h.honk_sounds as unknown as { name: string; emoji: string } | null;
    const { data: p } = await db.from('profiles').select('full_name').eq('id', t.driver_id).single();
    const who = (p?.full_name ?? '').split(' ')[0] || 'Tu conductor';
    const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', t.passenger_id);
    return json(await send(subs ?? [], {
      title: `${s?.emoji ?? '🔔'} ${who} te está llamando`,
      body: `${s?.name ?? 'Sonido'} · ${env ? 'Está afuera esperando el pedido.' : 'Está afuera esperándote.'}`,
      tag: 'honk-' + t.id, url: './?v=p', kind: 'status'
    }));
  }

  if (body.event === 'msg') {
    if (!['aceptado', 'llego', 'en_viaje'].includes(t.status)) return json({ ok: true, skipped: 'estado' });
    const { data: m } = await db.from('trip_messages').select('sender, body').eq('id', body.msg).eq('trip_id', t.id).single();
    if (!m) return json({ ok: true, skipped: 'mensaje' });
    const toDriver = m.sender === t.passenger_id, to = toDriver ? t.driver_id : t.passenger_id;
    if (!to) return json({ ok: true, skipped: 'sin destino' });
    const { data: p } = await db.from('profiles').select('full_name').eq('id', m.sender).single();
    const who = (p?.full_name ?? '').split(' ')[0] || (toDriver ? 'El pasajero' : 'Tu conductor');
    const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', to);
    return json(await send(subs ?? [], {
      title: `💬 ${who}`, body: String(m.body).slice(0, 140),
      tag: 'chat-' + t.id, url: toDriver ? './?v=d&chat=1' : './?v=p&chat=1', kind: 'status'
    }));
  }

  if (body.event === 'status') {
    if (t.status === 'cancelado' && (t.cancelled_by === 'pasajero' || t.cancelled_by === 'negocio')) {
      // Avisar al conductor que ya había aceptado
      if (!t.driver_id) return json({ ok: true, skipped: 'propio' });
      const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', t.driver_id);
      return json(await send(subs ?? [], {
        title: t.cancelled_by === 'negocio' ? '❌ La tienda canceló el pedido' : env ? '❌ El cliente canceló el envío' : '❌ El pasajero canceló el viaje',
        body: 'Ya no tienes que ir. Quedas libre para otras solicitudes.', tag: 'trip-' + t.id, url: './?v=d', kind: 'status'
      }));
    }
    const vit = env && String(t.pkg_desc ?? '').startsWith('Pedido #');
    const text: Record<string, [string, string]> = vit ? {
      aceptado: ['✅ Delivery asegurado', 'Un conductor aceptó llevar tu pedido. Ya puedes pagarle a la tienda.'],
      llego: ['Tu conductor llegó a la tienda', 'Está esperando tu pedido.'],
      en_viaje: ['Tu pedido va en camino', 'Pronto llega a tu casa.'],
      cancelado: ['Tu conductor canceló', `Abre MachiGo para buscar otro.`]
    } : env ? {
      aceptado: ['Un repartidor aceptó tu envío', 'Va a recoger tu pedido.'],
      llego: ['El repartidor llegó a recoger', 'Entrégale el pedido o espera que lo compre.'],
      en_viaje: ['Tu envío va en camino', 'Pronto llega a su destino.'],
      cancelado: ['Tu envío fue cancelado', 'Abre MachiGo para pedir de nuevo.']
    } : {
      aceptado: ['¡Un conductor aceptó tu viaje!', 'Va en camino a buscarte.'],
      llego: ['¡Tu conductor llegó!', 'Sal a encontrarte con él.'],
      cancelado: ['Tu viaje fue cancelado', 'Abre MachiGo para pedir de nuevo.']
    };
    const m = text[t.status];
    if (!m) return json({ ok: true, skipped: 'sin mensaje' });
    const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', t.passenger_id);
    // Avisar también a los administradores cada vez que un conductor acepta
    const [r, a] = await Promise.all([
      send(subs ?? [], { title: m[0], body: m[1], tag: 'mytrip-' + t.id, url: vit ? './?v=orders' : './?v=p', kind: 'status' }),
      t.status === 'aceptado' && t.driver_id ? notifyAdmins(t, env) : Promise.resolve(null)
    ]);
    return json(a ? { ...r, admin: a } : r);
  }
  return json({ error: 'evento' }, 400);
});
