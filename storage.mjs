import { periodKey, defaultGoals, uid } from './goals.mjs';

const DB_NAME = 'metas';
const STORE = 'local';
const WORKSPACE_KEY = 'metas-workspace';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
let dbPromise;
const db = () => dbPromise ??= openDb();
const keyFor = workspace => workspace === 'trabajo' ? 'state:trabajo' : 'state';

export function getActiveWorkspace() {
  try { return localStorage.getItem(WORKSPACE_KEY) === 'trabajo' ? 'trabajo' : 'personal'; } catch { return 'personal'; }
}
export function setActiveWorkspace(workspace) {
  try { localStorage.setItem(WORKSPACE_KEY, workspace); } catch {}
}

export async function load(workspace = 'personal') {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = d.transaction(STORE).objectStore(STORE).get(keyFor(workspace));
    req.onsuccess = () => resolve(migrate(req.result, workspace));
    req.onerror = () => reject(req.error);
  });
}
function migrate(state, workspace) {
  if (!state) {
    const empty = emptyState();
    if (workspace === 'trabajo') empty.profile = { createdAt: Date.now() };
    return empty;
  }
  const merged = { ...emptyState(), ...state, settings: { ...emptyState().settings, ...state.settings } };
  merged.goals = merged.goals.map(g => {
    if (g.name.trim().toLowerCase() === 'registro de salud' && g.active) return { ...g, active: false };
    if ('aiAssist' in g) { const { aiAssist, ...rest } = g; return rest; }
    return g;
  });
  return merged;
}
export async function save(state, workspace = 'personal') {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(state, keyFor(workspace));
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}

export function emptyState() {
  return { profile: null, goals: [], entries: [], dismissals: [], notes: [], tasks: [], settings: { theme: 'system', autoBackup: false, backupKey: null, lastBackupAt: null, remindersEnabled: false } };
}

const clean = (value, max = 200) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const num = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function findOpenEntry(state, goalId, period) {
  return state.entries.find(e => e.goalId === goalId && e.period === period && !e.deleted);
}

export function commit(state, action) {
  const time = action.time ?? Date.now();
  const goals = state.goals, entries = state.entries;

  switch (action.type) {
    case 'seed': {
      if (goals.length) return state;
      return { ...state, profile: state.profile || { createdAt: time }, goals: defaultGoals(time) };
    }
    case 'toggleSimple': {
      const goal = goals.find(g => g.id === action.goalId);
      if (!goal) return state;
      const period = periodKey(goal.frequency.type, new Date(time));
      const existing = findOpenEntry(state, goal.id, period);
      if (existing) return { ...state, entries: entries.map(e => e.id === existing.id ? { ...e, deleted: true } : e) };
      return { ...state, entries: [...entries, { id: uid(), goalId: goal.id, period, time, kind: 'simple' }] };
    }

    case 'addAmount': {
      const goal = goals.find(g => g.id === action.goalId);
      if (!goal) return state;
      const period = periodKey(goal.frequency.type, new Date(time));
      const amount = Math.max(0, num(action.amount));
      if (!amount) return state;
      const entry = { id: uid(), goalId: goal.id, period, time, kind: 'amount', amount, subtype: clean(action.subtype, 30), note: clean(action.note, 200) };
      return { ...state, entries: [...entries, entry] };
    }

    case 'setText': {
      const goal = goals.find(g => g.id === action.goalId);
      if (!goal) return state;
      const text = clean(action.text, 120);
      const period = periodKey(goal.frequency.type, new Date(time));
      const existing = findOpenEntry(state, goal.id, period);
      if (!text) {
        if (existing) return { ...state, entries: entries.map(e => e.id === existing.id ? { ...e, deleted: true } : e) };
        return state;
      }
      if (existing) return { ...state, entries: entries.map(e => e.id === existing.id ? { ...e, text, note: clean(action.note, 200), time } : e) };
      return { ...state, entries: [...entries, { id: uid(), goalId: goal.id, period, time, kind: 'text', text, note: clean(action.note, 200) }] };
    }

    case 'undoPeriod': {
      const goal = goals.find(g => g.id === action.goalId);
      if (!goal) return state;
      const period = periodKey(goal.frequency.type, new Date(time));
      const ids = new Set(entries.filter(e => e.goalId === goal.id && e.period === period && !e.deleted).map(e => e.id));
      if (!ids.size) return state;
      return { ...state, entries: entries.map(e => ids.has(e.id) ? { ...e, deleted: true } : e) };
    }

    case 'setNote': {
      const goal = goals.find(g => g.id === action.goalId);
      if (!goal) return state;
      const period = periodKey(goal.frequency.type, new Date(time));
      const notes = state.notes || [];
      const existing = notes.find(n => n.goalId === goal.id && n.period === period);
      const text = clean(action.text, 500);
      if (!text) return existing ? { ...state, notes: notes.filter(n => n.id !== existing.id) } : state;
      if (existing) return { ...state, notes: notes.map(n => n.id === existing.id ? { ...n, text, time } : n) };
      return { ...state, notes: [...notes, { id: uid(), goalId: goal.id, period, text, time }] };
    }

    case 'toggleSubcheck': {
      const goal = goals.find(g => g.id === action.goalId);
      if (!goal) return state;
      const period = periodKey(goal.frequency.type, new Date(time));
      const existing = findOpenEntry(state, goal.id, period);
      const already = existing?.subchecks?.includes(action.subcheckId);
      const nextSub = already
        ? (existing.subchecks || []).filter(id => id !== action.subcheckId)
        : [...(existing?.subchecks || []), action.subcheckId];
      if (existing) return { ...state, entries: entries.map(e => e.id === existing.id ? { ...e, subchecks: nextSub, time } : e) };
      return { ...state, entries: [...entries, { id: uid(), goalId: goal.id, period, time, kind: 'composite', subchecks: nextSub }] };
    }

    case 'setMood': {
      const goal = goals.find(g => g.id === action.goalId);
      if (!goal) return state;
      const period = periodKey(goal.frequency.type, new Date(time));
      const existing = findOpenEntry(state, goal.id, period);
      if (existing && existing.mood === action.mood) return { ...state, entries: entries.map(e => e.id === existing.id ? { ...e, deleted: true } : e) };
      if (existing) return { ...state, entries: entries.map(e => e.id === existing.id ? { ...e, mood: action.mood, time } : e) };
      return { ...state, entries: [...entries, { id: uid(), goalId: goal.id, period, time, kind: 'mood', mood: action.mood }] };
    }

    case 'updateEntry':
      return { ...state, entries: entries.map(e => e.id === action.id ? { ...e, ...action.patch, editedAt: time } : e) };

    case 'addGoal': {
      const order = goals.length ? Math.max(...goals.map(g => g.order ?? 0)) + 1 : 0;
      return { ...state, goals: [...goals, { ...action.goal, id: uid(), order, active: true, createdAt: time }] };
    }
    case 'updateGoal':
      return { ...state, goals: goals.map(g => g.id === action.id ? { ...g, ...action.patch } : g) };

    case 'deleteGoal': {
      const id = action.id;
      if (!goals.some(g => g.id === id)) return state;
      return {
        ...state,
        goals: goals.filter(g => g.id !== id),
        entries: entries.filter(e => e.goalId !== id),
        dismissals: (state.dismissals || []).filter(d => d.goalId !== id),
      };
    }

    case 'purgeArchivedGoals': {
      const archivedIds = new Set(goals.filter(g => !g.active).map(g => g.id));
      if (!archivedIds.size) return state;
      return {
        ...state,
        goals: goals.filter(g => g.active),
        entries: entries.filter(e => !archivedIds.has(e.goalId)),
        dismissals: (state.dismissals || []).filter(d => !archivedIds.has(d.goalId)),
      };
    }

    case 'moveGoal': {
      const goal = goals.find(g => g.id === action.id);
      if (!goal) return state;
      const group = goals.filter(g => g.frequency.type === goal.frequency.type).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const idx = group.findIndex(g => g.id === goal.id);
      const targetIdx = idx + action.direction;
      if (targetIdx < 0 || targetIdx >= group.length) return state;
      const other = group[targetIdx];
      const order1 = goal.order ?? 0, order2 = other.order ?? 0;
      return { ...state, goals: goals.map(g => g.id === goal.id ? { ...g, order: order2 } : g.id === other.id ? { ...g, order: order1 } : g) };
    }

    case 'addMissingGoals': {
      const existingNames = new Set(goals.map(g => g.name.trim().toLowerCase()));
      const toAdd = (action.goals || []).filter(g => !existingNames.has(g.name.trim().toLowerCase()));
      if (!toAdd.length) return state;
      let order = goals.length ? Math.max(...goals.map(g => g.order ?? 0)) + 1 : 0;
      const added = toAdd.map(g => ({ ...g, id: uid(), order: order++, active: true, createdAt: time }));
      return { ...state, goals: [...goals, ...added] };
    }

    case 'dismissCarryOver': {
      const dismissals = state.dismissals || [];
      if (dismissals.some(d => d.goalId === action.goalId && d.period === action.period)) return state;
      return { ...state, dismissals: [...dismissals, { goalId: action.goalId, period: action.period }] };
    }

    case 'addTask': {
      const text = clean(action.text, 120);
      if (!text) return state;
      const reminders = (action.reminders || []).filter(t => TIME_RE.test(t));
      const tasks = state.tasks || [];
      return { ...state, tasks: [...tasks, { id: uid(), text, period: action.period, reminders, done: false, doneAt: null, createdAt: time }] };
    }
    case 'toggleTask': {
      const tasks = state.tasks || [];
      return { ...state, tasks: tasks.map(t => t.id === action.id ? { ...t, done: !t.done, doneAt: !t.done ? time : null } : t) };
    }
    case 'deleteTask': {
      const tasks = state.tasks || [];
      return { ...state, tasks: tasks.filter(t => t.id !== action.id) };
    }

    case 'setSetting':
      return { ...state, settings: { ...state.settings, [action.key]: action.value } };

    default:
      return state;
  }
}
