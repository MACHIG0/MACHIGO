// MachiGo / VillaGo · Registro sin verificación por correo.
// Crea la cuenta ya confirmada (no envía correo) con la clave de servicio, con su cédula de identidad.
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

// "v 12.345.678" / "12345678" / "E-1234567" -> "V-12345678" (igual que private.norm_cedula)
function normCedula(p: string): string | null {
  let s = p.toUpperCase().replace(/[\s.\-]/g, ''), l = 'V';
  if (/^[VE]/.test(s)) { l = s[0]; s = s.slice(1); }
  s = s.replace(/^0+/, '');
  return /^[0-9]{6,9}$/.test(s) ? `${l}-${s}` : null;
}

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
  const cedula = normCedula(String(b.cedula ?? ''));
  if (!cedula) return fail('Escribe tu cédula de identidad, por ejemplo V-12345678.');
  const { data: dup } = await db.from('identity_docs').select('user_id').eq('cedula', cedula).maybeSingle();
  if (dup) return fail('Esa cédula ya está registrada en otra cuenta. Si es tuya, entra con tu correo o escríbele al administrador.', 409);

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
  const id = data.user!.id;
  const { error: e2 } = await db.from('identity_docs').insert({ user_id: id, cedula });
  if (e2) {
    await db.auth.admin.deleteUser(id);
    if (/duplicate|unique/i.test(e2.message)) return fail('Esa cédula ya está registrada en otra cuenta.', 409);
    console.error('identity_docs', e2.message);
    return fail('No se pudo crear la cuenta. Intenta de nuevo.', 500);
  }
  return json({ ok: true, id });
});
