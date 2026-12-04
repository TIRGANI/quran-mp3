# Notifications de Wirdan

Toutes les notifications sont **locales** : programmées sur le téléphone, sans serveur ni compte,
et elles fonctionnent hors connexion. Les horaires de prière sont calculés sur l'appareil.

## Modules

| Fichier | Rôle |
|---|---|
| `planner.ts` | **Pur** : réglages + heure actuelle → liste exacte des notifications voulues (identifiants stables). Aucun appel système, testé par `npm run test:notifications`. |
| `scheduler.ts` | Compare le plan à ce qui est programmé et applique **seulement l'écart**. Gère les canaux Android, le budget iOS, l'état affiché (`useNotifState`) et enregistre les erreurs. |
| `permissions.ts` | Autorisation des notifications, alarmes exactes (Android 12+), économie d'énergie par marque. |
| `background.ts` | Tâche de fond (WorkManager / BGTaskScheduler) qui prolonge la période programmée. |
| `index.ts` | Démarrage : synchronisation, abonnements aux réglages, retour dans l'app, ouverture au toucher. |
| `../components/NotificationHealth.tsx` | Carte « état des notifications » : problèmes avec bouton pour les corriger, prochaine notification, essai. |

## Choix

- **Horaires de prière** : déclencheurs datés, jour par jour (14 jours sur Android, 8 sur iOS, limite
  iOS de 64 notifications en attente). Rafraîchis à chaque ouverture, à chaque changement de réglage et
  par la tâche de fond. Si rien ne rafraîchit, une dernière notification invite à ouvrir l'app.
- **Rappels à heure fixe** (wird, adhkar, Al-Kahf) : déclencheurs répétés quotidiens / hebdomadaires,
  qui continuent indéfiniment même sans ouvrir l'app.
- **Précision Android** : `SCHEDULE_EXACT_ALARM` déclaré et demandé à l'activation de l'adhan
  (refusé par défaut depuis Android 14). Sans lui, Android peut retarder d'une heure. Option
  « mode alarme » (`setAlarmClock`) pour les téléphones dont l'économie d'énergie bloque quand même.
  Quand l'autorisation change, tout est reprogrammé (une alarme garde son mode d'origine).
- **Canaux Android versionnés** (`adhan-v2`, `reminders-v2`) : un canal est figé une fois créé ;
  pour changer son son ou son importance, créer `-v3` et supprimer l'ancien.
- **Release Android** : R8 supprime le constructeur de la base WorkManager ; règles `-keep` dans
  `app.json` (`expo-build-properties` > `extraProguardRules`). Sans elles, l'app plante au lancement.

## Ajouter un type de notification

1. Ajouter le `Kind` et sa logique dans `buildPlan` (planner.ts), avec un test dans `scripts/test-planner.ts`.
2. Fournir ses textes dans `plan()` (scheduler.ts) et dans `src/i18n`.
3. Si le réglage vient d'un nouveau store, l'abonner dans `index.ts`.

## Vérifier sur Android

```bash
adb shell dumpsys alarm | grep -A2 "coranmp3}" | grep origWhen   # window=0 = heure exacte
adb shell dumpsys deviceidle force-idle                          # simuler le sommeil profond
```
