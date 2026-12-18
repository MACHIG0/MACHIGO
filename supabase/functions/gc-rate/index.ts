// gc-rate: trae la tasa USDT/VES de Binance P2P (anuncios de compra) y la guarda para las gift cards.
// Cualquiera con sesión puede llamarla, pero solo consulta a Binance si la tasa guardada tiene más de 15 minutos.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function binance(): Promise<number> {
  const r = await fetch('https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
    body: JSON.stringify({ asset: 'USDT', fiat: 'VES', tradeType: 'BUY', page: 1, rows: 10, payTypes: [], publisherType: null }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error('binance ' + r.status);
  const d = await r.json();
  const p = (d.data || []).map((a: { adv: { price: string } }) => Number(a.adv.price)).filter((x: number) => x > 0).sort((a: number, b: number) => a - b);
  if (p.length < 3) throw new Error('pocos anuncios');
  return p[Math.floor(p.length / 2)]; // la mediana de los 10 primeros anuncios
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: st, error } = await sb.rpc('gc_rate_status');
  if (error) return json({ error: error.message }, 500);
  if (st && st.at && Date.now() - Date.parse(st.at) < 15 * 60 * 1000) return json({ rate: st.rate, cached: true });
  try {
    const rate = await binance();
    const { data, error: e2 } = await sb.rpc('gc_set_rate', { p_rate: rate });
    if (e2) return json({ error: e2.message }, 500);
    return json(data);
  } catch (e) {
    return json({ error: String(e), rate: st && st.rate }, 502);
  }
});
