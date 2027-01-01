// Guarda la copia de seguridad cifrada de la app Metas. Solo ve bytes cifrados:
// la clave para leerlos nunca sale del teléfono, así que este Worker no puede
// ver ningún dato real del diario de objetivos, aunque alguien accediera a él.
//
// También genera, bajo pedido, notas de contenido real con la API de Claude
// para los objetivos "con IA" (leer, aprender, desafío semanal, experiencia
// mensual), y las cachea por período para no regenerarlas ni cobrarlas de más.

const ID_RE = /^[a-f0-9]{24}$/;
const MAX_BODY = 2_000_000; // 2 MB, de sobra para el estado completo cifrado

function withCors(res) {
  res.headers.set('Access-Control-Allow-Origin', '*');
  res.headers.set('Access-Control-Allow-Methods', 'GET,PUT,POST,OPTIONS');
  res.headers.set('Access-Control-Allow-Headers', 'Content-Type');
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

// --- Notas con IA ---
const NOTE_CATEGORIES = {
  reading: ['historia', 'ciencia', 'tecnología', 'negocios y B2B', 'psicología', 'cultura y arte', 'naturaleza', 'economía', 'filosofía', 'curiosidades del mundo'],
  learning: ['historia', 'ciencia', 'idiomas', 'finanzas personales', 'salud', 'tecnología', 'geografía', 'negocios'],
};
function categoryFor(kind, periodKeyValue) {
  const list = NOTE_CATEGORIES[kind];
  if (!list) return null;
  let hash = 0;
  for (const ch of periodKeyValue) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return list[hash % list.length];
}
function promptFor(kind, periodKeyValue) {
  if (kind === 'reading') {
    return 'Escribí, en español rioplatense, un texto breve y bien escrito de entre 150 y 220 palabras para que alguien lo lea en un ratito libre. Categoría: ' + categoryFor('reading', periodKeyValue) + '. Elegí un ángulo específico y poco obvio dentro de esa categoría, con un título corto al principio en negrita markdown (**Título**). No uses frases de relleno ni genéricas, que sea genuinamente interesante. Devolvé solo el texto, sin comillas ni explicaciones alrededor.';
  }
  if (kind === 'learning') {
    return 'Dame un dato o concepto concreto y verídico para aprender en menos de un minuto, sobre: ' + categoryFor('learning', periodKeyValue) + '. De 2 a 4 oraciones en español rioplatense, directo, sin relleno. Empezá con un título cortito en negrita markdown (**Título**) y después la explicación. Devolvé solo eso.';
  }
  if (kind === 'weeklyChallenge') {
    return 'Proponé un desafío personal concreto y realizable para esta semana, distinto y un poco sorprendente, para alguien con pareja y una hija bebé, que también tiene su propio negocio B2B. De 1 a 2 oraciones en español rioplatense, tono directo y motivador, sin frases genéricas tipo "salí de tu zona de confort". Devolvé solo la propuesta.';
  }
  if (kind === 'monthlyExperience') {
    return 'Proponé una experiencia concreta y específica para hacer este mes en pareja o en familia (no "salir a comer" ni nada genérico): puede ser cultural, gastronómica puntual, al aire libre, de bienestar o un regalo útil. Una sola propuesta bien concreta, de 1 a 2 oraciones, en español rioplatense. Devolvé solo la propuesta.';
  }
  return null;
}
async function callClaude(env, prompt) {
  const model = env.AI_MODEL || 'claude-haiku-5-5';
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model, max_tokens: 400, messages: [{ role: 'user', content: prompt }] }),
  });
  if (!res.ok) throw new Error('claude api ' + res.status + ': ' + await res.text());
  const data = await res.json();
  return (data.content || []).map(b => b.text || '').join('').trim();
}
async function handleNote(request, env, kind, periodKeyValue) {
  if (request.method !== 'POST') return withCors(new Response('method not allowed', { status: 405 }));
  const prompt = promptFor(kind, periodKeyValue);
  if (!prompt) return withCors(new Response('bad kind', { status: 400 }));
  if (!env.ANTHROPIC_API_KEY) return withCors(new Response('ai not configured', { status: 501 }));
  const cacheKey = 'note:' + kind + ':' + periodKeyValue;
  const cached = await env.BACKUPS.get(cacheKey);
  if (cached) return withCors(new Response(cached, { headers: { 'Content-Type': 'application/json' } }));
  let text;
  try { text = await callClaude(env, prompt); }
  catch (error) { return withCors(new Response('ai error: ' + error.message, { status: 502 })); }
  const payload = JSON.stringify({ text, generatedAt: Date.now() });
  await env.BACKUPS.put(cacheKey, payload);
  return withCors(new Response(payload, { headers: { 'Content-Type': 'application/json' } }));
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return withCors(new Response(null, { status: 204 }));

    const url = new URL(request.url);

    const noteMatch = url.pathname.match(/^\/note\/([a-zA-Z]+)\/([^/]+)$/);
    if (noteMatch) return handleNote(request, env, noteMatch[1], decodeURIComponent(noteMatch[2]));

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
