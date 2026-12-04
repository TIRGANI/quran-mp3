import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { CAN_NOTIFY, syncNotifications } from './scheduler';

// Rafraîchissement en arrière-plan (WorkManager sur Android, BGTaskScheduler sur iOS) : prolonge la
// période programmée même si l'utilisateur n'ouvre pas l'app pendant des jours. Le système choisit
// le moment exact ; l'ouverture de l'app et la notification « ouvrez Wirdan » restent les filets.
const TASK = 'wirdan-notifications-refresh';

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
    if (await TaskManager.isTaskRegisteredAsync(TASK)) return;
    await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 12 * 60 }); // en minutes
  } catch {
    // indisponible (ex. Expo Go) : l'ouverture de l'app suffit à rafraîchir
  }
}
