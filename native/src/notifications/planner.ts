// Planificateur PUR : à partir des réglages et de l'heure actuelle, calcule la liste exacte des
// notifications qui doivent être programmées. Aucun appel au système ici (testable, prévisible) :
// le module scheduler.ts compare ensuite ce plan à ce qui est déjà programmé et applique l'écart.

export type Channel = 'adhan' | 'reminders';
export type Kind = 'adhan' | 'wird' | 'morning' | 'evening' | 'sleep' | 'kahf' | 'renew';

export type Trigger =
  | { type: 'date'; at: number } // horodatage (ms)
  | { type: 'daily'; hour: number; minute: number }
  | { type: 'weekly'; weekday: number; hour: number; minute: number }; // 1 = dimanche … 6 = vendredi

export type PlannedNotification = {
  /** Identifiant stable : identique d'une synchronisation à l'autre tant que rien ne change */
  id: string;
  kind: Kind;
  channel: Channel;
  trigger: Trigger;
  title: string;
  body: string;
  url: string;
  /** Mode alarme Android (setAlarmClock) : jamais retardé par l'économie de batterie */
  alarm: boolean;
};

export type SalatName = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
export type ReminderKey = 'wird' | 'morning' | 'evening' | 'sleep' | 'kahf';

export type PlanInput = {
  now: number;
  reminders: Record<ReminderKey, { on: boolean; hour: number; minute: number }>;
  prayer: {
    hasPlace: boolean;
    adhanOn: boolean;
    notify: Record<SalatName, boolean>;
    before: number;
    adhkarWithPrayers: boolean;
    alarmMode: boolean;
  };
  /** Horaires des prières d'un jour (null si aucun lieu) */
  timesFor: (day: Date) => Record<SalatName, Date> | null;
  texts: {
    adhan: (name: SalatName, time: Date) => { title: string; body: string };
    reminder: (key: ReminderKey) => { title: string; body: string };
    renew: { title: string; body: string };
  };
  /** Nombre maximal de notifications en attente (iOS : 64 au total) */
  budget: number;
  /** Nombre maximal de jours programmés à l'avance */
  maxDays: number;
};

const ADHKAR_CHAPTER = { morning: 27, evening: 27, sleep: 28 } as const; // Hisn al-Muslim
const URLS: Record<ReminderKey, string> = {
  wird: '/read',
  morning: `/adhkar/${ADHKAR_CHAPTER.morning}`,
  evening: `/adhkar/${ADHKAR_CHAPTER.evening}`,
  sleep: `/adhkar/${ADHKAR_CHAPTER.sleep}`,
  kahf: '/reader/18',
};
export const AFTER_PRAYER_MIN = 15; // adhkar du matin / du soir : 15 min après Fajr / Asr
const MIN_LEAD_MS = 30_000; // rien de programmé à moins de 30 s

/** Petit hachage stable (djb2) pour que l'identifiant change dès que le texte change */
export function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const dayKey = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

export function buildPlan(input: PlanInput): PlannedNotification[] {
  const { now, reminders, prayer, texts } = input;
  const out: PlannedNotification[] = [];
  const make = (n: Omit<PlannedNotification, 'id'>, key: string): PlannedNotification => ({
    ...n,
    id: `${n.kind}:${key}:${hash(`${n.title}|${n.body}|${n.url}|${n.alarm}|${n.channel}|${JSON.stringify(n.trigger)}`)}`,
  });

  // 1. Rappels à heure fixe : déclencheurs répétés, ils continuent même si l'app n'est jamais rouverte
  const withPrayers = prayer.adhkarWithPrayers && prayer.hasPlace;
  for (const key of Object.keys(reminders) as ReminderKey[]) {
    const r = reminders[key];
    if (!r.on) continue;
    if (withPrayers && (key === 'morning' || key === 'evening')) continue; // calés sur les prières plus bas
    const trigger: Trigger = key === 'kahf' ? { type: 'weekly', weekday: 6, hour: r.hour, minute: r.minute } : { type: 'daily', hour: r.hour, minute: r.minute };
    out.push(make({ kind: key, channel: 'reminders', trigger, ...texts.reminder(key), url: URLS[key], alarm: false }, key));
  }

  // 2. Notifications liées aux horaires de prière : dates précises, jour par jour
  const adhan = prayer.adhanOn && prayer.hasPlace;
  const morning = withPrayers && reminders.morning.on;
  const evening = withPrayers && reminders.evening.on;
  const perDay = (adhan ? (Object.keys(prayer.notify) as SalatName[]).filter(n => prayer.notify[n]).length : 0) + (morning ? 1 : 0) + (evening ? 1 : 0);
  if (perDay > 0) {
    const room = input.budget - out.length - 1; // 1 place pour la notification « ouvrez l'app »
    const days = Math.max(1, Math.min(input.maxDays, Math.floor(room / perDay)));
    let last = 0;
    for (let d = 0; d < days; d++) {
      const day = new Date(now);
      day.setHours(12, 0, 0, 0); // midi : à l'abri des changements d'heure
      day.setDate(day.getDate() + d);
      const times = input.timesFor(day);
      if (!times) break;
      const dk = dayKey(day);
      const push = (n: Omit<PlannedNotification, 'id'>, key: string) => {
        if (n.trigger.type !== 'date' || n.trigger.at < now + MIN_LEAD_MS) return;
        out.push(make(n, `${dk}:${key}`));
        last = Math.max(last, n.trigger.at);
      };
      if (adhan) {
        for (const name of Object.keys(prayer.notify) as SalatName[]) {
          if (!prayer.notify[name]) continue;
          const at = times[name].getTime() - prayer.before * 60_000;
          push({ kind: 'adhan', channel: 'adhan', trigger: { type: 'date', at }, ...texts.adhan(name, times[name]), url: '/adhan', alarm: prayer.alarmMode }, name);
        }
      }
      if (morning) push({ kind: 'morning', channel: 'reminders', trigger: { type: 'date', at: times.fajr.getTime() + AFTER_PRAYER_MIN * 60_000 }, ...texts.reminder('morning'), url: URLS.morning, alarm: false }, 'morning');
      if (evening) push({ kind: 'evening', channel: 'reminders', trigger: { type: 'date', at: times.asr.getTime() + AFTER_PRAYER_MIN * 60_000 }, ...texts.reminder('evening'), url: URLS.evening, alarm: false }, 'evening');
    }
    // 3. Filet de sécurité : si l'app n'a pas été rouverte (ni rafraîchie en arrière-plan) avant la
    // fin de la période programmée, on prévient l'utilisateur au lieu de se taire.
    if (last) out.push(make({ kind: 'renew', channel: 'reminders', trigger: { type: 'date', at: last + 60 * 60_000 }, ...texts.renew, url: '/adhan', alarm: false }, 'renew'));
  }

  return out.sort((a, b) => sortKey(a, now) - sortKey(b, now)).slice(0, input.budget);
}

/** Pour trier : prochaine occurrence approximative de chaque déclencheur */
function sortKey(n: PlannedNotification, now: number): number {
  return n.trigger.type === 'date' ? n.trigger.at : now; // les répétitifs d'abord (toujours gardés)
}
