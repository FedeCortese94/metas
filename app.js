import * as storage from './storage.mjs';
import * as backup from './backup.mjs';
import { fetchAiNote } from './ai.mjs';
import {
  dayKey, weekKey, monthKey, yearKey, periodKey, periodStart, addDays,
  computeProgress, computeStreak, carryOverStatus, defaultGoals,
  CATEGORY_COLORS, CATEGORY_LABELS, MOOD_OPTIONS, dailySuggestion, englishQuizFor, uid,
} from './goals.mjs';

const root = document.querySelector('#root');
const modal = document.querySelector('#modal');
const content = document.querySelector('#modal-content');
const tabs = document.querySelector('#tabs');
const settingsBtn = document.querySelector('#settings');
const toastEl = document.querySelector('#toast');

let state = storage.emptyState();
let busy = false;
let section = '';
let selected = dayKey(new Date());
let cal = new Date(selected + 'T12:00');
let toastTimer;
let pickedSubtype = null;
let pendingImport = null;
let homeDate = new Date();
let homePeriod = 'daily';
let calPeriod = 'daily';
let activeDate = new Date();
let quizState = null;
const PERIOD_TYPE_LABELS = [['daily', 'Diario'], ['weekly', 'Semanal'], ['monthly', 'Mensual'], ['yearly', 'Anual']];

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (value, options) => new Intl.DateTimeFormat('es-ES', options).format(new Date(value));
const niceDay = value => fmt(value + 'T12:00', { day: 'numeric', month: 'long', year: 'numeric' });
const pct = (a, b) => b > 0 ? Math.round((a / b) * 100) : 0;
const button = (label, action, style = 'ghost', value) =>
  '<button type="button" class="' + style + '" data-action="' + action + '"' + (value === undefined ? '' : ' data-value="' + esc(value) + '"') + '>' + label + '</button>';
const field = (label, name, type, value = '', extras = '') =>
  '<label>' + label + '<input type="' + type + '" name="' + name + '" value="' + esc(value) + '" ' + extras + '></label>';
const selectField = (label, name, options, current, extras = '') =>
  '<label>' + label + '<select name="' + name + '" ' + extras + '>' + options.map(([v, l]) =>
    '<option value="' + v + '"' + (v === current ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>';
const note = value => '<label>Notas<textarea name="note" maxlength="300" rows="2">' + esc(value ?? '') + '</textarea></label>';

function activeGoals(freqType) {
  return state.goals.filter(g => g.active && g.frequency.type === freqType).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}
function entriesOf(goal, date) {
  const key = periodKey(goal.frequency.type, date);
  return state.entries.filter(e => e.goalId === goal.id && !e.deleted && e.period === key);
}
// Progreso real a mostrar: si el objetivo arrastra un período incumplido, exige el doble (si tiene cantidad).
function progressFor(goal, date) {
  const base = computeProgress(goal, entriesOf(goal, date), date);
  const carry = carryOverStatus(goal, state.entries, state.dismissals, date);
  if (!carry.pending || !['amount', 'duration', 'progressive-amount'].includes(goal.kind)) return { ...base, carry };
  const target = base.target * 2;
  return { ...base, target, done: base.current >= target, partial: base.current > 0 && base.current < target, carry };
}
function notify(text) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.hidden = true, 3200);
}
async function change(action, message) {
  state = storage.commit(state, action);
  await storage.save(state);
  backup.scheduleBackup(state, () => { state = storage.commit(state, { type: 'setSetting', key: 'lastBackupAt', value: Date.now() }); storage.save(state); });
  render();
  if (message) notify(message);
}
async function run(fn, form) {
  if (busy) return;
  busy = true;
  const controls = [...(form?.querySelectorAll('button') || [])];
  controls.forEach(b => b.disabled = true);
  try { await fn(); }
  catch (error) {
    const line = form?.querySelector('.error');
    if (line) { line.hidden = false; line.textContent = error.message; }
    else notify(error.message);
  } finally {
    busy = false;
    controls.forEach(b => b.disabled = false);
  }
}

// ---------- modal ----------
function open(title, html, save, removeValue, extra = '') {
  content.innerHTML = '<div class="spread"><h2 id="modal-title">' + title + '</h2>' + button('Cerrar', 'close') + '</div>' +
    (save ? '<form>' + html + '<p class="error" hidden></p><div class="actions"><button class="primary">Guardar</button>' +
      (removeValue ? button('Archivar', 'archive-goal', 'danger', removeValue) : '') + '</div></form>' : html) + extra;
  modal.setAttribute('aria-labelledby', 'modal-title');
  if (!modal.open) modal.showModal();
  if (!save) return;
  content.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    await run(async () => { await save(data); modal.close(); }, form);
  };
}

// ---------- render root ----------
function render() {
  const hash = location.hash.slice(1);
  section = ['objetivos', 'calendario', 'estadisticas'].includes(hash) ? hash : 'inicio';
  settingsBtn.hidden = false;
  tabs.hidden = !state.profile;
  for (const link of tabs.querySelectorAll('a')) {
    if (link.hash === '#' + section) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  }
  if (!state.profile) {
    root.innerHTML = '<section class="card login"><h1>Metas</h1><p>Organizá tus objetivos diarios, semanales, mensuales y anuales, todo guardado en tu iPhone.</p>' +
      '<div class="actions">' + button('Empezar', 'start', 'primary') + '</div></section>';
    return;
  }
  if (section === 'objetivos') renderGoalsPage();
  else if (section === 'calendario') renderCalendar();
  else if (section === 'estadisticas') renderStats();
  else renderHome();
}

// ---------- dashboard ----------
function stepHomeDate(dir) {
  if (homePeriod === 'daily') homeDate = addDays(homeDate, dir);
  else if (homePeriod === 'weekly') homeDate = addDays(homeDate, dir * 7);
  else if (homePeriod === 'monthly') homeDate = new Date(homeDate.getFullYear(), homeDate.getMonth() + dir, 1);
  else homeDate = new Date(homeDate.getFullYear() + dir, 0, 1);
}
function atPresentPeriod() {
  const now = new Date();
  if (homePeriod === 'daily') return dayKey(homeDate) === dayKey(now);
  if (homePeriod === 'weekly') return weekKey(homeDate) === weekKey(now);
  if (homePeriod === 'monthly') return monthKey(homeDate) === monthKey(now);
  return yearKey(homeDate) === yearKey(now);
}
function homeDateLabel() {
  if (homePeriod === 'daily') return fmt(homeDate, { weekday: 'long', day: 'numeric', month: 'long' });
  if (homePeriod === 'weekly') {
    const start = periodStart('weekly', homeDate);
    const end = addDays(start, 6);
    return 'Semana del ' + fmt(start, { day: 'numeric', month: 'short' }) + ' al ' + fmt(end, { day: 'numeric', month: 'short' });
  }
  if (homePeriod === 'monthly') return fmt(homeDate, { month: 'long', year: 'numeric' });
  return String(homeDate.getFullYear());
}
function renderHome() {
  activeDate = homeDate;
  const goals = activeGoals(homePeriod);
  const progressList = goals.map(g => ({ goal: g, progress: progressFor(g, homeDate) }));
  const doneCount = progressList.filter(p => p.progress.done).length;
  const ratio = pct(doneCount, goals.length || 1);
  const streak = goals.length ? Math.min(...goals.map(g => computeStreak(g, state.entries, homeDate))) : 0;
  const pending = progressList.filter(p => !p.progress.done);
  const done = progressList.filter(p => p.progress.done);

  const today = new Date();
  const weekly = activeGoals('weekly');
  const monthly = activeGoals('monthly');
  const weeklyPending = weekly.filter(g => !progressFor(g, today).done);
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const monthlyPending = monthly.filter(g => !progressFor(g, today).done);
  const reviewBanner =
    (today.getDay() === 6 && weeklyPending.length ? '<section class="card review"><h2>📅 Es sábado: revisá tus objetivos semanales</h2>' +
      weeklyPending.map(g => goalRow(g, progressFor(g, today), today)).join('') + '</section>' : '') +
    (daysInMonth - today.getDate() < 3 && monthlyPending.length ? '<section class="card review"><h2>🗓️ Fin de mes: revisá tus objetivos mensuales</h2>' +
      monthlyPending.map(g => goalRow(g, progressFor(g, today), today)).join('') + '</section>' : '');

  const tabsHtml = '<div class="periodtabs">' + PERIOD_TYPE_LABELS.map(([v, l]) =>
    '<button type="button" data-action="set-home-period" data-value="' + v + '" aria-pressed="' + (homePeriod === v) + '">' + l + '</button>').join('') + '</div>';
  const navHtml = '<div class="datenav">' + button('◀', 'home-step', 'ghost small', -1) +
    '<span>' + homeDateLabel() + '</span>' + button('▶', 'home-step', 'ghost small', 1) +
    (atPresentPeriod() ? '' : button('Hoy', 'home-today', 'ghost small')) + '</div>';
  const heroLabel = homePeriod === 'daily' ? 'Cumplimiento de hoy' : homePeriod === 'weekly' ? 'Cumplimiento de la semana'
    : homePeriod === 'monthly' ? 'Cumplimiento del mes' : 'Cumplimiento del año';

  root.innerHTML = reviewBanner +
    '<div class="intro">' + tabsHtml + navHtml + '</div>' +
    '<section class="card hero"><p class="eyebrow">' + heroLabel + '</p><div class="big">' + ratio + '%</div>' +
    '<div class="bar"><span style="width:' + ratio + '%"></span></div>' +
    '<div class="chips"><span class="chip streak">🔥 racha ' + streak + (streak === 1 ? ' período' : ' períodos') + '</span><span class="chip">' + doneCount + '/' + goals.length + ' objetivos</span></div></section>' +
    '<section class="card"><h2>Objetivos</h2>' +
    (pending.length ? pending.map(p => goalRow(p.goal, p.progress, homeDate)).join('') : '<p class="empty">Ya completaste todo. 🎉</p>') +
    (done.length ? '<div class="spread" style="margin-top:14px"><h3>Completados</h3></div>' + done.map(p => goalRow(p.goal, p.progress, homeDate)).join('') : '') +
    '</section>';
}

const PERIOD_PAST_LABEL = { daily: 'ayer', weekly: 'la semana pasada', monthly: 'el mes pasado', yearly: 'el año pasado' };
function goalRow(goal, progress, date) {
  const color = CATEGORY_COLORS[goal.category] || CATEGORY_COLORS.otra;
  const isComposite = goal.kind === 'composite';
  const isMood = goal.kind === 'mood';
  const action = isComposite || isMood ? null : goal.kind === 'text' ? 'open-text'
    : goal.kind === 'simple' ? 'toggle-simple-goal' : 'open-amount';
  const moodOpt = isMood ? MOOD_OPTIONS.find(m => m.id === progress.mood) : null;
  const checkContent = progress.done ? '✓' : progress.partial ? progress.current + '/' + progress.target : '';
  const checkStyle = isMood && moodOpt ? ' style="background:' + moodOpt.color + ';border-color:' + moodOpt.color + ';color:#fff"' : '';
  const sub = goal.kind === 'simple' ? '' :
    goal.kind === 'text' ? (progress.done ? '' : 'Tocá para registrar') :
    isComposite ? progress.current + ' de ' + progress.target + ' pasos cumplidos' :
    isMood ? (moodOpt ? moodOpt.label : 'Tocá un color') :
    progress.current + (goal.unit ? ' ' + goal.unit : '') + ' de ' + progress.target + (goal.unit ? ' ' + goal.unit : '');
  const checkHtml = action
    ? '<button type="button" class="check" data-action="' + action + '" data-value="' + goal.id + '" data-done="' + !!progress.done + '" data-partial="' + !!progress.partial + '" aria-label="' + esc(goal.name) + '">' + checkContent + '</button>'
    : '<div class="check static"' + checkStyle + ' data-done="' + !!progress.done + '" data-partial="' + !!progress.partial + '" aria-hidden="true">' + checkContent + '</div>';
  const subdots = isComposite
    ? '<div class="subchecks">' + (goal.subchecks || []).map(s => {
        const done = (progress.doneIds || new Set()).has(s.id);
        return '<button type="button" data-action="toggle-subcheck" data-value="' + goal.id + '|' + s.id + '" aria-pressed="' + done + '">' + (done ? '✓ ' : '') + esc(s.label) + '</button>';
      }).join('') + '</div>'
    : isMood
    ? '<div class="subchecks mood">' + MOOD_OPTIONS.map(m =>
        '<button type="button" class="mooddot" style="background:' + m.color + '" data-action="set-mood" data-value="' + goal.id + '|' + m.id + '" aria-pressed="' + (progress.mood === m.id) + '" aria-label="' + esc(m.label) + '"></button>').join('') + '</div>'
    : '';
  return '<div class="goal' + (progress.done ? ' done' : '') + '">' +
    checkHtml +
    '<div class="body"><strong><span class="category-dot" style="background:' + color + '"></span>' + (goal.nonNegotiable ? '<span class="nonneg">★</span>' : '') + goal.icon + ' ' + esc(goal.name) + '</strong>' +
    (sub ? '<small>' + esc(sub) + '</small>' : '') +
    subdots +
    (progress.carry?.pending ? '<div class="chips"><span class="chip streak">⏳ pendiente de ' + PERIOD_PAST_LABEL[goal.frequency.type] + '</span>' +
      button('Saltear', 'dismiss-carryover', 'ghost small', goal.id) + '</div>' : '') +
    '</div></div>';
}

// ---------- objetivos (alta / gestión) ----------
function renderGoalsPage() {
  const groups = [['daily', 'Diarios'], ['weekly', 'Semanales'], ['monthly', 'Mensuales'], ['yearly', 'Anuales']];
  const missing = defaultGoals(Date.now()).filter(d => !state.goals.some(g => g.name.trim().toLowerCase() === d.name.trim().toLowerCase()));
  root.innerHTML = '<div class="intro"><h1>Objetivos</h1><p>Creá, editá o archivá tus objetivos. Los cambios no alteran lo ya registrado.</p></div>' +
    '<div class="actions" style="margin-bottom:16px">' + button('Nuevo objetivo', 'new-goal', 'primary') +
    (missing.length ? button('Agregar ' + missing.length + ' objetivos sugeridos nuevos', 'add-missing-defaults', 'ghost') : '') + '</div>' +
    groups.map(([type, label]) => {
      const goals = state.goals.filter(g => g.frequency.type === type).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      if (!goals.length) return '';
      return '<section class="card"><h2>' + label + '</h2>' + goals.map(goalAdminRow).join('') + '</section>';
    }).join('');
}
function goalAdminRow(goal) {
  const color = CATEGORY_COLORS[goal.category] || CATEGORY_COLORS.otra;
  return '<div class="row"><div><h3><span class="category-dot" style="background:' + color + '"></span>' + goal.icon + ' ' + esc(goal.name) + (goal.active ? '' : ' (archivado)') + '</h3>' +
    '<p>' + CATEGORY_LABELS[goal.category] + ' · ' + kindLabel(goal) + '</p></div>' +
    '<div class="actions">' + button('Editar', 'edit-goal', 'ghost', goal.id) + button(goal.active ? 'Archivar' : 'Reactivar', 'toggle-goal-active', 'ghost', goal.id) + '</div></div>';
}
function kindLabel(goal) {
  if (goal.kind === 'simple') return 'Confirmación simple';
  if (goal.kind === 'composite') return 'Varios pasos (' + (goal.subchecks || []).length + ')';
  if (goal.kind === 'amount') return 'Cantidad' + (goal.unit ? ' en ' + goal.unit : '');
  if (goal.kind === 'duration') return 'Duración acumulada (' + (goal.unit || 'min') + ')';
  if (goal.kind === 'progressive-amount') return 'Progresivo: ' + goal.progressive.from + ' → ' + goal.progressive.to + ' ' + (goal.unit || '');
  if (goal.kind === 'text') return 'Registro con texto obligatorio';
  if (goal.kind === 'mood') return 'Semáforo de ánimo';
  return goal.kind;
}
const KIND_OPTIONS = [
  ['simple', 'Confirmación simple (sí / no)'],
  ['composite', 'Varios sub-pasos que completan un check'],
  ['amount', 'Cantidad acumulable en el día'],
  ['duration', 'Duración acumulable (varias sesiones)'],
  ['progressive-amount', 'Cantidad con meta progresiva'],
  ['text', 'Confirmación con texto obligatorio'],
  ['mood', 'Semáforo de ánimo (rojo/amarillo/azul/verde)'],
];
const FREQ_OPTIONS = [['daily', 'Diaria'], ['weekly', 'Semanal'], ['monthly', 'Mensual'], ['yearly', 'Anual']];
const CATEGORY_OPTIONS = Object.entries(CATEGORY_LABELS).map(([v, l]) => [v, l]);
const RULE_OPTIONS = [['all', 'Hay que cumplir todos'], ['any', 'Alcanza con uno'], ['min', 'Mínimo una cantidad']];

const subchecksToLines = subchecks => (subchecks || []).map(s => s.label + (s.reminders?.length ? ' | ' + s.reminders.join(',') : '')).join('\n');
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
function parseSubchecksLines(text, prevSub) {
  return text.split('\n').map(line => line.trim()).filter(Boolean).map((line, i) => {
    const [labelPart, remindersPart] = line.split('|');
    const label = labelPart.trim();
    const reminders = (remindersPart || '').split(',').map(t => t.trim()).filter(t => TIME_RE.test(t));
    return { id: prevSub[i]?.id || uid(), label, reminders };
  });
}
function goalForm(goal) {
  const g = goal || { icon: '🎯', category: 'otra', kind: 'simple', frequency: { type: 'daily' }, completionRule: { mode: 'all' }, progressive: {} };
  open(goal ? 'Editar objetivo' : 'Nuevo objetivo',
    field('Nombre', 'name', 'text', g.name, 'required maxlength="80"') +
    '<label>Descripción<textarea name="description" maxlength="200" rows="2">' + esc(g.description || '') + '</textarea></label>' +
    field('Ícono (un emoji)', 'icon', 'text', g.icon || '🎯', 'maxlength="4"') +
    selectField('Categoría', 'category', CATEGORY_OPTIONS, g.category) +
    selectField('Frecuencia', 'freq', FREQ_OPTIONS, g.frequency.type) +
    selectField('Tipo de cumplimiento', 'kind', KIND_OPTIONS, g.kind) +
    '<label><input type="checkbox" name="nonneg" style="width:auto;min-height:auto" ' + (g.nonNegotiable ? 'checked' : '') + '> No negociable</label>' +
    '<label><input type="checkbox" name="carryOver" style="width:auto;min-height:auto" ' + (g.carryOver ? 'checked' : '') + '> Si no se cumple, arrastrar como pendiente al período siguiente (exige el doble o saltear manualmente)</label>' +
    field('Recordatorios (horas separadas por comas, ej: 09:00, 18:30)', 'reminders', 'text', (g.reminders || []).join(', '), 'maxlength="200"') +
    '<p class="eyebrow">Completá solo lo que corresponda al tipo elegido</p>' +
    field('Unidad (ej: ml, min, pasos, clientes)', 'unit', 'text', g.unit || '', 'maxlength="20"') +
    field('Meta (cantidad o duración)', 'target', 'number', g.target ?? '', 'min="0" step="1" inputmode="numeric"') +
    field('Meta progresiva: valor inicial', 'progFrom', 'number', g.progressive?.from ?? '', 'min="0" step="1" inputmode="numeric"') +
    field('Meta progresiva: valor final', 'progTo', 'number', g.progressive?.to ?? '', 'min="0" step="1" inputmode="numeric"') +
    field('Meta progresiva: en cuántas semanas', 'progWeeks', 'number', g.progressive?.weeks ?? '', 'min="1" step="1" inputmode="numeric"') +
    '<label>Sub-pasos, uno por línea (opcional: "Etiqueta | 09:00,15:00" para ponerle recordatorios a ese paso)<textarea name="subchecks" maxlength="600" rows="3" placeholder="Horas de sueño&#10;Ánimo | 22:00&#10;Estrés">' + esc(subchecksToLines(g.subchecks)) + '</textarea></label>' +
    selectField('Criterio para dar por cumplido', 'rule', RULE_OPTIONS, g.completionRule?.mode || 'all') +
    field('Mínimo de sub-pasos si el criterio es "mínimo"', 'ruleMin', 'number', g.completionRule?.min ?? '', 'min="1" step="1" inputmode="numeric"'),
    data => {
      const subchecks = parseSubchecksLines(data.get('subchecks') || '', g.subchecks || []);
      const kind = data.get('kind');
      const reminders = (data.get('reminders') || '').split(',').map(t => t.trim()).filter(t => TIME_RE.test(t));
      const patch = {
        name: data.get('name'), description: data.get('description'), icon: data.get('icon') || '🎯',
        category: data.get('category'), nonNegotiable: data.get('nonneg') === 'on', carryOver: data.get('carryOver') === 'on',
        frequency: { type: data.get('freq') }, kind, reminders,
        unit: data.get('unit') || '',
        target: data.get('target') ? Number(data.get('target')) : undefined,
        subchecks: kind === 'composite' ? subchecks : undefined,
        completionRule: kind === 'composite' ? { mode: data.get('rule'), min: data.get('ruleMin') ? Number(data.get('ruleMin')) : undefined } : undefined,
        progressive: kind === 'progressive-amount' ? { from: Number(data.get('progFrom') || 0), to: Number(data.get('progTo') || 0), weeks: Number(data.get('progWeeks') || 1) } : undefined,
      };
      if (kind === 'composite' && subchecks.length < 1) throw new Error('Agregá al menos un sub-paso.');
      if (goal) return change({ type: 'updateGoal', id: goal.id, patch }, 'Objetivo actualizado');
      return change({ type: 'addGoal', goal: patch }, 'Objetivo creado');
    }, goal?.id);
}

// ---------- registro de objetivos ----------
function toggleSimple(goalId) {
  return change({ type: 'toggleSimple', goalId, time: activeDate.getTime() });
}
function aiReminderExtra(goal) {
  const current = (goal.reminders || [])[0] || '';
  return '<div class="ai-reminder"><p class="eyebrow">Recordatorio</p>' +
    '<form id="ai-reminder-form"><input type="time" name="time" value="' + esc(current) + '">' +
    '<button class="ghost small" type="submit">Guardar horario</button></form></div>';
}
function wireAiReminder(goal) {
  const form = content.querySelector('#ai-reminder-form');
  if (!form) return;
  form.onsubmit = async e => {
    e.preventDefault();
    const time = new FormData(form).get('time');
    const reminders = time ? [time] : [];
    await run(() => change({ type: 'updateGoal', id: goal.id, patch: { reminders } }, reminders.length ? 'Recordatorio guardado' : 'Recordatorio quitado'));
  };
}
const renderNoteText = text => esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
let aiNoteToken = 0;
async function loadAiNote(goal) {
  const token = ++aiNoteToken;
  const periodKeyValue = periodKey(goal.frequency.type, activeDate);
  try {
    const text = await fetchAiNote(goal.aiAssist, periodKeyValue);
    if (token !== aiNoteToken) return;
    const box = content.querySelector('#ai-note');
    if (box) box.innerHTML = '<p class="eyebrow">Nota de IA</p><p>' + renderNoteText(text) + '</p>';
  } catch {
    if (token !== aiNoteToken) return;
    const box = content.querySelector('#ai-note');
    const fallback = dailySuggestion(goal.aiAssist, goal.frequency.type, activeDate);
    if (box) box.innerHTML = '<p class="eyebrow">Sugerencia (sin conexión con la IA)</p><p>' + esc(fallback) + '</p>';
  }
}
function openText(goalId) {
  const goal = state.goals.find(g => g.id === goalId);
  if (!goal) return;
  const entry = entriesOf(goal, activeDate)[0];
  const prior = [...new Set(state.entries.filter(e => e.goalId === goalId && !e.deleted && e.text).map(e => e.text))].slice(0, 8);
  open(goal.icon + ' ' + goal.name,
    (goal.aiAssist ? '<div class="suggestion" id="ai-note"><p class="eyebrow">Nota de IA</p><p>Generando…</p></div>' : '') +
    field(goal.name, 'text', 'text', entry?.text || '', 'required maxlength="120" list="prior-list"') +
    '<datalist id="prior-list">' + prior.map(t => '<option value="' + esc(t) + '">').join('') + '</datalist>' + note(entry?.note),
    data => change({ type: 'setText', goalId, text: data.get('text'), note: data.get('note'), time: activeDate.getTime() }, 'Registrado'),
    undefined,
    goal.aiAssist ? aiReminderExtra(goal) : '');
  if (goal.aiAssist) { loadAiNote(goal); wireAiReminder(goal); }
}
function openAmount(goalId) {
  const goal = state.goals.find(g => g.id === goalId);
  if (!goal) return;
  if (goal.aiAssist === 'english') return openEnglishGoal(goal);
  const progress = progressFor(goal, activeDate);
  const quantityUnit = !goal.unit || ['ml', 'min', 'pasos'].includes(goal.unit) ? null : goal.unit;
  if (!pickedSubtype || !(goal.subtypes || []).some(s => s.id === pickedSubtype)) pickedSubtype = goal.subtypes?.[0]?.id || null;
  const quick = goal.unit === 'ml' ? [100, 250, 500, 1000] : goal.unit === 'min' ? [1, 5, 10, 15] : goal.unit === 'pasos' ? [500, 1000, 2000] : quantityUnit ? [1] : [];
  open(goal.icon + ' ' + goal.name,
    field('Cantidad a sumar', 'amount', 'number', '', 'min="0" step="1" required inputmode="numeric"') + note(''),
    data => change({ type: 'addAmount', goalId, amount: data.get('amount'), subtype: pickedSubtype, note: data.get('note'), time: activeDate.getTime() }, 'Sumado'),
    undefined,
    (goal.aiAssist ? '<div class="suggestion" id="ai-note"><p class="eyebrow">Nota de IA</p><p>Generando…</p></div>' : '') +
    '<p>' + (progress.carry?.pending ? '⏳ Incluye lo pendiente de ' + PERIOD_PAST_LABEL[goal.frequency.type] + ' (meta duplicada). ' : '') +
    'Llevás <strong>' + progress.current + (goal.unit ? ' ' + goal.unit : '') + '</strong>' + (progress.target ? ' de ' + progress.target + (goal.unit ? ' ' + goal.unit : '') : '') + '.</p>' +
    (goal.subtypes ? '<div class="switch" id="subtype-switch">' + goal.subtypes.map(s => '<button type="button" data-action="pick-subtype" data-value="' + s.id + '" aria-pressed="' + (s.id === pickedSubtype) + '">' + esc(s.label) + '</button>').join('') + '</div>' : '') +
    (quick.length ? '<div class="grid-quick">' + quick.map(v => button('+' + v, 'quick-amount', 'ghost', goal.id + '|' + v)).join('') + '</div>' : '') +
    (goal.aiAssist ? aiReminderExtra(goal) : ''));
  if (goal.aiAssist) { loadAiNote(goal); wireAiReminder(goal); }
}

// ---------- inglés: evalúa el nivel con tests cortos antes de la práctica libre ----------
function openEnglishGoal(goal) {
  const wk = weekKey(activeDate);
  const weekEntries = state.entries.filter(e => e.goalId === goal.id && !e.deleted && weekKey(new Date(e.time)) === wk);
  if (!weekEntries.some(e => (e.note || '').startsWith('Test:'))) return openEnglishQuiz(goal);
  const progress = progressFor(goal, activeDate);
  open(goal.icon + ' ' + goal.name,
    field('Cantidad a sumar', 'amount', 'number', '', 'min="0" step="1" required inputmode="numeric"') + note(''),
    data => change({ type: 'addAmount', goalId: goal.id, amount: data.get('amount'), note: data.get('note'), time: activeDate.getTime() }, 'Sumado'),
    undefined,
    '<div class="suggestion"><p class="eyebrow">Práctica</p><p>Ya hiciste el test de esta semana. Practicá libremente con el material que prefieras (apps, series, lectura).</p></div>' +
    '<p>Llevás <strong>' + progress.current + ' min</strong>' + (progress.target ? ' de ' + progress.target + ' min' : '') + '.</p>' +
    '<div class="grid-quick">' + [1, 5, 10, 15].map(v => button('+' + v, 'quick-amount', 'ghost', goal.id + '|' + v)).join('') + '</div>' +
    aiReminderExtra(goal));
  wireAiReminder(goal);
}
function openEnglishQuiz(goal) {
  quizState = { goal, questions: englishQuizFor(activeDate), answers: new Array(3).fill(null) };
  renderQuizModal();
}
function renderQuizModal() {
  const { goal, questions, answers } = quizState;
  open(goal.icon + ' Test rápido de inglés',
    '<p>Una vez por semana, 3 preguntas cortas para ver en qué nivel estás. Respondé lo que te salga, no hace falta estudiar.</p>' +
    questions.map((q, qi) => '<div class="quiz-q"><p><strong>' + (qi + 1) + '.</strong> ' + esc(q.q) + '</p>' +
      '<div class="subchecks">' + q.options.map((opt, oi) =>
        '<button type="button" data-action="quiz-answer" data-value="' + qi + '|' + oi + '" aria-pressed="' + (answers[qi] === oi) + '">' + esc(opt) + '</button>').join('') + '</div></div>').join('') +
    '<div class="actions">' + button('Enviar', 'quiz-submit', 'primary') + '</div>' +
    aiReminderExtra(goal));
  const submitBtn = content.querySelector('[data-action="quiz-submit"]');
  if (submitBtn) submitBtn.disabled = answers.some(a => a === null);
  wireAiReminder(goal);
}

// ---------- calendario ----------
const PERIOD_TYPE_NAMES = { daily: 'diarios', weekly: 'semanales', monthly: 'mensuales', yearly: 'anuales' };
function renderCalendar() {
  const tabsHtml = '<div class="periodtabs">' + PERIOD_TYPE_LABELS.map(([v, l]) =>
    '<button type="button" data-action="set-cal-period" data-value="' + v + '" aria-pressed="' + (calPeriod === v) + '">' + l + '</button>').join('') + '</div>';
  root.innerHTML = '<div class="intro"><h1>Calendario</h1>' + tabsHtml + '</div>' +
    (calPeriod === 'daily' ? dailyCalendarBody() : calPeriod === 'weekly' ? weeklyCalendarBody()
      : calPeriod === 'monthly' ? monthlyCalendarBody() : yearlyCalendarBody());
}
function dailyCalendarBody() {
  const monthLabel = fmt(cal, { month: 'long', year: 'numeric' });
  const first = new Date(cal.getFullYear(), cal.getMonth(), 1);
  const startOffset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(cal.getFullYear(), cal.getMonth() + 1, 0).getDate();
  const today = dayKey(new Date());
  const daily = activeGoals('daily');
  const hasMarks = date => daily.some(g => state.entries.some(e => e.goalId === g.id && !e.deleted && e.period === date));
  const cells = [];
  for (let i = 0; i < startOffset; i++) cells.push('<span></span>');
  for (let d = 1; d <= daysInMonth; d++) {
    const date = dayKey(new Date(cal.getFullYear(), cal.getMonth(), d));
    cells.push('<button type="button" data-action="day" data-value="' + date + '" aria-pressed="' + (date === selected) + '" class="' + (hasMarks(date) ? 'has ' : '') + (date === today ? 'today' : '') + '">' + d + '</button>');
  }
  return '<section class="card"><div class="spread"><h2>' + monthLabel + '</h2><div class="actions">' + button('◀', 'cal-step', 'ghost', -1) + button('Hoy', 'cal-today') + button('▶', 'cal-step', 'ghost', 1) + '</div></div>' +
    '<div class="calendar">' + ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(d => '<small>' + d + '</small>').join('') + cells.join('') + '</div></section>' +
    '<section class="card"><h2>' + niceDay(selected) + '</h2>' + periodDetail('daily', selected, new Date(selected + 'T12:00')) + '</section>';
}
function weeklyCalendarBody() {
  const monthLabel = fmt(cal, { month: 'long', year: 'numeric' });
  const daysInMonth = new Date(cal.getFullYear(), cal.getMonth() + 1, 0).getDate();
  const weeks = [];
  const seen = new Set();
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(cal.getFullYear(), cal.getMonth(), d);
    const wk = weekKey(date);
    if (seen.has(wk)) continue;
    seen.add(wk);
    weeks.push(date);
  }
  const selectedWeek = weekKey(new Date(selected + 'T12:00'));
  const rows = weeks.map(repDate => {
    const start = periodStart('weekly', repDate);
    const end = addDays(start, 6);
    const label = fmt(start, { day: 'numeric', month: 'short' }) + ' – ' + fmt(end, { day: 'numeric', month: 'short' });
    return '<button type="button" class="weekrow' + (weekKey(repDate) === selectedWeek ? ' active' : '') + '" data-action="pick-week" data-value="' + dayKey(repDate) + '">' + label + '</button>';
  }).join('');
  const repDate = new Date(selected + 'T12:00');
  return '<section class="card"><div class="spread"><h2>' + monthLabel + '</h2><div class="actions">' + button('◀', 'cal-step', 'ghost', -1) + button('Hoy', 'cal-today') + button('▶', 'cal-step', 'ghost', 1) + '</div></div>' +
    '<div class="weeklist">' + rows + '</div></section>' +
    '<section class="card"><h2>Semana seleccionada</h2>' + periodDetail('weekly', weekKey(repDate), repDate) + '</section>';
}
function monthlyCalendarBody() {
  const year = cal.getFullYear();
  const selectedMonth = monthKey(new Date(selected + 'T12:00'));
  const months = Array.from({ length: 12 }, (_, i) => new Date(year, i, 1));
  const cells = months.map(m => '<button type="button" class="monthcell' + (monthKey(m) === selectedMonth ? ' active' : '') + '" data-action="pick-month" data-value="' + dayKey(m) + '">' + fmt(m, { month: 'short' }) + '</button>').join('');
  const repDate = new Date(selected + 'T12:00');
  return '<section class="card"><div class="spread"><h2>' + year + '</h2><div class="actions">' + button('◀', 'cal-step', 'ghost', -1) + button('Hoy', 'cal-today') + button('▶', 'cal-step', 'ghost', 1) + '</div></div>' +
    '<div class="monthgrid">' + cells + '</div></section>' +
    '<section class="card"><h2>Mes seleccionado</h2>' + periodDetail('monthly', monthKey(repDate), repDate) + '</section>';
}
function yearlyCalendarBody() {
  const repDate = new Date(selected + 'T12:00');
  return '<section class="card"><div class="spread"><h2>' + repDate.getFullYear() + '</h2><div class="actions">' + button('◀', 'cal-step', 'ghost', -1) + button('Hoy', 'cal-today') + button('▶', 'cal-step', 'ghost', 1) + '</div></div></section>' +
    '<section class="card"><h2>Objetivos anuales</h2>' + periodDetail('yearly', yearKey(repDate), repDate) + '</section>';
}
function periodDetail(periodType, periodKeyValue, referenceDate) {
  const goals = activeGoals(periodType);
  if (!goals.length) return '<p class="empty">Todavía no hay objetivos ' + PERIOD_TYPE_NAMES[periodType] + '.</p>';
  return goals.map(g => {
    const entries = state.entries.filter(e => e.goalId === g.id && !e.deleted && e.period === periodKeyValue);
    const progress = computeProgress(g, entries, referenceDate);
    const status = progress.done ? '✓ cumplido' : progress.partial ? progress.current + '/' + progress.target : (g.kind === 'mood' ? 'Sin registrar' : 'No registrado');
    const extra = g.kind === 'mood' && progress.mood ? ' · ' + (MOOD_OPTIONS.find(m => m.id === progress.mood)?.label || '') : '';
    return '<div class="row"><div><h3>' + g.icon + ' ' + esc(g.name) + '</h3><p>' + status + extra + (entries[0]?.note ? ' · ' + esc(entries[0].note) : '') + '</p></div>' +
      (entries.length ? button('Eliminar', 'delete-entry', 'danger', entries[0].id) : '') + '</div>';
  }).join('');
}

// ---------- estadísticas ----------
function ratioLastNDays(goal, n) {
  let doneCount = 0;
  for (let i = 0; i < n; i++) {
    const date = addDays(new Date(), -i);
    if (progressFor(goal, date).done) doneCount++;
  }
  return pct(doneCount, n);
}
function renderStats() {
  const today = new Date();
  const daily = activeGoals('daily');
  const todayProgress = daily.map(g => progressFor(g, today));
  const todayRatio = pct(todayProgress.filter(p => p.done).length, daily.length || 1);
  const generalStreak = daily.length ? Math.min(...daily.map(g => computeStreak(g, state.entries, today))) : 0;
  const byCategory = {};
  for (const g of daily) {
    byCategory[g.category] ??= [];
    byCategory[g.category].push(ratioLastNDays(g, 30));
  }
  root.innerHTML = '<div class="intro"><h1>Estadísticas</h1></div>' +
    '<section class="card"><div class="statbar"><div class="row2"><span>Cumplimiento de hoy</span><strong>' + todayRatio + '%</strong></div><div class="bar"><span style="width:' + todayRatio + '%"></span></div>' +
    '<div class="row2"><span>Racha general</span><strong>' + generalStreak + (generalStreak === 1 ? ' día' : ' días') + '</strong></div></div></section>' +
    '<section class="card"><h2>Por categoría (últimos 30 días)</h2>' + Object.entries(byCategory).map(([cat, vals]) => {
      const avg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
      return '<div class="statbar"><div class="row2"><span>' + CATEGORY_LABELS[cat] + '</span><strong>' + avg + '%</strong></div><div class="bar"><span style="width:' + avg + '%;background:' + CATEGORY_COLORS[cat] + '"></span></div></div>';
    }).join('') + (Object.keys(byCategory).length ? '' : '<p class="empty">Todavía no hay datos suficientes.</p>') + '</section>' +
    '<section class="card"><h2>Por objetivo</h2>' + state.goals.filter(g => g.active).map(g => {
      const streak = computeStreak(g, state.entries, today);
      const thirty = g.frequency.type === 'daily' ? ratioLastNDays(g, 30) + '% en 30 días' : '';
      return '<div class="row"><div><h3>' + g.icon + ' ' + esc(g.name) + '</h3><p>Racha: ' + streak + (streak === 1 ? ' período' : ' períodos') + (thirty ? ' · ' + thirty : '') + '</p></div></div>';
    }).join('') + '</section>';
}

// ---------- ajustes ----------
function settingsModal() {
  const s = state.settings;
  const hasBackup = !!(s.backupId && s.backupSecret);
  open('Ajustes',
    '<p class="eyebrow">Apariencia</p>' +
    '<div class="switch">' + [['system', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']].map(([v, l]) =>
      '<button type="button" data-action="set-theme" data-value="' + v + '" aria-pressed="' + (s.theme === v) + '">' + l + '</button>').join('') + '</div>',
    null, undefined,
    '<div class="actions backup"><h3>Recordatorios</h3>' +
    '<p><small>Avisan mientras tengas Metas abierta o recién usada. En iPhone no son confiables con la app totalmente cerrada.</small></p>' +
    '<div class="actions">' + button(s.remindersEnabled ? 'Desactivar recordatorios' : 'Activar recordatorios', 'toggle-reminders') + '</div></div>' +
    '<div class="actions backup"><h3>Copia de seguridad automática</h3>' +
    (hasBackup
      ? '<p>Respaldo activo. Código: <strong>' + s.backupId + '</strong></p>' +
        '<p><small>Guardá también la clave secreta en un lugar seguro (Notas, llavero) por si necesitás restaurar en otro iPhone: <code>' + s.backupSecret + '</code></small></p>' +
        '<div class="actions">' + button('Sincronizar ahora', 'backup-now') + button(s.autoBackup ? 'Desactivar automático' : 'Activar automático', 'toggle-autobackup') + '</div>'
      : '<p>Genera un código y una clave para guardar una copia cifrada en la nube automáticamente.</p>' +
        '<div class="actions">' + button('Activar copia de seguridad', 'setup-backup', 'primary') + '</div>') +
    '</div>' +
    '<div class="actions backup"><h3>Restaurar en otro iPhone</h3>' +
    '<form id="restore-form"><label>Código<input name="id" required></label><label>Clave secreta<input name="secret" required></label><p class="error" hidden></p><button class="primary">Restaurar</button></form></div>' +
    '<div class="actions backup"><h3>Copia manual</h3><button type="button" class="ghost" data-action="export">Exportar archivo</button>' +
    '<button type="button" class="ghost" data-action="import">Restaurar archivo</button></div><input type="file" id="import-file" accept="application/json" hidden>');
  content.querySelector('#import-file').onchange = handleImportFile;
  const restoreForm = content.querySelector('#restore-form');
  restoreForm.onsubmit = async e => {
    e.preventDefault();
    const data = new FormData(restoreForm);
    await run(async () => {
      const restored = await backup.pullBackup(data.get('id').trim(), data.get('secret').trim());
      state = restored;
      await storage.save(state);
      modal.close();
      render();
      notify('Diario restaurado desde la copia de seguridad');
    }, restoreForm);
  };
}
function exportBackup() {
  const blob = new Blob([JSON.stringify(state)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'metas-copia-' + dayKey(new Date()) + '.json';
  a.click();
  URL.revokeObjectURL(url);
}
async function handleImportFile(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || !Array.isArray(parsed.goals) || !Array.isArray(parsed.entries)) throw new Error('El archivo no es una copia de seguridad válida de Metas.');
    pendingImport = parsed;
    open('Restaurar copia de seguridad',
      '<p>Este archivo contiene <strong>' + parsed.goals.length + '</strong> objetivos y <strong>' + parsed.entries.length + '</strong> registros.</p>' +
      '<p><strong>Esto reemplazará todo lo guardado en este iPhone.</strong> No se puede deshacer.</p>' +
      '<div class="actions">' + button('Reemplazar y restaurar', 'confirm-import', 'danger') + button('Cancelar', 'close') + '</div>');
  } catch (error) {
    notify(error.message || 'No se pudo leer el archivo.');
  }
}
function applyTheme() {
  document.documentElement.dataset.theme = state.settings.theme === 'system' ? '' : state.settings.theme;
}

// ---------- recordatorios locales (solo funcionan con la app abierta o recién usada) ----------
function aiNotificationBody(goal, date) {
  if (!goal.aiAssist) return goal.description || 'Todavía no lo registraste hoy.';
  if (goal.aiAssist === 'english') {
    const wk = weekKey(date);
    const hasQuiz = state.entries.some(e => e.goalId === goal.id && !e.deleted && weekKey(new Date(e.time)) === wk && (e.note || '').startsWith('Test:'));
    return hasQuiz ? 'Practicá un rato con el material que prefieras.' : 'Tocá para hacer el test rápido de esta semana.';
  }
  return dailySuggestion(goal.aiAssist, goal.frequency.type, date) || goal.description || 'Todavía no lo registraste hoy.';
}
const firedReminders = new Set();
function checkReminders() {
  if (!state.settings.remindersEnabled || !('Notification' in window) || Notification.permission !== 'granted') return;
  const now = new Date();
  const hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  const todayKey = dayKey(now);
  const fire = (key, title, body) => {
    const fireKey = key + '|' + todayKey + '|' + hhmm;
    if (firedReminders.has(fireKey)) return;
    firedReminders.add(fireKey);
    navigator.serviceWorker?.ready.then(reg => reg.showNotification(title, { body, icon: './icon-192.png', tag: fireKey })).catch(() => {});
  };
  for (const goal of state.goals) {
    if (!goal.active) continue;
    const progress = progressFor(goal, now);
    if (goal.kind === 'composite') {
      const doneIds = progress.doneIds || new Set();
      for (const s of goal.subchecks || []) {
        if (doneIds.has(s.id)) continue;
        if ((s.reminders || []).includes(hhmm)) fire(goal.id + '|' + s.id, goal.icon + ' ' + goal.name, s.label);
      }
      if (!progress.done && (goal.reminders || []).includes(hhmm)) fire(goal.id, goal.icon + ' ' + goal.name, goal.description || 'Todavía no lo completaste hoy.');
    } else if (!progress.done && (goal.reminders || []).includes(hhmm)) {
      fire(goal.id, goal.icon + ' ' + goal.name, aiNotificationBody(goal, now));
    }
  }
}
setInterval(checkReminders, 30000);

// ---------- dispatch ----------
function dispatch(action, value) {
  switch (action) {
    case 'start': return run(() => change({ type: 'seed' }, 'Listo, ¡empecemos!'));
    case 'new-goal': goalForm(null); break;
    case 'add-missing-defaults': return run(() => change({ type: 'addMissingGoals', goals: defaultGoals(Date.now()) }, 'Objetivos agregados'));
    case 'edit-goal': goalForm(state.goals.find(g => g.id === value)); break;
    case 'archive-goal': return run(async () => { await change({ type: 'updateGoal', id: value, patch: { active: false } }); modal.close(); });
    case 'toggle-goal-active': { const g = state.goals.find(g => g.id === value); return run(() => change({ type: 'updateGoal', id: value, patch: { active: !g.active } })); }
    case 'toggle-simple-goal': return run(() => toggleSimple(value));
    case 'dismiss-carryover': {
      const goal = state.goals.find(g => g.id === value);
      const carry = goal && carryOverStatus(goal, state.entries, state.dismissals, new Date());
      if (!carry?.pending) break;
      return run(() => change({ type: 'dismissCarryOver', goalId: value, period: carry.missedPeriod }, 'Pendiente salteado'));
    }
    case 'open-text': openText(value); break;
    case 'open-amount': openAmount(value); break;
    case 'pick-subtype': {
      pickedSubtype = value;
      content.querySelectorAll('#subtype-switch button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === value)));
      break;
    }
    case 'quick-amount': {
      const [goalId, amount] = value.split('|');
      return run(async () => { await change({ type: 'addAmount', goalId, amount: Number(amount), subtype: pickedSubtype, time: activeDate.getTime() }, 'Sumado'); modal.close(); });
    }
    case 'toggle-subcheck': {
      const [goalId, subcheckId] = value.split('|');
      return run(() => change({ type: 'toggleSubcheck', goalId, subcheckId, time: activeDate.getTime() }));
    }
    case 'set-mood': {
      const [goalId, mood] = value.split('|');
      return run(() => change({ type: 'setMood', goalId, mood, time: activeDate.getTime() }));
    }
    case 'quiz-answer': {
      const [qi, oi] = value.split('|').map(Number);
      if (quizState) { quizState.answers[qi] = oi; renderQuizModal(); }
      break;
    }
    case 'quiz-submit': {
      if (!quizState || quizState.answers.some(a => a === null)) break;
      const { goal, questions, answers } = quizState;
      const score = questions.reduce((s, q, i) => s + (answers[i] === q.answer ? 1 : 0), 0);
      return run(async () => {
        await change({ type: 'addAmount', goalId: goal.id, amount: goal.target || 5, note: 'Test: ' + score + '/' + questions.length, time: activeDate.getTime() }, 'Test enviado: ' + score + '/' + questions.length);
        quizState = null;
        modal.close();
      });
    }
    case 'delete-entry': {
      if (confirm('¿Eliminar este registro?')) return run(async () => { await change({ type: 'deleteEntry', id: value }, 'Eliminado'); });
      break;
    }
    case 'set-home-period': homePeriod = value; homeDate = new Date(); renderHome(); break;
    case 'home-step': stepHomeDate(Number(value)); renderHome(); break;
    case 'home-today': homeDate = new Date(); renderHome(); break;
    case 'set-cal-period': calPeriod = value; selected = dayKey(new Date()); cal = new Date(selected + 'T12:00'); renderCalendar(); break;
    case 'cal-step': {
      const n = Number(value);
      cal = (calPeriod === 'monthly' || calPeriod === 'yearly') ? new Date(cal.getFullYear() + n, cal.getMonth(), 1) : new Date(cal.getFullYear(), cal.getMonth() + n, 1);
      selected = dayKey(cal);
      renderCalendar();
      break;
    }
    case 'cal-today': selected = dayKey(new Date()); cal = new Date(selected + 'T12:00'); renderCalendar(); break;
    case 'pick-week': selected = value; renderCalendar(); break;
    case 'pick-month': selected = value; renderCalendar(); break;
    case 'day': selected = value; renderCalendar(); break;
    case 'set-theme': return run(async () => { await change({ type: 'setSetting', key: 'theme', value }); applyTheme(); settingsModal(); });
    case 'toggle-reminders': return run(async () => {
      const next = !state.settings.remindersEnabled;
      if (next && 'Notification' in window) {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') { notify('Necesitás permitir las notificaciones para activar los recordatorios.'); settingsModal(); return; }
      }
      await change({ type: 'setSetting', key: 'remindersEnabled', value: next });
      settingsModal();
    });
    case 'setup-backup': return run(async () => {
      const creds = backup.generateCredentials();
      await change({ type: 'setSetting', key: 'backupId', value: creds.id });
      await change({ type: 'setSetting', key: 'backupSecret', value: creds.secret });
      await change({ type: 'setSetting', key: 'autoBackup', value: true });
      settingsModal();
      try { await backup.pushBackup(state); notify('Copia de seguridad activada'); }
      catch { notify('Código generado, pero no se pudo conectar con el servidor de copias todavía.'); }
    });
    case 'toggle-autobackup': return run(() => change({ type: 'setSetting', key: 'autoBackup', value: !state.settings.autoBackup }).then(settingsModal));
    case 'backup-now': return run(async () => { await backup.pushBackup(state); notify('Copia de seguridad actualizada'); });
    case 'export': exportBackup(); break;
    case 'import': content.querySelector('#import-file').click(); break;
    case 'confirm-import': return run(async () => {
      state = pendingImport;
      await storage.save(state);
      pendingImport = null;
      modal.close();
      applyTheme();
      render();
      notify('Restaurado desde la copia de seguridad');
    });
    case 'close': modal.close(); break;
  }
}
document.addEventListener('click', e => {
  const target = e.target.closest('[data-action]');
  if (target) dispatch(target.dataset.action, target.dataset.value);
});
settingsBtn.addEventListener('click', () => settingsModal());
window.addEventListener('hashchange', render);

(async () => {
  try {
    state = await storage.load();
    applyTheme();
    render();
  } catch {
    root.innerHTML = '<section class="card"><h1>No se pudo abrir Metas</h1><p>Cerrá y volvé a abrir la app. Si el problema sigue, revisá el espacio libre del iPhone.</p></section>';
    return;
  }
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
      reg.update().catch(() => {});
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
    } catch {}
  }
})();
