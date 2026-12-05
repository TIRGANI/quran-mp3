import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { kv } from '@/lib/kv';

import { CAN_NOTIFY, syncNotifications } from './scheduler';

// Rafraîchissement en arrière-plan (WorkManager sur Android, BGTaskScheduler sur iOS) : prolonge la
// période programmée même si l'utilisateur n'ouvre pas l'app pendant des jours. Le système choisit
// le moment exact ; l'ouverture de l'app et la notification « ouvrez Wirdan » restent les filets.
const TASK = 'wirdan-notifications-refresh';
// Toutes les heures (au mieux) : prolonge la période programmée et range aussi le volet des
// notifications dépassées sur les téléphones qui ignorent leur durée de vie (MIUI / HyperOS).
const INTERVAL_MIN = 60;
const INTERVAL_KEY = 'bgRefreshInterval';

if (CAN_NOTIFY) {
  TaskManager.defineTask(TASK, async () => {
    try {
      await syncNotifications('background');
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

export async function registerBackgroundRefresh() {
  if (!CAN_NOTIFY) return;
  try {
    if ((await BackgroundTask.getStatusAsync()) !== BackgroundTask.BackgroundTaskStatus.Available) return;
    const registered = await TaskManager.isTaskRegisteredAsync(TASK);
    if (registered && kv.get(INTERVAL_KEY) === String(INTERVAL_MIN)) return;
    // Intervalle changé depuis une version précédente : réenregistrer
    if (registered) await BackgroundTask.unregisterTaskAsync(TASK);
    await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: INTERVAL_MIN }); // en minutes
    kv.set(INTERVAL_KEY, String(INTERVAL_MIN));
  } catch {
    // indisponible (ex. Expo Go) : l'ouverture de l'app suffit à rafraîchir
  }
}
