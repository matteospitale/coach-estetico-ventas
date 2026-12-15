// Cotizaciones del Hub, leídas de las mismas dos páginas que usa el equipo:
//  - Wise (wise.com): dólar a peso argentino.
//  - Al Cambio (alcambio.app): dólar BCV y euro BCV a bolívares.
// Todo el equipo comparte la misma consulta durante 30 segundos, así no se molesta a esas páginas.
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36', 'Accept-Language': 'es' };

async function pedir(url, headers) {
  const r = await fetch(url, { headers: headers || UA, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return r;
}

async function leerWise() {
  try {
    const d = await (await pedir('https://wise.com/rates/live?source=USD&target=ARS')).json();
    if (d.value > 0) return { valor: d.value, hora: new Date(d.time || Date.now()).toISOString() };
  } catch (e) { /* sigue con la conexión oficial de Wise, que da la misma cotización */ }
  if (!process.env.WISE_API_TOKEN) return null;
  const d = await (await pedir('https://api.transferwise.com/v1/rates?source=USD&target=ARS', { Authorization: 'Bearer ' + process.env.WISE_API_TOKEN })).json();
  return Array.isArray(d) && d[0] && d[0].rate > 0 ? { valor: d[0].rate, hora: new Date().toISOString() } : null;
}

export function leerPaginaAlCambio(html) {
  const tasa = nombre => {
    const m = html.match(new RegExp('<dt[^>]*>\\s*' + nombre + '\\s*</dt>[\\s\\S]{0,2500}?>([\\d.]+,\\d+) Bs<'));
    return m ? parseFloat(m[1].replace(/\./g, '').replace(',', '.')) : 0;
  };
  const usd = tasa('Dólar'), eur = tasa('Euro');
  if (!(usd > 0) || !(eur > 0)) return null;
  return { usd, eur, fecha: (html.match(/Hoy, (?:<[^>]+>)?(\d\d\/\d\d\/\d{4})/) || [])[1] || '' };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const [wise, bcv] = await Promise.all([
    leerWise().catch(() => null),
    pedir('https://alcambio.app/').then(r => r.text()).then(leerPaginaAlCambio).catch(() => null)
  ]);
  res.setHeader('Cache-Control', wise && bcv ? 'public, s-maxage=30' : 'no-store');
  return res.status(wise || bcv ? 200 : 502).json({ wise, bcv });
}
