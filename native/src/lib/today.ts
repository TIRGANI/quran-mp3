import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { getT } from '@/i18n';
import { Alerts } from '@/lib/alerts';
import { chapterProgress, getChapter as getAdhkarChapter, useAdhkar } from '@/lib/adhkar';
import { fmtClock, timesFor, usePrayer } from '@/lib/prayer';
import { allDefs, buildDay, currentDay, dayKey, sortTasks, stateOf, useTasks, type DayPlan, type DayTask, type TaskState } from '@/lib/tasks';
import { rangeRead, useReading } from '@/stores/reading';
import { useSettings } from '@/stores/settings';

// Tâches du jour côté app : heure qui avance, couleurs, cases cochées automatiquement
// (wird, adhkar terminés) et synchronisation avec les widgets Android.

/** Couleurs par état : la tâche change de couleur quand le temps passe sans qu'elle soit faite */
export const STATE_COLORS: Record<TaskState, string> = {
  later: '#8A8F8C', // gris : pas encore commencée
  open: '#B68D3C', // or : à faire
  urgent: '#E07A1F', // orange : bientôt trop tard
  missed: '#C0392B', // rouge : manquée
  done: '#2E8B57', // vert : faite
};
export const ESCALATED = '#C0392B';

export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    const sub = AppState.addEventListener('change', s => s === 'active' && setNow(Date.now()));
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [intervalMs]);
  return now;
}

const tf = (d: Date) => timesFor(d);

export function planFor(date: Date): DayPlan | null {
  const { enabled, done, since, custom } = useTasks.getState();
  return buildDay(date, {
    defs: allDefs(custom),
    timesFor: tf,
    enabled,
    done,
    since,
  });
}

/** Plan du jour en cours (Fajr → Fajr), recalculé quand les réglages ou les cases changent. */
export function useTodayPlan(now: number) {
  const place = usePrayer(s => s.place);
  const method = usePrayer(s => s.method);
  const hanafi = usePrayer(s => s.hanafi);
  const offsets = usePrayer(s => s.offsets);
  const enabled = useTasks(s => s.enabled);
  const done = useTasks(s => s.done);
  const since = useTasks(s => s.since);
  const custom = useTasks(s => s.custom);
  const day = place ? dayKey(currentDay(new Date(now), tf)) : null;
  const plan = useMemo(
    () =>
      day
        ? buildDay(new Date(`${day}T12:00:00`), {
            defs: allDefs(custom),
            timesFor: tf,
            enabled,
            done,
            since,
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [day, place, method, hanafi, offsets, enabled, done, since, custom],
  );
  const doneIds = plan ? (done[plan.key] ?? []) : [];
  return {
    plan,
    doneIds,
    sorted: plan ? sortTasks(plan.tasks, now, doneIds) : [],
  };
}

/** Texte d'état sous le titre : « jusqu'à 16:00 », « commence à 13:00 », « manquée — à rattraper »… */
export function stateText(task: DayTask, state: TaskState): string {
  const t = getT();
  const clock = (ms: number) => fmtClock(new Date(ms));
  switch (state) {
    case 'done':
      return t.taskDone;
    case 'later':
      return t.taskStarts(clock(task.start));
    case 'open':
      return t.taskUntil(clock(task.end));
    case 'urgent':
      return t.taskUrgent(clock(task.end));
    case 'missed':
      return task.def.kind === 'fard' ? t.taskMissedFard : t.taskMissed;
  }
}

// --- Cases cochées automatiquement ---

const ADHKAR_TASKS: Record<number, string> = {
  28: 'sleep',
  25: 'afterPrayer',
  129: 'istighfar',
};

function tickNow(id: string) {
  const day = currentDay(new Date(), tf);
  const key = dayKey(day);
  if (!useTasks.getState().done[key]?.includes(id)) useTasks.getState().toggle(key, id, true);
}

/**
 * Tâche du jour liée à un chapitre d'adhkar. Le chapitre 27 sert au matin et au soir : celui dont
 * c'est l'heure, sinon le dernier commencé.
 */
export function adhkarTask(chapterId: number, prefer?: string): { key: string; id: string } | null {
  const plan = planFor(currentDay(new Date(), tf));
  if (!plan) return null;
  const now = Date.now();
  const has = (id: string) => plan.tasks.find(x => x.id === id);
  let id: string | undefined;
  // Séance choisie à l'écran (matin, soir…) : sa tâche, si elle existe aujourd'hui
  if (prefer && has(prefer)) id = prefer;
  else if (chapterId === 27) {
    const open = ['morning', 'evening'].map(has).find(x => x && now >= x.start && now < x.end);
    const evening = has('evening');
    id = open?.id ?? (evening && now >= evening.start ? 'evening' : has('morning') ? 'morning' : undefined);
  } else {
    const tid = ADHKAR_TASKS[chapterId];
    id = tid && has(tid) ? tid : undefined;
  }
  return id ? { key: plan.key, id } : null;
}

/** « J'ai terminé » : coche la tâche sans exiger chaque dhikr (on n'est pas obligé de tous les réciter). */
export function finishAdhkar(chapterId: number, prefer?: string): boolean {
  const task = adhkarTask(chapterId, prefer);
  if (!task) return false;
  if (!useTasks.getState().done[task.key]?.includes(task.id)) useTasks.getState().toggle(task.key, task.id, true);
  return true;
}

function checkAdhkar() {
  const { counts, day } = useAdhkar.getState();
  for (const id of [27, 28, 25, 129]) {
    const ch = getAdhkarChapter(id);
    if (!ch) continue;
    const p = chapterProgress(ch, counts, day);
    if (p.total === 0 || p.done < p.total) continue;
    if (id === 27) {
      // Même chapitre matin et soir : on coche celui dont c'est l'heure
      const plan = planFor(currentDay(new Date(), tf));
      const now = Date.now();
      for (const tid of ['morning', 'evening']) {
        const task = plan?.tasks.find(x => x.id === tid);
        if (task && now >= task.start && now < task.end) tickNow(tid);
      }
    } else tickNow(ADHKAR_TASKS[id]);
  }
}

function checkWird() {
  const { wird, read } = useReading.getState();
  if (!wird || wird.day !== dayKey(new Date())) return;
  if (rangeRead(read, wird.start, wird.end) >= wird.end - wird.start + 1) tickNow('wird');
}

// --- Widgets Android ---

function widgetDay(plan: DayPlan) {
  const t = getT();
  const lang = useSettings.getState().lang;
  return {
    key: plan.key,
    from: plan.from,
    to: plan.to,
    tasks: plan.tasks.map(x => ({
      id: x.id,
      title: lang === 'ar' ? x.def.ar : x.def.fr,
      importance: x.importance,
      fard: x.def.kind === 'fard',
      streak: x.missStreak,
      start: x.start,
      urgentAt: x.urgentAt,
      end: x.end,
      streakText: x.missStreak > 0 ? t.taskStreak(x.missStreak) : '',
    })),
  };
}

/** Envoie le jour en cours et le suivant aux widgets (ils changent de couleur seuls ensuite). */
export function syncTaskWidgets() {
  if (!Alerts || !usePrayer.getState().place) return;
  const t = getT();
  const today = currentDay(new Date(), tf);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const days = [planFor(today), planFor(tomorrow)].filter((p): p is DayPlan => !!p).map(widgetDay);
  const done = useTasks.getState().done;
  Alerts.setTasks({
    days,
    done: Object.fromEntries(days.map(d => [d.key, done[d.key] ?? []])),
    labels: {
      rtl: String(useSettings.getState().lang === 'ar'),
      title: t.todayTitle,
      allDone: t.todayAllDone,
      openApp: t.todayOpenApp,
      done: t.taskDone,
      later: t.taskLaterShort,
      open: t.taskOpenShort,
      urgent: t.taskUrgentShort,
      missed: t.taskMissedShort,
      missedFard: t.taskMissedFardShort,
    },
  });
}

/** Cases cochées depuis le widget, app fermée : on les récupère au retour dans l'app. */
function pullWidgetTicks() {
  if (!Alerts) return;
  const today = currentDay(new Date(), tf);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  for (const d of [yesterday, today]) {
    const key = dayKey(d);
    const native = Alerts.getTaskDone(key);
    if (!native) continue;
    const cur = useTasks.getState().done[key] ?? [];
    if (native.length !== cur.length || native.some(id => !cur.includes(id))) useTasks.getState().setDone(key, native);
  }
}

let started = false;
/** À appeler une fois au démarrage. */
export function startTasks() {
  if (started) return;
  started = true;
  pullWidgetTicks();
  checkAdhkar();
  checkWird();
  syncTaskWidgets();
  useAdhkar.subscribe(checkAdhkar);
  useReading.subscribe((s, p) => s.read !== p.read && checkWird());
  useTasks.subscribe(syncTaskWidgets);
  usePrayer.subscribe((s, p) => (s.place !== p.place || s.method !== p.method || s.hanafi !== p.hanafi || s.offsets !== p.offsets) && syncTaskWidgets());
  useSettings.subscribe((s, p) => s.lang !== p.lang && syncTaskWidgets());
  AppState.addEventListener('change', s => {
    if (s !== 'active') return;
    pullWidgetTicks();
    syncTaskWidgets();
  });
}

export { stateOf };
