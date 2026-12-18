import type { DayCtx, TaskDef } from '../data/tasks';

// Liste des tâches du jour : calcul PUR (créneaux, état, priorité), sans appel système ni store.
// Testé par `npm run test:tasks`. La mémoire (tâches cochées) est dans lib/tasks.ts.
// Le « jour » va de Fajr à Fajr : à 1 h du matin, le Witr et les adhkar du coucher comptent encore
// pour la veille.

export type TaskState = 'later' | 'open' | 'urgent' | 'missed' | 'done';

export type DayTask = {
  id: string;
  def: TaskDef;
  start: number;
  urgentAt: number;
  end: number;
  /** Jours précédents consécutifs où la tâche a été manquée (0…7) */
  missStreak: number;
  /** Importance de base + 1 par jour manqué d'affilée (au plus +2) */
  importance: number;
};

export type DayPlan = { key: string; from: number; to: number; tasks: DayTask[] };

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type Times = Record<'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha', Date>;

/** Jour et mois de l'hégire (Umm al-Qura) si le moteur JS les connaît */
export function hijriParts(date: Date): { day: number; month: number } | null {
  try {
    const f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric' });
    if (!f.resolvedOptions().calendar?.startsWith('islamic')) return null;
    const parts = f.formatToParts(date);
    const day = Number(parts.find(p => p.type === 'day')?.value);
    const month = Number(parts.find(p => p.type === 'month')?.value);
    return day && month ? { day, month } : null;
  } catch {
    return null;
  }
}

export function dayCtx(date: Date, timesFor: (d: Date) => Times | null): DayCtx | null {
  const noon = new Date(date);
  noon.setHours(12, 0, 0, 0);
  const t = timesFor(noon);
  if (!t) return null;
  const next = new Date(noon);
  next.setDate(next.getDate() + 1);
  const tn = timesFor(next);
  const nextFajr = tn ? tn.fajr.getTime() : t.fajr.getTime() + 24 * 3600_000;
  const h = hijriParts(noon);
  return {
    date: noon,
    weekday: noon.getDay(),
    hijriDay: h?.day ?? null,
    hijriMonth: h?.month ?? null,
    t: { fajr: +t.fajr, sunrise: +t.sunrise, dhuhr: +t.dhuhr, asr: +t.asr, maghrib: +t.maghrib, isha: +t.isha },
    nextFajr,
    midnight: Math.round(+t.maghrib + (nextFajr - +t.maghrib) / 2),
  };
}

function window(def: TaskDef, ctx: DayCtx) {
  const w = def.window(ctx);
  if (!w) return null;
  const [start, end] = w;
  const len = end - start;
  const urgentAt = def.urgentAt ? def.urgentAt(ctx) : end - Math.min(3 * 3600_000, Math.max(20 * 60_000, len / 4));
  return { start, end, urgentAt: Math.max(start, Math.min(end, urgentAt)) };
}

/**
 * Tâches d'un jour (créneaux, importance augmentée par les jours manqués d'affilée).
 * `since` : premier jour suivi (avant, rien n'est compté comme manqué).
 */
export function buildDay(date: Date, opts: { defs: TaskDef[]; timesFor: (d: Date) => Times | null; enabled: Record<string, boolean>; done: Record<string, string[]>; since: string }): DayPlan | null {
  const ctx = dayCtx(date, opts.timesFor);
  if (!ctx) return null;
  const key = dayKey(ctx.date);
  const tasks: DayTask[] = [];
  // Contexte des jours précédents (calculé une fois) : 4 semaines pour les tâches hebdomadaires
  const past: { key: string; ctx: DayCtx | null }[] = [];
  for (let back = 1; back <= 28; back++) {
    const d = new Date(ctx.date);
    d.setDate(d.getDate() - back);
    const k = dayKey(d);
    if (k < opts.since) break;
    past.push({ key: k, ctx: dayCtx(d, opts.timesFor) });
  }
  for (const def of opts.defs) {
    if (!(opts.enabled[def.id] ?? def.defaultOn)) continue;
    const w = window(def, ctx);
    if (!w) continue;
    // Jours manqués d'affilée : on remonte tant que la tâche s'appliquait et n'a pas été faite
    let missStreak = 0;
    for (const { key: k, ctx: pc } of past) {
      if (!pc || !def.window(pc)) continue; // pas concernée ce jour-là (ex. vendredi) : on saute
      if (opts.done[k]?.includes(def.id) || missStreak >= 7) break;
      missStreak++;
    }
    tasks.push({ id: def.id, def, ...w, missStreak, importance: def.importance + Math.min(2, missStreak) });
  }
  return { key, from: ctx.t.fajr, to: ctx.nextFajr, tasks };
}

export function stateOf(task: DayTask, now: number, done: boolean): TaskState {
  if (done) return 'done';
  if (now < task.start) return 'later';
  if (now >= task.end) return 'missed';
  if (now >= task.urgentAt) return 'urgent';
  return 'open';
}

/** Priorité d'affichage : prière obligatoire manquée (à rattraper) d'abord, puis urgent, ouvert… */
export function score(task: DayTask, state: TaskState): number {
  const imp = task.importance;
  switch (state) {
    case 'missed':
      return task.def.kind === 'fard' ? 100 + imp : 5 + imp / 10;
    case 'urgent':
      return 60 + imp * 5;
    case 'open':
      return 30 + imp * 5;
    case 'later':
      return 10 + imp;
    case 'done':
      return 0;
  }
}

export function sortTasks(tasks: DayTask[], now: number, done: string[]) {
  return tasks
    .map(task => ({ task, state: stateOf(task, now, done.includes(task.id)) }))
    .sort((a, b) => score(b.task, b.state) - score(a.task, a.state) || a.task.end - b.task.end);
}

/** Jour en cours au sens « Fajr à Fajr » : avant Fajr, c'est encore la veille. */
export function currentDay(now: Date, timesFor: (d: Date) => Times | null): Date {
  const t = timesFor(now);
  if (t && now < t.fajr) {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    return y;
  }
  return now;
}
