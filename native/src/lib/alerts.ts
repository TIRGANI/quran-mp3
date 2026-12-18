import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

// Module natif local (modules/wirdan-alerts), Android uniquement :
//  - l'adhan est joué par un service de l'app au lieu d'un son de notification (un message reçu
//    pendant l'adhan ne le coupe plus) ;
//  - la bulle de dhikr par-dessus les autres applis.
// Absent sur iOS / web (null) : on garde alors le son de notification.

export type NativeAdhan = {
  id: string;
  at: number;
  /** Fichier dans res/raw, sans extension (voir data/adhanVoices.ts), ou « file:nom » (lib/customAdhan.ts) */
  voice: string;
  short: boolean;
  title: string;
  body: string;
  ttlMin: number;
  alarm: boolean;
};

export type DhikrConfig = { on: boolean; perDay: number; startMin: number; endMin: number; texts: string[]; title: string };

type WirdanAlerts = {
  setLabels(labels: Record<string, string>): void;
  setAdhans(items: NativeAdhan[]): void;
  testAdhan(item: Omit<NativeAdhan, 'id' | 'at'>, delaySec: number): void;
  playAdhan(item: Omit<NativeAdhan, 'id' | 'at'>): void;
  /** Durée (ms) d'un adhan ajouté par l'utilisateur, 0 si illisible */
  voiceDuration(voice: string): Promise<number>;
  /** Nom d'un fichier choisi dans le sélecteur Android */
  fileDisplayName(uri: string): Promise<string | null>;
  stopAdhan(): void;
  isAdhanPlaying(): boolean;
  setDhikr(cfg: DhikrConfig): void;
  showDhikr(text: string): boolean;
  /** Boussole (écran Qibla) : cap vrai en degrés, précision 0 à 3 ; false si le téléphone n'en a pas */
  startCompass?(lat: number, lng: number): boolean;
  stopCompass?(): void;
  addListener?(event: 'onHeading', cb: (e: { heading: number; accuracy: number }) => void): { remove(): void };
  canDrawOverlays(): boolean;
  openOverlaySettings(): void;
  /** Tâches du jour pour les widgets (jour en cours + lendemain) */
  setTasks(payload: { days: unknown[]; done: Record<string, string[]>; labels: Record<string, string> }): void;
  /** Tâches cochées (y compris depuis un widget) pour un jour, null si inconnu */
  getTaskDone(day: string): string[] | null;
  /** Horaires des prochains jours pour le widget Adhan (absent avant la 2.7.1) */
  setPrayerWidget?(payload: { days: unknown[]; labels: Record<string, unknown> }): void;
  /** Widget Adhkar : séances, textes, et compteurs partagés avec l'app */
  setAdhkarWidget?(payload: { sessions: unknown[]; choices: unknown[]; chapters: Record<string, unknown[]>; labels: Record<string, string> }): void;
  setAdhkarCounts?(day: string, counts: Record<string, number>, owners: Record<string, string>, streak: number): void;
  getAdhkarCounts?(): { day: string; counts: Record<string, number> } | null;
};

export const Alerts = Platform.OS === 'android' ? requireOptionalNativeModule<WirdanAlerts>('WirdanAlerts') : null;
