// MachiGo / VillaGo · Registro sin verificación por correo.
// Crea la cuenta ya confirmada (no envía correo) con la clave de servicio.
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
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fail = (msg: string, status = 400) => json({ error: msg }, status);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail('Método no permitido.', 405);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return fail('Datos inválidos.'); }
  const email = String(b.email ?? '').trim().toLowerCase();
  const password = String(b.password ?? '');
  const full_name = String(b.full_name ?? '').trim().slice(0, 80);
  const phone = String(b.phone ?? '').trim().slice(0, 20);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) return fail('Escribe un correo válido.');
  if (password.length < 6 || password.length > 72) return fail('La contraseña debe tener al menos 6 caracteres.');
  if (full_name.length < 2) return fail('Escribe tu nombre.');

  // Freno simple contra abusos: máximo 30 cuentas nuevas por minuto en total.
  const { data: n } = await db.rpc('signup_recent_count');
  if (typeof n === 'number' && n >= 30) return fail('Hay muchos registros en este momento. Intenta en un minuto.', 429);

  const { data, error } = await db.auth.admin.createUser({
    email, password, email_confirm: true,
    user_metadata: { full_name, phone },
  });
  if (error) {
    if (/already|registered|exists/i.test(error.message)) return fail('Ese correo ya está registrado. Entra con tu contraseña o usa "¿Olvidaste tu contraseña?".', 409);
    console.error('createUser', error.message);
    return fail('No se pudo crear la cuenta. Intenta de nuevo.', 500);
  }
  return json({ ok: true, id: data.user?.id });
});
