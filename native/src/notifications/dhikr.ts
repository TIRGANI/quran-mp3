import { BUBBLE_DHIKR, DHIKR_END_MIN, DHIKR_PER_DAY, DHIKR_START_MIN } from '@/data/dhikr';
import { getT } from '@/i18n';
import { Alerts } from '@/lib/alerts';
import { useSettings } from '@/stores/settings';

/** Envoie les réglages de la bulle de dhikr au module natif (qui la programme lui-même ensuite). */
export function applyDhikr() {
  if (!Alerts) return;
  const { on, freq } = useSettings.getState().dhikr;
  Alerts.setDhikr({ on, perDay: DHIKR_PER_DAY[freq], startMin: DHIKR_START_MIN, endMin: DHIKR_END_MIN, texts: BUBBLE_DHIKR, title: getT().dhikrBubbleTitle });
}

/** Aperçu immédiat de la bulle ; false si l'autorisation « par-dessus les applis » manque. */
export function previewDhikr(): boolean {
  return Alerts?.showDhikr(BUBBLE_DHIKR[0]) ?? false;
}
