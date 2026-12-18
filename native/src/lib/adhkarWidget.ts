import { AppState } from 'react-native';

import { getT } from '@/i18n';
import { Alerts } from '@/lib/alerts';
import { getChapter, useAdhkar } from '@/lib/adhkar';
import { timesFor, usePrayer } from '@/lib/prayer';
import { dayKey, useTasks } from '@/lib/tasks';
import { today } from '@/stores/reading';
import { useSettings } from '@/stores/settings';

// Widget Android « Adhkar » : séances du jour (bornes = horaires de prière) et textes des chapitres ;
// les compteurs sont partagés dans les deux sens avec useAdhkar (même jour, même id de dhikr).

const DAYS = 8;
/** Chapitres de Hisn al-Muslim utilisés par le widget */
const CHAPTERS = [27, 25, 28];

export type Session = { key: string; chapter: number; title: string; from: number; to: number };

function sessions(): Session[] {
  const t = getT();
  const out: Session[] = [];
  const start = new Date();
  start.setHours(12, 0, 0, 0);
  for (let i = -1; i < DAYS; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const n = new Date(d);
    n.setDate(n.getDate() + 1);
    const a = timesFor(d);
    const b = timesFor(n);
    if (!a || !b) return out;
    const k = dayKey(d);
    out.push(
      { key: `${k}:morning`, chapter: 27, title: `☀  ${t.widgetAdhkarMorning}`, from: +a.fajr, to: +a.dhuhr },
      { key: `${k}:prayer`, chapter: 25, title: `✦  ${t.widgetAdhkarPrayer}`, from: +a.dhuhr, to: +a.asr },
      { key: `${k}:evening`, chapter: 27, title: `☾  ${t.widgetAdhkarEvening}`, from: +a.asr, to: +a.isha },
      { key: `${k}:sleep`, chapter: 28, title: `✧  ${t.widgetAdhkarSleep}`, from: +a.isha, to: +b.fajr },
    );
  }
  return out;
}

/** Séance en cours selon l'heure (même découpage que le widget) */
export function currentSession(): Session | undefined {
  const now = Date.now();
  return sessions().find(x => now >= x.from && now < x.to);
}

export type SessionId = 'morning' | 'prayer' | 'evening' | 'sleep';
export const SESSION_CHAPTER: Record<SessionId, number> = { morning: 27, prayer: 25, evening: 27, sleep: 28 };

/** Séance en cours : horaires de prière s'ils sont connus, sinon l'heure seule (pas de ville choisie). */
export function currentSessionId(): { id: SessionId; key: string } {
  const s = currentSession();
  if (s) return { id: s.key.split(':')[1] as SessionId, key: s.key };
  const h = new Date().getHours();
  const id: SessionId = h >= 4 && h < 12 ? 'morning' : h < 15 && h >= 12 ? 'prayer' : h >= 15 && h < 20 ? 'evening' : 'sleep';
  const d = new Date();
  if (h < 4) d.setDate(d.getDate() - 1);
  return { id, key: `${dayKey(d)}:${id}` };
}

/** Clé d'une séance du jour en cours (choisie avec les pastilles) */
export function sessionKey(id: SessionId): string {
  const cur = currentSessionId();
  return `${cur.key.split(':')[0]}:${id}`;
}

/** Jours d'affilée avec les adhkar du matin et du soir cochés (aujourd'hui compte s'il est déjà complet) */
function streak(): number {
  const done = useTasks.getState().done;
  const full = (d: Date) => {
    const ids = done[dayKey(d)] ?? [];
    return ids.includes('morning') && ids.includes('evening');
  };
  const d = new Date();
  if (!full(d)) d.setDate(d.getDate() - 1);
  let n = 0;
  while (full(d) && n < 3650) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

let lastCounts: Record<number, number> = {};
function pushCounts() {
  // Comptés dans le widget entre-temps (app en arrière-plan) : on les reprend avant d'envoyer,
  // sinon les compteurs de l'app, plus anciens, les effaceraient
  if (pullCounts()) return;
  const { day, counts } = useAdhkar.getState();
  // Chapitres comptés dans l'app depuis le dernier envoi : séance où ils l'ont été (matin ≠ soir)
  const session = currentSession();
  const owners: Record<string, string> = {};
  if (session) {
    const changed = new Set(Object.keys({ ...counts, ...lastCounts }).filter(k => counts[+k] !== lastCounts[+k]).map(Number));
    for (const id of CHAPTERS) if (getChapter(id)?.items.some(d => changed.has(d.id)) && id === session.chapter) owners[String(id)] = session.key;
  }
  // Séance choisie dans l'écran des adhkar (qui peut ne pas être celle de l'heure) : elle fait foi
  const appOwners = useAdhkar.getState().owners ?? {};
  if (day === today()) for (const id of CHAPTERS) if (appOwners[id]) owners[String(id)] = appOwners[id];
  lastCounts = counts;
  Alerts?.setAdhkarCounts?.(day, Object.fromEntries(Object.entries(counts)), owners, streak());
}

export function syncAdhkarWidget() {
  if (!Alerts?.setAdhkarWidget) return;
  const t = getT();
  const lang = useSettings.getState().lang;
  const chapters = Object.fromEntries(
    CHAPTERS.map(id => [String(id), (getChapter(id)?.items ?? []).map(d => ({ id: d.id, text: d.text, repeat: d.repeat }))]),
  );
  Alerts.setAdhkarWidget({
    sessions: sessions(),
    // Pastilles pour choisir la séance soi-même
    choices: [
      { id: 'morning', chapter: 27, short: t.widgetAdhkarMorningShort, title: `☀  ${t.widgetAdhkarMorning}` },
      { id: 'prayer', chapter: 25, short: t.widgetAdhkarPrayerShort, title: `✦  ${t.widgetAdhkarPrayer}` },
      { id: 'evening', chapter: 27, short: t.widgetAdhkarEveningShort, title: `☾  ${t.widgetAdhkarEvening}` },
      { id: 'sleep', chapter: 28, short: t.widgetAdhkarSleepShort, title: `✧  ${t.widgetAdhkarSleep}` },
    ],
    chapters,
    labels: {
      rtl: String(lang === 'ar'),
      title: t.tabAdhkar,
      openApp: t.widgetChoosePlace,
      allDone: t.widgetAdhkarDone,
      doneOne: t.widgetAdhkarDoneOne,
      finish: t.widgetAdhkarFinish,
      finished: t.widgetAdhkarFinished,
    },
  });
  pushCounts();
}

/** Compteurs touchés depuis le widget, app fermée : repris au retour dans l'app. */
/** true si des compteurs du widget ont été repris (le store change, ce qui les renvoie au widget) */
function pullCounts(): boolean {
  const p = Alerts?.getAdhkarCounts?.();
  if (!p || p.day !== today()) return false;
  const counts = Object.fromEntries(Object.entries(p.counts).map(([k, v]) => [Number(k), v]));
  const cur = useAdhkar.getState();
  const same = cur.day === p.day && Object.keys(counts).length === Object.keys(cur.counts).length && Object.entries(counts).every(([k, v]) => cur.counts[+k] === v);
  lastCounts = counts;
  if (same) {
    // Déjà à jour : on confirme au widget qu'il n'a plus rien à rendre
    Alerts?.setAdhkarCounts?.(p.day, p.counts, {}, streak());
    return true;
  }
  // Comptés dans le widget : la séance de l'heure devient celle du chapitre côté app aussi
  const session = currentSession();
  const owners = cur.day === p.day ? { ...(cur.owners ?? {}) } : {};
  const ch = session && getChapter(session.chapter);
  if (session && ch?.items.some(d => (counts[d.id] ?? 0) !== (cur.counts[d.id] ?? 0))) owners[session.chapter] = session.key;
  useAdhkar.setState({ day: p.day, counts, owners });
  return true;
}

let started = false;
/** À appeler une fois au démarrage (avant startTasks, pour que les adhkar finis cochent les tâches). */
export function startAdhkarWidget() {
  if (started || !Alerts?.setAdhkarWidget) return;
  started = true;
  pullCounts();
  lastCounts = useAdhkar.getState().counts;
  syncAdhkarWidget();
  useAdhkar.subscribe((s, p) => (s.counts !== p.counts || s.day !== p.day) && pushCounts());
  useTasks.subscribe((s, p) => s.done !== p.done && pushCounts());
  usePrayer.subscribe((s, p) => (s.place !== p.place || s.method !== p.method || s.hanafi !== p.hanafi || s.offsets !== p.offsets) && syncAdhkarWidget());
  useSettings.subscribe((s, p) => s.lang !== p.lang && syncAdhkarWidget());
  AppState.addEventListener('change', s => s === 'active' && pullCounts());
}
