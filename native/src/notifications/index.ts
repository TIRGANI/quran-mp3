import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { AppState } from 'react-native';

import { usePrayer } from '@/lib/prayer';
import { useReading } from '@/stores/reading';
import { useSettings } from '@/stores/settings';

import { registerBackgroundRefresh } from './background';
import { applyDhikr } from './dhikr';
import { CAN_NOTIFY, clearPastNotifications, syncNotifications } from './scheduler';

// Point d'entrée des notifications (toutes locales, sans serveur) :
//   planner.ts     → calcule le plan (pur, testable)
//   scheduler.ts   → applique l'écart avec ce qui est programmé, canaux Android, état
//   permissions.ts → autorisation, alarmes exactes, batterie
//   background.ts  → rafraîchissement périodique en arrière-plan
// Déclencheurs d'une synchronisation : démarrage, retour dans l'app, réglage modifié, tâche de fond.
export { CAN_NOTIFY, previewAdhan, sendTestNotification, syncNotifications, useNotifState } from './scheduler';
export { applyDhikr, previewDhikr } from './dhikr';
export * from './permissions';

let started = false;

/** À appeler une fois au démarrage de l'app. */
export function startNotifications(): () => void {
  if (!CAN_NOTIFY || started) return () => {};
  started = true;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    // Une nouvelle notification arrive app ouverte : on range les précédentes du même type
    handleSuccess: () => {
      clearPastNotifications().catch(() => {});
    },
  });

  syncNotifications('start');
  applyDhikr();
  registerBackgroundRefresh();

  // Les textes suivent la langue et l'objectif ; les horaires suivent les réglages de prière
  const subs = [
    useSettings.subscribe((s, prev) => {
      if (s.reminders !== prev.reminders || s.lang !== prev.lang) syncNotifications('settings');
      if (s.dhikr !== prev.dhikr || s.lang !== prev.lang) applyDhikr();
    }),
    useReading.subscribe((s, prev) => {
      if (s.goal !== prev.goal || s.goalUnit !== prev.goalUnit) syncNotifications('goal');
    }),
    usePrayer.subscribe((s, prev) => {
      const keys = ['place', 'method', 'hanafi', 'offsets', 'notify', 'before', 'adhanOn', 'adhkarWithPrayers', 'alarmMode', 'adhanSound', 'adhanVoice'] as const;
      if (keys.some(k => s[k] !== prev[k])) syncNotifications('prayer');
    }),
  ];
  const app = AppState.addEventListener('change', state => {
    if (state === 'active') syncNotifications('resume');
  });

  // Toucher une notification ouvre le bon écran (app ouverte, en arrière-plan ou fermée)
  const open = (response: Notifications.NotificationResponse | null) => {
    const url = response?.notification.request.content.data?.url;
    if (typeof url === 'string') router.push(url as never);
  };
  Notifications.getLastNotificationResponseAsync().then(r => {
    open(r);
    Notifications.clearLastNotificationResponseAsync().catch(() => {});
  });
  const tap = Notifications.addNotificationResponseReceivedListener(open);

  return () => {
    subs.forEach(u => u());
    app.remove();
    tap.remove();
    started = false;
  };
}
