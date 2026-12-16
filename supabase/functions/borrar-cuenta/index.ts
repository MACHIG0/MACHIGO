// MachiGo / VillaGo · Eliminar mi cuenta (requisito de Google Play) y eliminar cuentas desde el admin.
// 1) Con el token del usuario llama a delete_my_account(), o si manda { user_id, reason } a
//    admin_delete_account() (solo el admin; la base de datos lo valida). Ambas borran los datos personales.
// 2) Con la clave de servicio borra sus archivos (documentos y foto) y elimina su acceso (soft delete).
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const URL = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
let KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
if (!KEY) {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}'); KEY = k.default ?? Object.values(k)[0] ?? ''; } catch { /* sin clave */ }
}
const admin = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  const auth = req.headers.get('Authorization') ?? '';
  const token = auth.replace(/^Bearer\s+/i, '');
  const { data: u, error: ue } = await admin.auth.getUser(token);
  if (ue || !u?.user) return json({ error: 'Debes iniciar sesión.' }, 401);
  let body: { user_id?: string; reason?: string } = {};
  try { body = await req.json(); } catch { /* sin cuerpo: borrar mi cuenta */ }
  const target = typeof body.user_id === 'string' && /^[0-9a-f-]{36}$/i.test(body.user_id) ? body.user_id : null;
  const uid = target ?? u.user.id;

  const user = createClient(URL, ANON || KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = target
    ? await user.rpc('admin_delete_account', { p_user: target, p_reason: String(body.reason ?? '') })
    : await user.rpc('delete_my_account');
  if (error) return json({ error: error.message }, 400);

  const files: string[] = (data?.files ?? []).filter((f: string) => typeof f === 'string' && f);
  const docs = files.filter(f => !f.startsWith('avatars:') && f.startsWith(uid + '/'));
  const avatars = files.filter(f => f.startsWith('avatars:')).map(f => f.slice(8)).filter(Boolean);
  if (docs.length) await admin.storage.from('driver-docs').remove(docs);
  if (avatars.length) await admin.storage.from('avatars').remove(avatars);

  const { error: de } = await admin.auth.admin.deleteUser(uid, true);
  if (de) return json({ error: target ? 'Los datos se borraron, pero no pudimos cerrar el acceso de esa cuenta. Intenta de nuevo.' : 'Tus datos se borraron, pero no pudimos cerrar el acceso. Intenta de nuevo.' }, 500);
  return json({ ok: true });
});
