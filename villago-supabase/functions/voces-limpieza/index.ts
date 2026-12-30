// VillaGo · Borra las notas de voz que nadie recibió en 48 horas. La llama un cron.
// No recibe datos: solo toca audios vencidos, así que llamarla de más no hace daño.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

let KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
if (!KEY) {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}'); KEY = k.default ?? Object.values(k)[0] ?? ''; } catch { /* sin clave */ }
}
const db = createClient(Deno.env.get('SUPABASE_URL')!, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  const v = await db.rpc('voices_old');
  if (v.error) { console.error(v.error.message); return json({ error: 'No se pudo leer.' }, 500); }
  const V = ((v.data ?? []) as string[]).filter((n) => /^g?\d+\/[0-9a-f-]{36}\/[0-9a-z]+\.(m4a|webm|ogg)$/.test(n));
  if (V.length) { const q = await db.storage.from('friend-voices').remove(V); if (q.error) { console.error(q.error.message); return json({ error: 'No se pudo borrar.' }, 500); } }
  return json({ ok: true, v: V.length });
});
