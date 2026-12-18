import { Coordinates, Qibla } from 'adhan';
import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import { Alerts } from '@/lib/alerts';

const KAABA = { lat: 21.42252, lng: 39.82621 };
const rad = (d: number) => (d * Math.PI) / 180;

/** Direction de la Kaaba depuis un lieu, en degrés depuis le nord géographique (sens horaire). */
export const qiblaBearing = (p: { lat: number; lng: number }) => Qibla(new Coordinates(p.lat, p.lng));

/** Distance à la Kaaba, en km. */
export function kaabaDistance(p: { lat: number; lng: number }) {
  const a = Math.sin(rad(KAABA.lat - p.lat) / 2) ** 2 + Math.cos(rad(p.lat)) * Math.cos(rad(KAABA.lat)) * Math.sin(rad(KAABA.lng - p.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

/** Écart le plus court de `from` vers `to`, entre −180 et 180 (positif = vers la droite). */
export const turn = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;

export type Compass = {
  /** Cap du haut du téléphone (nord géographique), null avant la première mesure */
  heading: number | null;
  /** Boussole peu fiable : à étalonner */
  weak: boolean;
  /** Pas de boussole sur ce téléphone */
  missing: boolean;
};

/** Cap du téléphone tant que l'écran est ouvert. */
export function useCompass(place: { lat: number; lng: number } | null): Compass {
  const [state, setState] = useState<Compass>({ heading: null, weak: false, missing: false });
  const lat = place?.lat;
  const lng = place?.lng;
  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    if (Alerts?.startCompass && Alerts.addListener) {
      const native = Alerts;
      const sub = Alerts.addListener('onHeading', e => setState({ heading: e.heading, weak: e.accuracy < 2, missing: false }));
      const ok = Alerts.startCompass(lat, lng);
      const timer = ok ? undefined : setTimeout(() => setState({ heading: null, weak: false, missing: true }));
      return () => {
        clearTimeout(timer);
        sub.remove();
        native.stopCompass?.();
      };
    }
    // iPhone : boussole du système
    let stop: (() => void) | undefined;
    let gone = false;
    Location.watchHeadingAsync(h => setState({ heading: h.trueHeading >= 0 ? h.trueHeading : h.magHeading, weak: h.accuracy < 2, missing: false }))
      .then(s => (gone ? s.remove() : (stop = () => s.remove())))
      .catch(() => setState({ heading: null, weak: false, missing: true }));
    return () => {
      gone = true;
      stop?.();
    };
  }, [lat, lng]);
  return state;
}
