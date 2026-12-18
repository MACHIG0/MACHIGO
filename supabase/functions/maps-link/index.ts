// MachiGo · Saca las coordenadas de un enlace de Google Maps (incluye los enlaces cortos maps.app.goo.gl).
const H = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const ok = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: H });
const HOSTS = /^(maps\.app\.goo\.gl|goo\.gl|maps\.google\.[a-z.]+|(www\.)?google\.[a-z.]+)$/i;

function coords(s: string): [number, number] | null {
  let t = s; try { t = decodeURIComponent(s); } catch { /* tal cual */ }
  const pats = [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /@(-?\d+\.\d+),(-?\d+\.\d+)/, /[?&](?:q|ll|query|destination|center)=(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/, /\/(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/];
  for (const p of pats) { const m = p.exec(t); if (m) { const a = +m[1], b = +m[2]; if (Math.abs(a) <= 90 && Math.abs(b) <= 180) return [a, b]; } }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: H });
  const { url } = await req.json().catch(() => ({}));
  let u: URL;
  try { u = new URL(String(url || '').trim()); } catch { return ok({ error: 'Ese no es un enlace válido.' }, 400); }
  for (let i = 0; i < 6; i++) {
    if (u.protocol !== 'https:' || !HOSTS.test(u.hostname)) return ok({ error: 'Pega un enlace de Google Maps.' }, 400);
    const c = coords(u.href); if (c) return ok({ lat: c[0], lng: c[1] });
    const r = await fetch(u.href, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0' } });
    const loc = r.headers.get('location');
    if (!loc) {
      const html = r.status === 200 ? (await r.text()).slice(0, 200000) : '';
      const c2 = coords(html); if (c2) return ok({ lat: c2[0], lng: c2[1] });
      break;
    }
    u = new URL(loc, u);
  }
  return ok({ error: 'No encontramos la ubicación en ese enlace. Márcala en el mapa.' }, 404);
});
