import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility, SchedulableTriggerInputTypes } from 'expo-notifications';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { getT } from '@/i18n';
import { recordError } from '@/lib/crash';
import { kv } from '@/lib/kv';
import { fmtClock, timesFor, usePrayer } from '@/lib/prayer';
import { useReading } from '@/stores/reading';
import { useSettings } from '@/stores/settings';

import { resolveAlarmMode } from './device';
import { buildPlan, type Channel, type PlannedNotification } from './planner';

export const CAN_NOTIFY = Platform.OS !== 'web';

// Les canaux Android sont figés une fois créés (son, importance) : pour en changer un réglage,
// il faut un nouvel identifiant. D'où le suffixe de version.
const CHANNEL_IDS: Record<Channel, string> = { adhan: 'adhan-v2', reminders: 'reminders-v2' };
const OLD_CHANNELS = ['adhan', 'reminders'];
// iOS garde au plus 64 notifications en attente ; Android n'a pas de limite stricte.
const BUDGET = Platform.OS === 'ios' ? 60 : 120;
const MAX_DAYS = Platform.OS === 'ios' ? 8 : 14;

/** État de la dernière synchronisation, affiché dans Réglages > Notifications */
export type SyncState = { at: number; count: number; next: { title: string; at: number } | null; error: string | null; reason: string };
export const useNotifState = create<{ sync: SyncState | null }>(() => ({ sync: null }));

let channelsReady = false;
async function ensureChannels() {
  if (Platform.OS !== 'android' || channelsReady) return;
  const t = getT();
  await Notifications.setNotificationChannelAsync(CHANNEL_IDS.adhan, {
    name: t.adhanTitle,
    description: t.notifChannelAdhan,
    importance: AndroidImportance.MAX, // bandeau en haut de l'écran
    sound: 'default',
    vibrationPattern: [0, 400, 250, 400],
    lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
    bypassDnd: false,
  });
  await Notifications.setNotificationChannelAsync(CHANNEL_IDS.reminders, {
    name: t.reminders,
    description: t.notifChannelReminders,
    importance: AndroidImportance.HIGH,
    sound: 'default',
    lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
  });
  for (const id of OLD_CHANNELS) await Notifications.deleteNotificationChannelAsync(id).catch(() => {});
  channelsReady = true;
}

function plan(): PlannedNotification[] {
  const t = getT();
  const prayer = usePrayer.getState();
  const { goal, goalUnit } = useReading.getState();
  const portion = goalUnit === 'verses' ? `${goal} ${t.wirdUnit.verses.toLowerCase()}` : t.wirdUnit[goalUnit];
  return buildPlan({
    now: Date.now(),
    reminders: useSettings.getState().reminders,
    prayer: {
      hasPlace: !!prayer.place,
      adhanOn: prayer.adhanOn,
      notify: prayer.notify,
      before: prayer.before,
      adhkarWithPrayers: prayer.adhkarWithPrayers,
      alarmMode: resolveAlarmMode(prayer.alarmMode),
    },
    timesFor: day => timesFor(day),
    texts: {
      adhan: (name, time) => ({ title: t.adhanNotifTitle(t.prayerNames[name], prayer.before), body: t.adhanNotifBody(fmtClock(time), prayer.place?.label ?? '') }),
      reminder: key => {
        switch (key) {
          case 'wird':
            return { title: t.notifWirdTitle, body: t.notifWirdBody(portion) };
          case 'morning':
            return { title: t.notifMorningTitle, body: t.notifMorningBody };
          case 'evening':
            return { title: t.notifEveningTitle, body: t.notifEveningBody };
          case 'sleep':
            return { title: t.notifSleepTitle, body: t.notifSleepBody };
          case 'kahf':
            return { title: t.notifKahfTitle, body: t.notifKahfBody };
        }
      },
      renew: { title: t.notifRenewTitle, body: t.notifRenewBody },
    },
    budget: BUDGET,
    maxDays: MAX_DAYS,
  });
}

function toTrigger(n: PlannedNotification): Notifications.NotificationTriggerInput {
  const channelId = CHANNEL_IDS[n.channel];
  const delivery = n.alarm ? 'alarmClock' : 'bestEffort';
  switch (n.trigger.type) {
    case 'date':
      return { type: SchedulableTriggerInputTypes.DATE, date: new Date(n.trigger.at), channelId, delivery };
    case 'daily':
      return { type: SchedulableTriggerInputTypes.DAILY, hour: n.trigger.hour, minute: n.trigger.minute, channelId, delivery };
    case 'weekly':
      return { type: SchedulableTriggerInputTypes.WEEKLY, weekday: n.trigger.weekday, hour: n.trigger.hour, minute: n.trigger.minute, channelId, delivery };
  }
}

let queue: Promise<void> = Promise.resolve();
const EXACT_KEY = 'notifExactMode';

/**
 * Aligne les notifications programmées sur les réglages. Une seule synchronisation à la fois ;
 * seul l'écart est appliqué (ajouts / suppressions), ce qui est rapide et sans doublon.
 */
export function syncNotifications(reason: string): Promise<void> {
  if (!CAN_NOTIFY) return Promise.resolve();
  queue = queue.then(() => runSync(reason));
  return queue;
}

async function runSync(reason: string) {
  try {
    await ensureChannels();
    const permitted = (await Notifications.getPermissionsAsync()).granted;
    const wanted = permitted ? plan() : [];
    // Une alarme garde le mode (exact ou approximatif) choisi à sa programmation : si l'autorisation
    // « heure exacte » a changé depuis la dernière fois, on reprogramme tout.
    const exact = Platform.OS === 'android' ? String((await Notifications.getExactAlarmPermissionsAsync()).granted) : 'true';
    if (kv.get(EXACT_KEY) !== exact) {
      await Notifications.cancelAllScheduledNotificationsAsync();
      kv.set(EXACT_KEY, exact);
    }
    const existing = await Notifications.getAllScheduledNotificationsAsync();
    const wantedIds = new Set(wanted.map(n => n.id));
    const existingIds = new Set(existing.map(r => r.identifier));
    for (const r of existing) if (!wantedIds.has(r.identifier)) await Notifications.cancelScheduledNotificationAsync(r.identifier);
    for (const n of wanted) {
      if (existingIds.has(n.id)) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: n.id,
        content: { title: n.title, body: n.body, data: { url: n.url, kind: n.kind, ...(n.ttlMin ? { ttlMin: n.ttlMin } : {}) }, sound: 'default' },
        trigger: toTrigger(n),
      });
    }
    await clearPastNotifications();
    const dated = wanted.filter(n => n.trigger.type === 'date' && n.kind !== 'renew');
    const first = dated[0];
    useNotifState.setState({
      sync: { at: Date.now(), count: wanted.length, next: first && first.trigger.type === 'date' ? { title: first.title, at: first.trigger.at } : null, error: null, reason },
    });
  } catch (e) {
    // On n'avale plus l'erreur en silence : elle est enregistrée (jointe à « Donner mon avis ») et affichée
    const info = recordError(e);
    useNotifState.setState(s => ({ sync: { at: Date.now(), count: s.sync?.count ?? 0, next: s.sync?.next ?? null, error: info.message, reason } }));
  }
}

/**
 * Retire du volet les notifications de prière dépassées : on ne garde que la plus récente de chaque
 * type (adhan, adhkar), et rien de plus vieux que 3 h. Appelé à chaque synchronisation (ouverture,
 * retour dans l'app, tâche de fond) et quand une notification arrive app ouverte.
 */
export async function clearPastNotifications() {
  const presented = await Notifications.getPresentedNotificationsAsync();
  const now = Date.now();
  const newest: Record<string, number> = {};
  for (const n of presented) {
    const kind = String(n.request.content.data?.kind ?? '');
    if (kind) newest[kind] = Math.max(newest[kind] ?? 0, n.date);
  }
  for (const n of presented) {
    const kind = String(n.request.content.data?.kind ?? '');
    if (!['adhan', 'morning', 'evening', 'renew'].includes(kind)) continue;
    if (n.date < newest[kind] || now - n.date > 3 * 3600_000) await Notifications.dismissNotificationAsync(n.request.identifier);
  }
}

/** Notification d'essai dans 5 secondes, sur le canal de l'Adhan */
export async function sendTestNotification() {
  await ensureChannels();
  const t = getT();
  await Notifications.scheduleNotificationAsync({
    content: { title: t.notifTestTitle, body: t.notifTestBody, data: { url: '/settings', ttlMin: 1 }, sound: 'default' }, // disparaît après 1 min
    trigger: { type: SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CHANNEL_IDS.adhan },
  });
}
