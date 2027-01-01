// Lógica pura del motor de objetivos: sin DOM, sin IndexedDB. Fechas siempre en hora local.

export function dayKey(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}
export function weekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return d.getUTCFullYear() + '-W' + String(week).padStart(2, '0');
}
export function monthKey(date = new Date()) {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
}
export function yearKey(date = new Date()) {
  return String(date.getFullYear());
}
export function periodKey(frequencyType, date = new Date()) {
  if (frequencyType === 'weekly') return weekKey(date);
  if (frequencyType === 'monthly') return monthKey(date);
  if (frequencyType === 'yearly') return yearKey(date);
  return dayKey(date);
}
export function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}
export function periodStart(frequencyType, date = new Date()) {
  if (frequencyType === 'daily') return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (frequencyType === 'weekly') {
    const day = date.getDay() || 7;
    return addDays(new Date(date.getFullYear(), date.getMonth(), date.getDate()), 1 - day);
  }
  if (frequencyType === 'monthly') return new Date(date.getFullYear(), date.getMonth(), 1);
  return new Date(date.getFullYear(), 0, 1);
}

export const MOOD_OPTIONS = [
  { id: 'red', label: 'Mal día', color: '#c0392b' },
  { id: 'yellow', label: 'Más o menos', color: '#d4a017' },
  { id: 'blue', label: 'Normal / bueno', color: '#2f6fb5' },
  { id: 'green', label: 'Excelente', color: '#2f8f5b' },
];

// --- Sugerencias con curaduría manual (la generación real por IA es un paso futuro) ---
export const AI_SUGGESTIONS = {
  reading: [
    'Un artículo largo sobre un tema que te dé curiosidad hace tiempo.',
    'Un capítulo de ese libro que tenés pendiente en la mesa de luz.',
    'Una newsletter o blog de alguien que admirás profesionalmente.',
    'Un resumen o reseña de un libro que no vas a leer entero.',
    'Algo de historia argentina que no conozcas bien.',
    'Un paper o artículo técnico de tu rubro (B2B, ERP, retail).',
    'Una biografía corta de alguien que te inspire.',
    'Un artículo sobre crianza o desarrollo infantil (para Julia).',
    'Algo totalmente random: abrí una pestaña nueva y dejate sorprender.',
    'Una entrevista larga a alguien que admirás.',
  ],
  learning: [
    'Un dato de historia que no sabías.',
    'Una palabra nueva en español o inglés, con su origen.',
    'Un concepto básico de finanzas personales.',
    'Algo de ciencia o tecnología que salió esta semana.',
    'Un truco de Excel, SQL o alguna herramienta que uses en el laburo.',
    'Un dato de geografía o cultura de otro país.',
    'Algo sobre nutrición o salud que te sirva de verdad.',
    'Un principio de diseño o de producto.',
    'Una curiosidad de Argentina o de Latinoamérica.',
    'Algo de negocios: un caso de éxito o de fracaso, y por qué.',
  ],
  weeklyChallenge: [
    'Desconectate del celular por 2 horas seguidas un día de esta semana.',
    'Probá una rutina de ejercicio nueva que nunca hiciste.',
    'Escribile una carta (de verdad, a mano) a alguien importante.',
    'Cociná algo sin seguir ninguna receta, improvisando.',
    'Dedicá 20 minutos a ordenar algo que venís postergando.',
    'Llamá (no mensaje) a un familiar con el que no hablás seguido.',
    'Tomá una foto distinta cada hora durante un día entero.',
    'Aprendé a decir "gracias" y "hola" en un idioma nuevo.',
    'Hacé algo solo, sin Julia ni Paulina, que te recargue energía.',
  ],
  monthlyExperience: [
    'Una salida cultural: museo, exposición o show en vivo.',
    'Un curso corto online sobre algo que siempre quisiste aprender.',
    'Una experiencia gastronómica distinta a lo habitual (no un restaurante, algo más puntual: un taller de cocina, una cata).',
    'Un regalo útil para la casa o para Julia que mejore el día a día.',
    'Una escapada de un día a algún lugar cerca que no conozcan.',
    'Una actividad al aire libre que no hagan normalmente.',
    'Algo de bienestar: masajes, spa, un día de descanso planificado.',
    'Una clase o actividad nueva para hacer en pareja.',
  ],
};
export function dailySuggestion(pool, periodType, date = new Date()) {
  const list = AI_SUGGESTIONS[pool] || [];
  if (!list.length) return '';
  let idx;
  if (periodType === 'weekly') idx = Math.floor(date.getTime() / (7 * 86400000));
  else if (periodType === 'monthly') idx = date.getFullYear() * 12 + date.getMonth();
  else idx = Math.floor(date.getTime() / 86400000);
  return list[((idx % list.length) + list.length) % list.length];
}

// --- Banco de preguntas para evaluar el nivel de inglés de a poco, en vez de arrancar con práctica libre ---
export const ENGLISH_QUIZ_BANK = [
  { level: 1, q: '"She ___ to work every day." ¿Cuál completa correctamente?', options: ['go', 'goes', 'going', 'gone'], answer: 1 },
  { level: 1, q: '¿Cómo se dice "ayer" en inglés?', options: ['Today', 'Tomorrow', 'Yesterday', 'Later'], answer: 2 },
  { level: 1, q: '"I ___ a coffee, please." (pedido educado)', options: ['want', 'would like', 'having', 'wants'], answer: 1 },
  { level: 1, q: '¿Cuál es el plural de "child"?', options: ['Childs', 'Childes', 'Children', 'Child\'s'], answer: 2 },
  { level: 2, q: '"If I ___ more time, I would travel more." ¿Cuál completa el condicional?', options: ['have', 'had', 'will have', 'having'], answer: 1 },
  { level: 2, q: 'Elegí el sinónimo más cercano de "to postpone":', options: ['To cancel', 'To delay', 'To finish', 'To start'], answer: 1 },
  { level: 2, q: '"By next year, I ___ this project." (futuro perfecto)', options: ['will finish', 'will have finished', 'finish', 'finished'], answer: 1 },
  { level: 2, q: '¿Cuál es la forma correcta? "I\'m used to ___ early."', options: ['wake up', 'waking up', 'woke up', 'waked up'], answer: 1 },
  { level: 3, q: 'Elegí la opción con el "phrasal verb" correcto: "I need to ___ this report by Friday."', options: ['hand in', 'hand out', 'hand over', 'hand down'], answer: 0 },
  { level: 3, q: '"Had I known, I ___ differently." (condicional inverso, formal)', options: ['would act', 'would have acted', 'will act', 'had acted'], answer: 1 },
  { level: 3, q: 'Elegí la opción más formal para una negociación B2B: "We need to discuss the terms ___ the contract."', options: ['of', 'for', 'about', 'on'], answer: 0 },
  { level: 3, q: '¿Cuál es el uso correcto de "despite" vs "although"? "___ the delay, we closed the deal."', options: ['Although', 'Despite', 'Because', 'Unless'], answer: 1 },
];
export function englishQuizFor(date = new Date()) {
  const week = Math.floor(date.getTime() / (7 * 86400000));
  return [1, 2, 3].map(level => {
    const list = ENGLISH_QUIZ_BANK.filter(q => q.level === level);
    return list[((week % list.length) + list.length) % list.length];
  });
}

export const CATEGORY_COLORS = {
  familia: '#d67a3e', pareja: '#b5558f', salud: '#2f8f6b', crecimiento: '#4a7fc4',
  educacion: '#8a6fd1', relaciones: '#c98f3e', negocios: '#3e7ea6', otra: '#6b7a6b',
};
export const CATEGORY_LABELS = {
  familia: 'Familia', pareja: 'Pareja', salud: 'Salud', crecimiento: 'Crecimiento personal',
  educacion: 'Educación', relaciones: 'Relaciones personales', negocios: 'Negocios', otra: 'Otra',
};

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
export { uid };

// --- Objetivo progresivo: interpola linealmente desde el inicio hasta alcanzar la meta final ---
export function resolveTarget(goal, date = new Date()) {
  if (goal.kind !== 'progressive-amount' || !goal.progressive) return goal.target ?? 0;
  const { from, to, weeks } = goal.progressive;
  const start = new Date(goal.createdAt);
  const elapsedWeeks = Math.floor((date - start) / (7 * 86400000));
  if (elapsedWeeks <= 0) return from;
  if (elapsedWeeks >= weeks) return to;
  return Math.round(from + (to - from) * (elapsedWeeks / weeks));
}

// --- Progreso de un objetivo en un período dado, a partir de sus entradas no borradas ---
export function computeProgress(goal, entries, date = new Date()) {
  const kind = goal.kind;
  if (kind === 'composite') {
    const done = new Set();
    for (const e of entries) for (const id of e.subchecks || []) done.add(id);
    const total = (goal.subchecks || []).length || 1;
    const current = done.size;
    const rule = goal.completionRule || { mode: 'all' };
    const isDone = rule.mode === 'min' ? current >= (rule.min ?? total) : rule.mode === 'any' ? current >= 1 : current >= total;
    return { current, target: total, done: isDone, partial: current > 0 && !isDone, doneIds: done };
  }
  if (kind === 'amount' || kind === 'progressive-amount' || kind === 'duration') {
    const current = entries.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const target = resolveTarget(goal, date);
    const isDone = target > 0 ? current >= target : false;
    return { current, target, done: isDone, partial: current > 0 && !isDone };
  }
  if (kind === 'text') {
    const current = entries.some(e => (e.text || '').trim()) ? 1 : 0;
    return { current, target: 1, done: current >= 1, partial: false };
  }
  if (kind === 'mood') {
    const last = entries[entries.length - 1];
    return { current: entries.length ? 1 : 0, target: 1, done: entries.length > 0, partial: false, mood: last?.mood };
  }
  // 'simple'
  const current = entries.length > 0 ? 1 : 0;
  return { current, target: 1, done: current >= 1, partial: false };
}

export function goalEntriesFor(goal, allEntries, periodKeyValue) {
  return allEntries.filter(e => e.goalId === goal.id && !e.deleted && e.period === periodKeyValue);
}

export function previousPeriodDate(frequencyType, date = new Date()) {
  if (frequencyType === 'weekly') return addDays(date, -7);
  if (frequencyType === 'monthly') return new Date(date.getFullYear(), date.getMonth() - 1, 1);
  if (frequencyType === 'yearly') return new Date(date.getFullYear() - 1, 0, 1);
  return addDays(date, -1);
}

// --- Si el objetivo no se cumplió en el período anterior, queda "pendiente" en este:
// exige el doble (cuando tiene cantidad) o saltearlo a mano para liberarlo. ---
export function carryOverStatus(goal, allEntries, dismissals, date = new Date()) {
  if (!goal.carryOver) return { pending: false };
  if (goal.createdAt >= periodStart(goal.frequency.type, date).getTime()) return { pending: false };
  const prevDate = previousPeriodDate(goal.frequency.type, date);
  const prevKey = periodKey(goal.frequency.type, prevDate);
  const prevEntries = goalEntriesFor(goal, allEntries, prevKey);
  if (computeProgress(goal, prevEntries, prevDate).done) return { pending: false };
  if ((dismissals || []).some(d => d.goalId === goal.id && d.period === prevKey)) return { pending: false };
  return { pending: true, missedPeriod: prevKey };
}

// --- Racha: días/semanas/meses consecutivos cumplidos hasta hoy, sin romperla por el período actual todavía en curso ---
export function computeStreak(goal, allEntries, today = new Date()) {
  let streak = 0;
  let cursor = today;
  for (let i = 0; i < 3650; i++) {
    const key = periodKey(goal.frequency.type, cursor);
    const entries = allEntries.filter(e => e.goalId === goal.id && !e.deleted && e.period === key);
    const progress = computeProgress(goal, entries, cursor);
    if (progress.done) {
      streak++;
    } else if (i === 0) {
      // el período actual puede seguir en curso: no corta la racha, pero tampoco suma
    } else {
      break;
    }
    cursor = goal.frequency.type === 'daily' ? addDays(cursor, -1)
      : goal.frequency.type === 'weekly' ? addDays(cursor, -7)
      : goal.frequency.type === 'monthly' ? new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1)
      : new Date(cursor.getFullYear() - 1, 0, 1);
  }
  return streak;
}

export function defaultGoals(now = Date.now()) {
  const base = { active: true, createdAt: now };
  let order = 0;
  const next = () => order++;
  return [
    // --- Diarios (prioridad) ---
    { ...base, id: uid(), order: next(), name: 'Beso y abrazo a Julia', description: 'Un beso y un abrazo a Julia.',
      icon: '👶', category: 'familia', nonNegotiable: true, kind: 'simple', frequency: { type: 'daily' } },
    { ...base, id: uid(), order: next(), name: 'Tummy time con Julia', description: '5 minutos boca abajo, despierta y supervisada. Se puede sumar en varias sesiones.',
      icon: '🍼', category: 'familia', nonNegotiable: true, kind: 'duration', unit: 'min', target: 5, frequency: { type: 'daily' } },
    { ...base, id: uid(), order: next(), name: 'Un buen beso a Paulina', description: 'Darle un buen beso a Paulina.',
      icon: '❤️', category: 'pareja', nonNegotiable: true, kind: 'simple', frequency: { type: 'daily' } },
    { ...base, id: uid(), order: next(), name: 'Pasos', description: 'Carga manual. El objetivo sube de a poco hasta los 8.000 diarios.',
      icon: '🚶', category: 'salud', nonNegotiable: false, kind: 'progressive-amount', unit: 'pasos',
      progressive: { from: 3000, to: 8000, weeks: 6 }, frequency: { type: 'daily' } },
    { ...base, id: uid(), order: next(), name: 'Hidratación', description: '2 litros de líquidos, incluido el mate.',
      icon: '💧', category: 'salud', nonNegotiable: false, kind: 'amount', unit: 'ml', target: 2000,
      subtypes: [{ id: 'agua', label: 'Agua' }, { id: 'mate', label: 'Mate' }, { id: 'te', label: 'Té' }, { id: 'cafe', label: 'Café' }, { id: 'otra', label: 'Otra' }],
      frequency: { type: 'daily' } },
    { ...base, id: uid(), order: next(), name: 'Levantarme durante el trabajo', description: 'Dos levantadas durante la jornada laboral.',
      icon: '🧍', category: 'salud', nonNegotiable: true, kind: 'composite', frequency: { type: 'daily' },
      subchecks: [{ id: uid(), label: 'Primera levantada', reminders: ['11:00'] }, { id: uid(), label: 'Segunda levantada', reminders: ['15:30'] }],
      completionRule: { mode: 'all' } },
    { ...base, id: uid(), order: next(), name: 'Un ratito de sol', description: 'Si las condiciones lo permiten.',
      icon: '☀️', category: 'salud', nonNegotiable: true, kind: 'simple', frequency: { type: 'daily' } },
    { ...base, id: uid(), order: next(), name: 'Leer con IA', description: '10 minutos de contenido personalizado. Por ahora elegilo vos: la curaduría automática es un paso futuro.',
      icon: '📚', category: 'crecimiento', nonNegotiable: false, kind: 'duration', unit: 'min', target: 10, frequency: { type: 'daily' }, aiAssist: 'reading' },
    { ...base, id: uid(), order: next(), name: 'Inglés con IA', description: '5 minutos de práctica adaptativa. Empieza con tests cortos de vez en cuando para evaluar tu nivel.',
      icon: '🇬🇧', category: 'educacion', nonNegotiable: false, kind: 'duration', unit: 'min', target: 5, frequency: { type: 'daily' }, aiAssist: 'english' },
    { ...base, id: uid(), order: next(), name: 'Aprender algo nuevo con IA', description: '1 minuto por día. Por ahora elegí vos el tema.',
      icon: '💡', category: 'crecimiento', nonNegotiable: false, kind: 'duration', unit: 'min', target: 1, frequency: { type: 'daily' }, aiAssist: 'learning' },
    { ...base, id: uid(), order: next(), name: 'Escribirle a un amigo', description: 'Elegí a quién: registrá obligatoriamente su nombre.',
      icon: '🤝', category: 'relaciones', nonNegotiable: false, kind: 'text', frequency: { type: 'daily' } },
    { ...base, id: uid(), order: next(), name: 'Estado de ánimo', description: 'Semáforo del día: rojo mal día, amarillo más o menos, azul normal/bueno, verde excelente.',
      icon: '🚦', category: 'salud', nonNegotiable: false, kind: 'mood', frequency: { type: 'daily' } },
    { ...base, id: uid(), order: next(), name: 'Registro de salud', description: 'Sueño, estrés y molestias de la jornada. Completalo antes de las 23:00.',
      icon: '🩺', category: 'salud', nonNegotiable: false, kind: 'composite', reminders: ['22:30'],
      subchecks: [{ id: 'sueno', label: 'Horas de sueño' }, { id: 'estres', label: 'Estrés' }, { id: 'molestias', label: 'Molestias físicas' }],
      completionRule: { mode: 'all' }, frequency: { type: 'daily' } },

    // --- Semanales (revisión obligatoria los sábados) ---
    { ...base, id: uid(), order: next(), name: 'Ejercicio', description: 'Cuatro sesiones a la semana.',
      icon: '🏋️', category: 'salud', nonNegotiable: false, kind: 'composite', frequency: { type: 'weekly' },
      subchecks: [{ id: uid(), label: 'Sesión 1' }, { id: uid(), label: 'Sesión 2' }, { id: uid(), label: 'Sesión 3' }, { id: uid(), label: 'Sesión 4' }],
      completionRule: { mode: 'all' } },
    { ...base, id: uid(), order: next(), name: 'Contactar a 3 clientes nuevos', description: 'Sumá uno por cada cliente nuevo contactado (anotá el nombre en la nota).',
      icon: '💼', category: 'negocios', nonNegotiable: false, kind: 'amount', unit: 'clientes', target: 3, frequency: { type: 'weekly' } },
    { ...base, id: uid(), order: next(), name: 'Hacer algo por Paulina sin que lo pida', description: 'Un gesto voluntario que le facilite la semana.',
      icon: '❤️', category: 'pareja', nonNegotiable: false, kind: 'text', frequency: { type: 'weekly' } },
    { ...base, id: uid(), order: next(), name: 'Recuerdo familiar', description: 'Guardá un recuerdo familiar con una foto o un vídeo.',
      icon: '📸', category: 'familia', nonNegotiable: false, kind: 'simple', frequency: { type: 'weekly' } },
    { ...base, id: uid(), order: next(), name: 'Cocinar algo diferente', description: 'Contanos qué cocinaste.',
      icon: '🍳', category: 'otra', nonNegotiable: false, kind: 'text', frequency: { type: 'weekly' } },
    { ...base, id: uid(), order: next(), name: 'Desafío sorpresa semanal', description: 'Por ahora elegilo vos y contanos cuál fue: la generación automática por IA es un paso futuro.',
      icon: '🎲', category: 'crecimiento', nonNegotiable: false, kind: 'text', frequency: { type: 'weekly' }, aiAssist: 'weeklyChallenge' },
    { ...base, id: uid(), order: next(), name: 'Una o dos copas de vino', description: 'Opcional.',
      icon: '🍷', category: 'salud', nonNegotiable: false, kind: 'simple', frequency: { type: 'weekly' } },
    { ...base, id: uid(), order: next(), name: 'Plan con amigos', description: '',
      icon: '🍻', category: 'relaciones', nonNegotiable: true, kind: 'simple', frequency: { type: 'weekly' } },
    { ...base, id: uid(), order: next(), name: 'Música con Julia', description: 'Tocar la guitarra, cantar o escuchar música juntos.',
      icon: '🎸', category: 'familia', nonNegotiable: false, kind: 'simple', frequency: { type: 'weekly' } },

    // --- Mensuales recurrentes (revisión obligatoria a fin de mes) ---
    { ...base, id: uid(), order: next(), name: 'Invertir para Julia', description: '',
      icon: '💰', category: 'familia', nonNegotiable: false, kind: 'simple', frequency: { type: 'monthly' } },
    { ...base, id: uid(), order: next(), name: 'Salir a comer con Paulina', description: '',
      icon: '❤️', category: 'pareja', nonNegotiable: false, kind: 'simple', frequency: { type: 'monthly' } },
    { ...base, id: uid(), order: next(), name: 'Probar un restaurante nuevo', description: 'Contanos cuál.',
      icon: '🍽️', category: 'otra', nonNegotiable: false, kind: 'text', frequency: { type: 'monthly' } },
    { ...base, id: uid(), order: next(), name: 'Experiencia sorpresa mensual', description: 'Algo nuevo, diferente, un regalo útil o una actividad fuera de lo habitual. Por ahora elegila vos; la personalización por IA según gustos, presupuesto e historial es un paso futuro. Contanos qué hiciste.',
      icon: '🎁', category: 'crecimiento', nonNegotiable: false, kind: 'text', frequency: { type: 'monthly' }, aiAssist: 'monthlyExperience' },

    // --- Anuales (se consultan en cualquier momento) ---
    { ...base, id: uid(), order: next(), name: 'Operarme de la rodilla', description: 'Si está médicamente indicado.',
      icon: '🦵', category: 'salud', nonNegotiable: false, kind: 'simple', frequency: { type: 'yearly' } },
    { ...base, id: uid(), order: next(), name: 'Viajar a Argentina', description: '',
      icon: '🇦🇷', category: 'familia', nonNegotiable: false, kind: 'simple', frequency: { type: 'yearly' } },
    { ...base, id: uid(), order: next(), name: 'Bautismo de Julia', description: '',
      icon: '👶', category: 'familia', nonNegotiable: false, kind: 'simple', frequency: { type: 'yearly' } },
    { ...base, id: uid(), order: next(), name: 'Tatuarme', description: '',
      icon: '🎨', category: 'otra', nonNegotiable: false, kind: 'simple', frequency: { type: 'yearly' } },
    { ...base, id: uid(), order: next(), name: 'Terminar el dúplex', description: 'Alquilar el depto 1 y equipar el depto 2.',
      icon: '🏗️', category: 'otra', nonNegotiable: false, kind: 'simple', frequency: { type: 'yearly' } },
    { ...base, id: uid(), order: next(), name: 'Casa o hipoteca', description: '',
      icon: '🏡', category: 'otra', nonNegotiable: false, kind: 'simple', frequency: { type: 'yearly' } },
    { ...base, id: uid(), order: next(), name: 'Desarrollar soluciones B2B', description: '',
      icon: '💻', category: 'negocios', nonNegotiable: false, kind: 'simple', frequency: { type: 'yearly' } },
    { ...base, id: uid(), order: next(), name: 'Desarrollar un nuevo ERP para Argentina', description: '',
      icon: '🇦🇷', category: 'negocios', nonNegotiable: false, kind: 'simple', frequency: { type: 'yearly' } },
    { ...base, id: uid(), order: next(), name: 'Desarrollar Jul Hostelería', description: '',
      icon: '🍽️', category: 'negocios', nonNegotiable: false, kind: 'simple', frequency: { type: 'yearly' } },
    { ...base, id: uid(), order: next(), name: 'Desarrollar Jul TPV', description: '',
      icon: '🛒', category: 'negocios', nonNegotiable: false, kind: 'simple', frequency: { type: 'yearly' } },
    { ...base, id: uid(), order: next(), name: 'Gran viaje de vacaciones', description: '',
      icon: '✈️', category: 'pareja', nonNegotiable: false, kind: 'simple', frequency: { type: 'yearly' } },
    { ...base, id: uid(), order: next(), name: 'Lanzar comercialmente un producto propio', description: '',
      icon: '🚀', category: 'negocios', nonNegotiable: false, kind: 'simple', frequency: { type: 'yearly' } },
    { ...base, id: uid(), order: next(), name: 'Lanzar OutletGoat', description: '',
      icon: '🐐', category: 'negocios', nonNegotiable: false, kind: 'simple', frequency: { type: 'yearly' } },
    { ...base, id: uid(), order: next(), name: 'Ver fotos viejas con mis padres', description: 'Sentarme con mis padres a ver fotografías antiguas y recordar historias familiares.',
      icon: '📷', category: 'familia', nonNegotiable: true, kind: 'simple', frequency: { type: 'yearly' } },
  ];
}
