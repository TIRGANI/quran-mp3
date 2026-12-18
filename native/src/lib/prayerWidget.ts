import { AppState } from 'react-native';

import { getT } from '@/i18n';
import { Alerts } from '@/lib/alerts';
import { CITIES, hijriDate, SALAT, timesFor, usePrayer } from '@/lib/prayer';
import { dayKey } from '@/lib/tasks';
import { useSettings } from '@/stores/settings';

// Widget Android « Adhan » : on envoie les horaires de 8 jours. Le widget choisit seul la prochaine
// prière et fait défiler le compte à rebours, même si l'app reste fermée plusieurs jours.

const DAYS = 8;

function placeLabel(lang: 'ar' | 'fr'): string {
  const place = usePrayer.getState().place;
  if (!place) return '';
  // Ville de la liste : nom dans la langue de l'app ; sinon le libellé enregistré (position GPS)
  const city = CITIES.find(c => Math.abs(c.lat - place.lat) < 1e-3 && Math.abs(c.lng - place.lng) < 1e-3);
  return city ? city[lang] : place.label;
}

export function syncPrayerWidget() {
  if (!Alerts?.setPrayerWidget) return;
  const t = getT();
  const lang = useSettings.getState().lang;
  const days = [];
  const start = new Date();
  start.setHours(12, 0, 0, 0);
  for (let i = -1; i < DAYS; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const times = timesFor(d);
    if (!times) break;
    days.push({
      key: dayKey(d),
      hijri: hijriDate(d, lang) ?? '',
      times: Object.fromEntries([...SALAT, 'sunrise' as const].map(n => [n, times[n].getTime()])),
    });
  }
  Alerts.setPrayerWidget({
    days,
    labels: {
      rtl: String(lang === 'ar'),
      title: t.tabAdhan,
      place: placeLabel(lang),
      in: t.widgetIn,
      openApp: t.widgetChoosePlace,
      names: Object.fromEntries(SALAT.map(n => [n, t.prayerNames[n]])),
    },
  });
}

let started = false;
/** À appeler une fois au démarrage. */
export function startPrayerWidget() {
  if (started) return;
  started = true;
  syncPrayerWidget();
  usePrayer.subscribe((s, p) => (s.place !== p.place || s.method !== p.method || s.hanafi !== p.hanafi || s.offsets !== p.offsets) && syncPrayerWidget());
  useSettings.subscribe((s, p) => s.lang !== p.lang && syncPrayerWidget());
  AppState.addEventListener('change', s => s === 'active' && syncPrayerWidget());
}
