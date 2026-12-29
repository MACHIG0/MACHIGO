// MachiGo · Borra los archivos de las historias vencidas o eliminadas. La llama un cron.
// No recibe datos: solo toca historias que ya nadie puede ver, así que llamarla de más no hace daño.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

let KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
if (!KEY) {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}'); KEY = k.default ?? Object.values(k)[0] ?? ''; } catch { /* sin clave */ }
}
const db = createClient(Deno.env.get('SUPABASE_URL')!, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  // Notas de voz que nadie recibió en 48 horas
  const v = await db.rpc('voices_old');
  const V = ((v.data ?? []) as string[]).filter((n) => /^\d+\/[0-9a-f-]{36}\/[0-9a-z]+\.(m4a|webm|ogg)$/.test(n));
  if (V.length) { const q = await db.storage.from('friend-voices').remove(V); if (q.error) console.error(q.error.message); }
  const old = new Date(Date.now() - 3600e3).toISOString();
  const { data, error } = await db.from('business_stories').select('id, path').eq('file_gone', false)
    .or(`expires_at.lt.${old},deleted_at.not.is.null`).order('id').limit(200);
  if (error) { console.error(error.message); return json({ error: 'No se pudo leer.' }, 500); }
  // Solo archivos de historias (carpeta del negocio + "s-"), nunca logos ni productos
  const L = (data ?? []).filter((s) => /^\d+\/s-\d+-\d+\.(jpg|mp4|webm|mov)$/.test(s.path));
  if (!L.length) return json({ ok: true, n: 0, v: V.length });
  const r = await db.storage.from('business-media').remove(L.map((s) => s.path));
  if (r.error) { console.error(r.error.message); return json({ error: 'No se pudo borrar.' }, 500); }
  await db.from('business_stories').update({ file_gone: true }).in('id', L.map((s) => s.id));
  return json({ ok: true, n: L.length, v: V.length });
});
