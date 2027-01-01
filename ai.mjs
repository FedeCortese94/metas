// Nota generada de verdad por Claude a través del Worker (que guarda la API key).
// Se cachea por período en el propio Worker: la primera apertura del día/semana/mes
// la genera, las siguientes son instantáneas.
const AI_URL = 'https://metas-backup.cortese-federico-a2013.workers.dev';

export async function fetchAiNote(kind, periodKeyValue) {
  const res = await fetch(AI_URL + '/note/' + kind + '/' + encodeURIComponent(periodKeyValue), { method: 'POST' });
  if (!res.ok) throw new Error('No se pudo generar la nota con IA');
  const data = await res.json();
  return data.text;
}
