// MachiGo · Enlace para cambiar la contraseña (solo el administrador).
// No envía correo ni muestra contraseñas: devuelve un código de un solo uso que la app convierte en enlace.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const URL = Deno.env.get('SUPABASE_URL')!;
let KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
if (!KEY) {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}'); KEY = k.default ?? Object.values(k)[0] ?? ''; } catch { /* sin clave */ }
}
const db = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: u, error: ue } = await db.auth.getUser(token);
  if (ue || !u?.user) return json({ error: 'Debes iniciar sesión.' }, 401);
  const { data: me } = await db.from('profiles').select('role').eq('id', u.user.id).maybeSingle();
  if (me?.role !== 'admin') return json({ error: 'Solo el administrador puede hacer esto.' }, 403);

  let id = '';
  try { id = String((await req.json()).user_id ?? ''); } catch { /* sin cuerpo */ }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'Cuenta no válida.' }, 400);
  const { data: p } = await db.from('profiles').select('role').eq('id', id).maybeSingle();
  if (!p) return json({ error: 'Esa cuenta no existe.' }, 404);
  if (p.role === 'admin') return json({ error: 'No se puede generar un enlace para una cuenta de administrador.' }, 403);
  const { data: t } = await db.auth.admin.getUserById(id);
  if (!t?.user?.email) return json({ error: 'Esa cuenta no tiene correo.' }, 400);

  // Queda registrado quién lo generó y para quién; si no se puede registrar, no se genera.
  const { error: le } = await db.from('password_links').insert({ admin_id: u.user.id, user_id: id });
  if (le) { console.error('password_links', le.message); return json({ error: 'No se pudo generar el enlace. Intenta de nuevo.' }, 500); }
  const { data, error } = await db.auth.admin.generateLink({ type: 'recovery', email: t.user.email });
  if (error || !data?.properties?.hashed_token) { console.error('generateLink', error?.message); return json({ error: 'No se pudo generar el enlace. Intenta de nuevo.' }, 500); }
  return json({ token: data.properties.hashed_token });
});
