import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { zustandStorage } from '@/lib/storage';
import { norm } from '@/lib/text';
import { today } from '@/stores/reading';

// Hisn al-Muslim (API officielle hisnmuslim.com), inclus dans l'app : voir scripts/fetch-adhkar.mjs
export type Dhikr = { id: number; text: string; repeat: number; audio: string };
export type Chapter = { id: number; title: string; audio: string; items: Dhikr[] };

/** Répétitions erronées dans les données de hisnmuslim.com (le texte dit « سبع مرات », repeat = 1) */
const REPEAT_FIX: Record<number, number> = { 83: 7 };

let chapters: Chapter[] | null = null;
export function getChapters(): Chapter[] {
  if (!chapters) {
    chapters = (require('../../assets/data/adhkar.json') as Chapter[]).map(c => ({
      ...c,
      items: c.items.map(d => (REPEAT_FIX[d.id] ? { ...d, repeat: REPEAT_FIX[d.id] } : d)),
    }));
  }
  return chapters;
}
export const getChapter = (id: number) => getChapters().find(c => c.id === id);

/** Chapitres mis en avant (dans cet ordre) sur l'écran des adhkar. */
export const FEATURED: { id: number; icon: 'sunny' | 'moon' | 'bed' | 'alarm' | 'hand-left' | 'refresh' | 'sparkles' | 'heart' }[] = [
  { id: 27, icon: 'sunny' }, // matin et soir
  { id: 28, icon: 'bed' }, // sommeil
  { id: 1, icon: 'alarm' }, // réveil
  { id: 25, icon: 'hand-left' }, // après la prière
  { id: 129, icon: 'refresh' }, // istighfar
  { id: 130, icon: 'sparkles' }, // tasbih
  { id: 34, icon: 'heart' }, // soucis et tristesse
];

let searchIndex: string[] | null = null;
export function searchChapters(q: string): Chapter[] {
  const all = getChapters();
  const nq = norm(q);
  if (!nq) return all;
  searchIndex ??= all.map(c => norm(`${c.title} ${c.items.map(i => i.text).join(' ')}`));
  return all.filter((_, i) => searchIndex![i].includes(nq));
}

export const ADHKAR_SIZES = [19, 21, 24, 27, 30, 34];

/** Compteurs du jour (remis à zéro chaque jour) : id du dhikr → nombre de fois récité. */
type AdhkarState = {
  day: string;
  counts: Record<number, number>;
  /**
   * Séance (« 2026-12-18:morning ») où un chapitre a été compté aujourd'hui : le chapitre du matin
   * sert aussi le soir, ses compteurs repartent alors de zéro (même règle que le widget).
   */
  owners: Record<number, string>;
  /** Taille du texte des adhkar (écran de concentration) */
  size: number;
  setSize: (size: number) => void;
  increment: (d: Dhikr) => void;
  /** Le chapitre est récité dans cette séance : efface les compteurs d'une autre séance du jour */
  claim: (c: Chapter, session: string) => void;
  /** Annule la dernière répétition (erreur de toucher) */
  decrement: (d: Dhikr) => void;
  resetChapter: (c: Chapter) => void;
};

export const useAdhkar = create<AdhkarState>()(
  persist(
    (set, get) => ({
      day: today(),
      counts: {},
      owners: {},
      size: 24,
      setSize: size => set({ size }),
      increment: d => {
        const fresh = get().day !== today();
        const counts = fresh ? {} : { ...get().counts };
        counts[d.id] = Math.min(d.repeat, (counts[d.id] ?? 0) + 1);
        set(fresh ? { day: today(), counts, owners: {} } : { day: today(), counts });
      },
      claim: (c, session) => {
        const fresh = get().day !== today();
        const owner = fresh ? undefined : get().owners[c.id];
        if (owner === session) return;
        const counts = fresh ? {} : { ...get().counts };
        if (owner) for (const d of c.items) delete counts[d.id];
        set({ day: today(), counts, owners: { ...(fresh ? {} : get().owners), [c.id]: session } });
      },
      decrement: d => {
        if (get().day !== today()) return;
        const counts = { ...get().counts };
        const n = (counts[d.id] ?? 0) - 1;
        if (n > 0) counts[d.id] = n;
        else delete counts[d.id];
        set({ counts });
      },
      resetChapter: c => {
        const counts = { ...get().counts };
        for (const d of c.items) delete counts[d.id];
        set({ counts });
      },
    }),
    { name: 'adhkar', storage: zustandStorage, version: 1 },
  ),
);

/** Nombre de fois récité aujourd'hui (0 si le compteur date d'un autre jour). */
export const useCount = (id: number) => useAdhkar(s => (s.day === today() ? (s.counts[id] ?? 0) : 0));

/** Compteurs du chapitre vus depuis une séance : à zéro s'il a été compté dans une autre séance aujourd'hui. */
export function sessionCounts(c: Chapter, s: Pick<AdhkarState, 'counts' | 'owners' | 'day'>, session: string): Record<number, number> {
  if (s.day !== today()) return {};
  const owner = s.owners?.[c.id];
  if (!owner || owner === session) return s.counts;
  const counts = { ...s.counts };
  for (const d of c.items) delete counts[d.id];
  return counts;
}

export function chapterProgress(c: Chapter, counts: Record<number, number>, day: string) {
  const fresh = day !== today();
  const n = (d: Dhikr) => (fresh ? 0 : Math.min(d.repeat, counts[d.id] ?? 0));
  return {
    done: c.items.filter(d => n(d) >= d.repeat).length,
    total: c.items.length,
    // Répétitions faites / à faire sur toute la section (avancement plus fin que le nombre d'adhkar)
    reps: c.items.reduce((s, d) => s + n(d), 0),
    totalReps: c.items.reduce((s, d) => s + d.repeat, 0),
    /** Premier dhikr pas encore terminé (pour « Reprendre ») */
    nextIndex: c.items.findIndex(d => n(d) < d.repeat),
  };
}
