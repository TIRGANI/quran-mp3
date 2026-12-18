import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { DhikrFreq } from '@/data/dhikr';
import { RECITERS } from '@/data/reciters';
import { zustandStorage } from '@/lib/storage';

export type Lang = 'ar' | 'fr';
export type ThemePref = 'system' | 'light' | 'dark';
export type Reminder = { on: boolean; hour: number; minute: number };
export type ReminderKey = 'wird' | 'morning' | 'evening' | 'sleep' | 'kahf';
export const DEFAULT_REMINDERS: Record<ReminderKey, Reminder> = {
  wird: { on: false, hour: 20, minute: 0 },
  morning: { on: false, hour: 6, minute: 30 },
  evening: { on: false, hour: 17, minute: 30 },
  sleep: { on: false, hour: 22, minute: 30 },
  kahf: { on: false, hour: 10, minute: 0 }, // chaque vendredi
};

type SettingsState = {
  lang: Lang;
  theme: ThemePref;
  reciterId: string;
  /** Dernier récitateur choisi dans chaque lecture (pour passer de Hafs à Warsh et revenir) */
  reciterByRiwaya: { hafs?: string; warsh?: string };
  rate: number;
  autoNext: boolean; // enchaîner les sourates
  repeat: boolean; // répéter la sourate
  autoSave: boolean; // garder hors ligne les sourates écoutées
  reminders: Record<ReminderKey, Reminder>;
  /** Bulle de dhikr par-dessus les autres applis (Android) */
  dhikr: { on: boolean; freq: DhikrFreq };
  /** Onglet Coran : écouter ou lire (la même liste de sourates) */
  quranMode: 'listen' | 'read';
  /** Présentation du premier lancement déjà vue */
  onboarded: boolean;
  /** Astuces déjà fermées, par écran */
  seenTips: Record<string, true>;
  set: (patch: Partial<Omit<SettingsState, 'set'>>) => void;
};

export const useSettings = create<SettingsState>()(
  persist(
    set => ({
      lang: 'ar', // arabe par défaut, comme sur le site
      theme: 'system',
      reciterId: RECITERS[0].id,
      reciterByRiwaya: {},
      rate: 1,
      autoNext: true,
      repeat: false,
      autoSave: true, // comme sur le site : la sourate écoutée et la suivante restent disponibles hors connexion
      reminders: DEFAULT_REMINDERS,
      dhikr: { on: false, freq: 'medium' },
      quranMode: 'listen',
      onboarded: false,
      seenTips: {},
      set: patch => set(patch),
    }),
    {
      name: 'settings',
      storage: zustandStorage,
      version: 2,
      // v2 : écoute hors connexion activée par défaut (avant, désactivée et cachée dans les réglages)
      migrate: (persisted, version) => {
        const p = (persisted ?? {}) as Partial<SettingsState>;
        return (version < 2 ? { ...p, autoSave: true } : p) as SettingsState;
      },
      // Nouveaux rappels ajoutés plus tard : complétés avec leurs valeurs par défaut
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<SettingsState>;
        return { ...current, ...p, reminders: { ...DEFAULT_REMINDERS, ...p.reminders } };
      },
    },
  ),
);

export const getReciter = (id: string) => RECITERS.find(r => r.id === id) ?? RECITERS[0];
export const useReciter = () => getReciter(useSettings(s => s.reciterId));
