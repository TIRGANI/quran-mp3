import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility, SchedulableTriggerInputTypes } from 'expo-notifications';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { getT } from '@/i18n';
import { Alerts, type NativeAdhan } from '@/lib/alerts';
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
// Un canal par son d'adhan (le son d'un canal Android ne peut plus changer après sa création)
const SOUND_CHANNELS = { full: 'adhan-full-v1', short: 'adhan-short-v1' } as const;
const SOUND_FILES = { full: 'adhan_full.ogg', short: 'adhan_short.ogg' } as const;
// iPhone : un son de notification est limité à 30 s, d'où l'extrait (assets/sounds/LICENSE.txt)
const IOS_SOUND = 'adhan_ios.caf';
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
  for (const kind of ['full', 'short'] as const) {
    await Notifications.setNotificationChannelAsync(SOUND_CHANNELS[kind], {
      name: kind === 'full' ? t.adhanSoundFull : t.adhanSoundShort,
      description: t.notifChannelAdhan,
      importance: AndroidImportance.MAX,
      sound: SOUND_FILES[kind],
      vibrationPattern: [0, 400, 250, 400],
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
    });
  }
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
      adhanSound: prayer.adhanSound,
    },
    timesFor: day => timesFor(day),
    texts: {
      adhan: (name, time, before) => ({ title: t.adhanNotifTitle(t.prayerNames[name], before), body: t.adhanNotifBody(fmtClock(time), prayer.place?.label ?? '') }),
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

const channelFor = (n: PlannedNotification) => (n.sound ? SOUND_CHANNELS[n.sound] : CHANNEL_IDS[n.channel]);
const soundFor = (n: PlannedNotification) => (!n.sound ? 'default' : Platform.OS === 'ios' ? IOS_SOUND : SOUND_FILES[n.sound]);

function toTrigger(n: PlannedNotification): Notifications.NotificationTriggerInput {
  const channelId = channelFor(n);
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
    const all = permitted ? plan() : [];
    // Android : l'adhan sonore est joué par le service natif (un message reçu ne le coupe plus) ;
    // expo-notifications garde tout le reste (rappels, « X min avant », adhkar…).
    const native = Alerts ? all.filter(n => n.sound && n.trigger.type === 'date') : [];
    const wanted = Alerts ? all.filter(n => !native.includes(n)) : all;
    if (Alerts) {
      setNativeLabels();
      Alerts.setAdhans(native.map(toNative));
    }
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
        content: { title: n.title, body: n.body, data: { url: n.url, kind: n.kind, ...(n.ttlMin ? { ttlMin: n.ttlMin } : {}) }, sound: soundFor(n) },
        trigger: toTrigger(n),
      });
    }
    await clearPastNotifications();
    const dated = all.filter(n => n.trigger.type === 'date' && n.kind !== 'renew');
    const first = dated[0];
    useNotifState.setState({
      sync: { at: Date.now(), count: all.length, next: first && first.trigger.type === 'date' ? { title: first.title, at: first.trigger.at } : null, error: null, reason },
    });
  } catch (e) {
    // On n'avale plus l'erreur en silence : elle est enregistrée (jointe à « Donner mon avis ») et affichée
    const info = recordError(e);
    useNotifState.setState(s => ({ sync: { at: Date.now(), count: s.sync?.count ?? 0, next: s.sync?.next ?? null, error: info.message, reason } }));
  }
}

/**
 * Retire du volet les notifications dont l'heure est passée. Android le fait déjà seul
 * (setTimeoutAfter), mais certaines surcouches (MIUI / HyperOS…) l'ignorent et iOS ne l'a pas :
 * ce rangement est le filet de sécurité, à chaque synchronisation (ouverture, retour dans l'app,
 * tâche de fond) et quand une notification arrive app ouverte.
 *  - durée de vie connue (data.ttlMin) : retirée dès qu'elle est dépassée ;
 *  - adhan / adhkar : on ne garde que la plus récente de chaque type ;
 *  - sans durée de vie (anciennes versions, essai, « ouvrez l'app ») : retirée après 12 h.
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
    const data = n.request.content.data ?? {};
    const kind = String(data.kind ?? '');
    const ttlMin = Number(data.ttlMin) || 0;
    const age = now - n.date;
    const expired = ttlMin > 0 ? age > ttlMin * 60_000 : age > 12 * 3600_000;
    const superseded = ['adhan', 'morning', 'evening', 'renew'].includes(kind) && n.date < newest[kind];
    if (expired || superseded) await Notifications.dismissNotificationAsync(n.request.identifier).catch(() => {});
  }
}

function setNativeLabels() {
  const t = getT();
  Alerts?.setLabels({ stop: t.adhanStop, channelAdhan: t.adhanTitle, channelDhikr: t.dhikrBubbleTitle });
}

function toNative(n: PlannedNotification): NativeAdhan {
  return {
    id: n.id,
    at: n.trigger.type === 'date' ? n.trigger.at : 0,
    voice: usePrayer.getState().adhanVoice,
    short: n.sound === 'short',
    title: n.title,
    body: n.body,
    ttlMin: n.ttlMin ?? 0,
    alarm: n.alarm,
  };
}

/** Écouter une voix d'adhan tout de suite (Android) */
export function previewAdhan(voice: string) {
  if (!Alerts) return;
  const t = getT();
  setNativeLabels();
  Alerts.playAdhan({ voice, short: false, title: t.adhanPreviewTitle, body: t.adhanPreviewBody, ttlMin: 0, alarm: false });
}

/** Notification d'essai dans 5 secondes, sur le canal de l'Adhan */
export async function sendTestNotification() {
  await ensureChannels();
  const t = getT();
  const p = usePrayer.getState();
  // Android : essai par le service natif, comme à l'heure de la prière
  if (Alerts && p.adhanSound !== 'simple') {
    setNativeLabels();
    Alerts.testAdhan({ voice: p.adhanVoice, short: p.adhanSound === 'short', title: t.notifTestTitle, body: t.notifTestBody, ttlMin: 0, alarm: false }, 5);
    return;
  }
  // Même son que l'adhan choisi, pour l'entendre ; disparaît après 1 min (3 min pour l'adhan complet)
  const choice = usePrayer.getState().adhanSound;
  const sound = choice === 'simple' ? undefined : choice;
  await Notifications.scheduleNotificationAsync({
    content: { title: t.notifTestTitle, body: t.notifTestBody, data: { url: '/adhan', ttlMin: sound === 'full' ? 3 : 1 }, sound: !sound ? 'default' : Platform.OS === 'ios' ? IOS_SOUND : SOUND_FILES[sound] },
    trigger: { type: SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: sound ? SOUND_CHANNELS[sound] : CHANNEL_IDS.adhan },
  });
}
