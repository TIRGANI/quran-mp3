# Notifications de Wirdan

Toutes les notifications sont **locales** : programmées sur le téléphone, sans serveur ni compte,
et elles fonctionnent hors connexion. Les horaires de prière sont calculés sur l'appareil.

## Modules

| Fichier | Rôle |
|---|---|
| `planner.ts` | **Pur** : réglages + heure actuelle → liste exacte des notifications voulues (identifiants stables). Aucun appel système, testé par `npm run test:notifications`. |
| `scheduler.ts` | Compare le plan à ce qui est programmé et applique **seulement l'écart**. Gère les canaux Android, le budget iOS, l'état affiché (`useNotifState`) et enregistre les erreurs. |
| `permissions.ts` | Autorisation des notifications, alarmes exactes (Android 12+), économie d'énergie par marque. |
| `background.ts` | Tâche de fond horaire (WorkManager / BGTaskScheduler) : prolonge la période programmée et range le volet. |
| `index.ts` | Démarrage : synchronisation, abonnements aux réglages, retour dans l'app, ouverture au toucher. |
| `../components/NotificationHealth.tsx` | Carte « état des notifications » : problèmes avec bouton pour les corriger, prochaine notification, essai. |

## Choix

- **Horaires de prière** : déclencheurs datés, jour par jour (14 jours sur Android, 8 sur iOS, limite
  iOS de 64 notifications en attente). Rafraîchis à chaque ouverture, à chaque changement de réglage et
  par la tâche de fond. Si rien ne rafraîchit, une dernière notification invite à ouvrir l'app.
- **Rappels à heure fixe** (wird, adhkar, Al-Kahf) : déclencheurs répétés quotidiens / hebdomadaires,
  qui continuent indéfiniment même sans ouvrir l'app.
- **Précision Android, sans réglage de l'utilisateur** : `USE_EXACT_ALARM` (accordé automatiquement
  à partir d'Android 13) + `SCHEDULE_EXACT_ALARM` (Android 12, accordé par défaut). Sans eux, Android
  peut retarder d'une heure. ⚠️ Google Play réserve `USE_EXACT_ALARM` aux applis de type réveil /
  agenda : si la publication sur Play est refusée pour ça, le retirer — la carte « heure exacte » de
  `NotificationHealth` prendra alors le relais (demande à l'utilisateur).
  Quand l'autorisation change, tout est reprogrammé (une alarme garde son mode d'origine).
- **Mode alarme automatique** (`setAlarmClock`, jamais retardé) sur les marques à économie d'énergie
  agressive (`device.ts`, liste dontkillmyapp.com) ; `alarmMode: null` = automatique, l'utilisateur
  peut forcer oui / non. La carte batterie de ces marques peut être masquée (« C'est fait »).
- **Durée de vie** (`ttlMin`, calculée par le planificateur) : l'adhan disparaît au début de la prière
  suivante (Isha → Fajr), les adhkar du matin à Dhuhr, du soir à Maghrib, les rappels fixes à minuit.
  Android la retire lui-même (`setTimeoutAfter`), même app fermée. expo-notifications ne l'expose pas :
  **patch** `patches/expo-notifications+*.patch` (appliqué par `postinstall`) + compilation depuis les
  sources (`package.json` > `expo.autolinking.android.buildFromSource`), sinon Expo utilise l'AAR
  précompilé et le patch est ignoré. Après une mise à jour d'expo-notifications : refaire le patch.
  iOS n'a pas d'équivalent, et certaines surcouches (MIUI / HyperOS) ignorent `setTimeoutAfter` :
  `clearPastNotifications` retire aussi tout ce qui a dépassé son `ttlMin`, à chaque ouverture et à
  chaque passage de la tâche de fond (toutes les heures au mieux).
- **Fuseau horaire** : les déclencheurs sont des instants absolus, donc justes quel que soit le fuseau
  du téléphone ; les heures affichées suivent l'horloge du téléphone. Au Maroc (UTC+1, UTC+0 pendant
  Ramadan), une carte prévient si le téléphone est réglé autrement (`legalOffset` dans lib/prayer.ts).
- **Adhkar matin / soir** calés sur Fajr / Asr + 15 min quand l'option est active : Réglages affiche
  alors l'heure réelle du jour au lieu de l'heure fixe (ignorée), avec « Choisir une heure fixe ».
- **Son de l'adhan** (`adhanSound` : complet / début 30 s / simple) : fichiers dans `assets/sounds`
  (source et licence CC0 dans `LICENSE.txt`), déclarés dans `app.json` (plugin expo-notifications >
  `sounds`). Android : un canal par son (`adhan-full-v1`, `adhan-short-v1`), car le son d'un canal est
  figé. iPhone : 30 s maximum → `adhan_ios.caf`. L'adhan sonore est toujours à l'heure exacte ; avec
  « X min avant », un rappel au son simple s'ajoute. Noms de fichiers uniques sans l'extension (Android
  les range tous dans `res/raw`).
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
