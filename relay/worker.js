// Guarda la copia de seguridad cifrada de la app Metas. Solo ve bytes cifrados:
// la clave para leerlos nunca sale del teléfono, así que este Worker no puede
// ver ningún dato real del diario de objetivos, aunque alguien accediera a él.

const ID_RE = /^[a-f0-9]{24}$/;
const MAX_BODY = 2_000_000; // 2 MB, de sobra para el estado completo cifrado

function withCors(res) {
  res.headers.set('Access-Control-Allow-Origin', '*');
  res.headers.set('Access-Control-Allow-Methods', 'GET,PUT,OPTIONS');
  res.headers.set('Access-Control-Allow-Headers', 'Content-Type');
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return withCors(new Response(null, { status: 204 }));

    const url = new URL(request.url);
    const match = url.pathname.match(/^\/backup\/([^/]+)$/);
    if (!match) return withCors(new Response('not found', { status: 404 }));
    const [, id] = match;
    if (!ID_RE.test(id)) return withCors(new Response('bad id', { status: 400 }));

    if (request.method === 'PUT') {
      const body = await request.text();
      if (!body || body.length > MAX_BODY) return withCors(new Response('invalid body', { status: 413 }));
      await env.BACKUPS.put(id, body);
      return withCors(new Response('ok'));
    }

    if (request.method === 'GET') {
      const value = await env.BACKUPS.get(id);
      if (value === null) return withCors(new Response('', { status: 404 }));
      return withCors(new Response(value, { headers: { 'Content-Type': 'application/json' } }));
    }

    return withCors(new Response('method not allowed', { status: 405 }));
  },
};
