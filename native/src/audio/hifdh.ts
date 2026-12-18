import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { player, seekTo, setHifdhHandlers, usePlayer } from '@/audio/player';
import { SURAHS } from '@/data/surahs';
import { getT } from '@/i18n';
import { zustandStorage } from '@/lib/storage';
import { toast } from '@/lib/toast';
import { useSettings } from '@/stores/settings';

// Mode Hifdh : chaque verset est joué `reps` fois, du verset `from` au verset `to`, le passage
// entier étant répété `rounds` fois (0 = sans fin). Audio verset par verset d'everyayah.com
// (fichiers SSSAAA.mp3 ; SSS000.mp3 = Basmala de la sourate), comme sur le site.
export const HIFDH_RECITERS = [
  { id: 'Alafasy_128kbps', fr: 'Mishary Al-Afasy', ar: 'مشاري العفاسي' },
  { id: 'Abdul_Basit_Murattal_192kbps', fr: 'Abdul Basit (Murattal)', ar: 'عبد الباسط عبد الصمد' },
  { id: 'Husary_128kbps', fr: 'Mahmoud Al-Husary', ar: 'محمود خليل الحصري' },
  { id: 'Minshawy_Murattal_128kbps', fr: 'Al-Minshawi', ar: 'محمد صديق المنشاوي' },
  { id: 'Abdurrahmaan_As-Sudais_192kbps', fr: 'As-Sudais', ar: 'عبد الرحمن السديس' },
  { id: 'Saood_ash-Shuraym_128kbps', fr: 'Ash-Shuraim', ar: 'سعود الشريم' },
];
export const REPS = [1, 3, 5, 7, 10, 20];
export const ROUNDS = [1, 2, 3, 5, 0];

/** Temps pour réciter soi-même : jamais, une fois après chaque verset, ou après chaque répétition */
export type Recite = 'off' | 'verse' | 'rep';
export type HifdhConfig = { n: number; from: number; to: number; reps: number; rounds: number; reciter: string; hideText: boolean; recite: Recite };
/** Passage déjà travaillé : `done` = séances terminées, `known` = marqué comme mémorisé */
export type Passage = { n: number; from: number; to: number; at: number; done: number; known: boolean };

type HifdhState = HifdhConfig & {
  passages: Passage[];
  active: boolean;
  /** La dernière séance est allée au bout : l'écran propose la suite */
  finished: boolean;
  /** Le verset est rejoué sans le son : c'est au tour de l'utilisateur de réciter */
  silent: boolean;
  /** Récitateur en cours d'essai (« Écouter »), hors séance */
  preview: string | null;
  ayah: number; // 0 = Basmala
  rep: number;
  round: number;
  setConfig: (patch: Partial<HifdhConfig>) => void;
};

export const useHifdh = create<HifdhState>()(
  persist(
    set => ({
      n: 1,
      from: 1,
      to: 7,
      reps: 3,
      rounds: 1,
      reciter: HIFDH_RECITERS[0].id,
      hideText: false,
      recite: 'off',
      passages: [],
      active: false,
      finished: false,
      silent: false,
      preview: null,
      ayah: 1,
      rep: 1,
      round: 1,
      setConfig: patch => set(patch),
    }),
    {
      name: 'hifdh',
      storage: zustandStorage,
      version: 1,
      // Seule la configuration est gardée ; une séance ne reprend jamais toute seule au démarrage
      partialize: s => ({ n: s.n, from: s.from, to: s.to, reps: s.reps, rounds: s.rounds, reciter: s.reciter, hideText: s.hideText, recite: s.recite, passages: s.passages }),
    },
  ),
);

const pad = (x: number) => String(x).padStart(3, '0');
const hasBasmala = (n: number) => n !== 1 && n !== 9;

const samePassage = (a: { n: number; from: number; to: number }, b: { n: number; from: number; to: number }) => a.n === b.n && a.from === b.from && a.to === b.to;

/** Met à jour le passage (créé au besoin) et le place en tête de liste. */
function touchPassage(p: { n: number; from: number; to: number }, patch: (old: Passage) => Partial<Passage>) {
  const { passages } = useHifdh.getState();
  const old = passages.find(x => samePassage(x, p)) ?? { n: p.n, from: p.from, to: p.to, at: 0, done: 0, known: false };
  useHifdh.setState({ passages: [{ ...old, ...patch(old), at: Date.now() }, ...passages.filter(x => !samePassage(x, p))] });
}

export const setKnown = (p: { n: number; from: number; to: number }, known: boolean) => {
  const { passages } = useHifdh.getState();
  if (passages.some(x => samePassage(x, p))) useHifdh.setState({ passages: passages.map(x => (samePassage(x, p) ? { ...x, known } : x)) });
  else touchPassage(p, () => ({ known }));
};

export const removePassage = (p: Passage) => useHifdh.setState({ passages: useHifdh.getState().passages.filter(x => !samePassage(x, p)) });

/** Nombre de versets mémorisés d'une sourate (les passages peuvent se chevaucher). */
export function knownVerses(passages: Passage[], n: number) {
  const set = new Set<number>();
  for (const p of passages) if (p.known && p.n === n) for (let a = p.from; a <= p.to; a++) set.add(a);
  return set.size;
}

/** Passage suivant, de même longueur ; après la fin d'une sourate, le début de la suivante. */
export function nextPassage({ n, from, to }: { n: number; from: number; to: number }) {
  const len = to - from + 1;
  if (to < SURAHS[n - 1].verses) return { n, from: to + 1, to: Math.min(SURAHS[n - 1].verses, to + len) };
  return n < 114 ? { n: n + 1, from: 1, to: Math.min(SURAHS[n].verses, len) } : null;
}

/** Change de passage (hors séance). */
export const selectPassage = (p: { n: number; from: number; to: number }) => useHifdh.setState({ n: p.n, from: p.from, to: p.to, finished: false });

function playCurrent() {
  const { n, ayah, reciter, silent } = useHifdh.getState();
  player.volume = silent ? 0 : 1;
  player.replace({ uri: `https://everyayah.com/data/${reciter}/${pad(n)}${pad(ayah)}.mp3` });
  player.setPlaybackRate(useSettings.getState().rate);
  player.play();
  usePlayer.setState({ mode: 'hifdh', surah: n, playing: true, currentTime: 0, duration: 0 });
  const s = SURAHS[n - 1];
  const t = getT();
  try {
    player.setActiveForLockScreen(true, { title: `${t.hifdhTitle} · ${s.tr} ${ayah || ''}`.trim(), artist: `سورة ${s.ar}`, albumTitle: 'Wirdan' });
  } catch {
    // web
  }
}

function replay() {
  player
    .seekTo(0)
    .then(() => player.play())
    .catch(() => playCurrent());
}

export function startHifdh() {
  const { n, from, to } = useHifdh.getState();
  const v = SURAHS[n - 1].verses;
  const f = Math.min(Math.max(1, from), v);
  const last = Math.min(Math.max(f, to), v);
  touchPassage({ n, from: f, to: last }, () => ({}));
  useHifdh.setState({ active: true, finished: false, silent: false, preview: null, from: f, to: last, ayah: f === 1 && hasBasmala(n) ? 0 : f, rep: 1, round: 1 });
  playCurrent();
}

export function stopHifdh() {
  player.pause();
  player.volume = 1;
  useHifdh.setState({ active: false, silent: false, preview: null });
  usePlayer.setState({ mode: 'surah', surah: null, playing: false });
  try {
    player.clearLockScreenControls();
  } catch {
    // web
  }
}

/** « Écouter » un récitateur avant de le choisir : le premier verset du passage, une seule fois. */
export function previewReciter(id: string) {
  const { n, from, preview } = useHifdh.getState();
  if (preview) stopHifdh();
  if (preview === id) return;
  try {
    player.clearLockScreenControls();
  } catch {
    // web
  }
  player.volume = 1;
  player.replace({ uri: `https://everyayah.com/data/${id}/${pad(n)}${pad(from)}.mp3` });
  player.setPlaybackRate(useSettings.getState().rate);
  player.play();
  // surah null : pas de mini-lecteur pour un simple essai
  usePlayer.setState({ mode: 'hifdh', surah: null, playing: true, currentTime: 0, duration: 0 });
  useHifdh.setState({ preview: id });
}

/** Changement de voix : pendant une séance, le verset en cours reprend avec elle. */
export function chooseReciter(reciter: string) {
  const { active, preview } = useHifdh.getState();
  if (preview) stopHifdh();
  useHifdh.setState({ reciter });
  if (active) playCurrent();
}

function goTo(ayah: number) {
  useHifdh.setState({ ayah, rep: 1, silent: false });
  playCurrent();
}

/** Verset suivant dans le passage ; à la fin, nouveau tour ou fin de la séance. */
function nextVerse() {
  const { n, ayah, from, to, round, rounds } = useHifdh.getState();
  if (ayah === 0) return goTo(from);
  if (ayah < to) return goTo(ayah + 1);
  if (rounds === 0 || round < rounds) {
    useHifdh.setState({ round: round + 1 });
    return goTo(from);
  }
  touchPassage({ n, from, to }, old => ({ done: old.done + 1 }));
  stopHifdh();
  useHifdh.setState({ finished: true });
  toast(getT().hifdhDone);
}

export function stepVerse(dir: 1 | -1) {
  const { ayah, from, to, active } = useHifdh.getState();
  if (!active) return;
  if (dir === 1) return ayah < to ? goTo(Math.max(from, ayah + 1)) : undefined;
  if (ayah > from) goTo(ayah - 1);
  else goTo(ayah); // recommencer le premier verset
}

setHifdhHandlers({
  onFinish: () => {
    const { active, ayah, rep, reps, recite, silent, preview } = useHifdh.getState();
    if (preview) return stopHifdh();
    if (!active) return;
    // Pause pour réciter : le même verset repasse sans le son. Un minuteur s'arrêterait écran éteint,
    // alors que la fin d'un fichier audio est toujours signalée.
    if (ayah !== 0 && !silent && (recite === 'rep' || (recite === 'verse' && rep >= reps))) {
      useHifdh.setState({ silent: true });
      player.volume = 0;
      return replay();
    }
    if (ayah !== 0 && rep < reps) {
      useHifdh.setState({ rep: rep + 1, silent: false });
      player.volume = 1;
      return replay();
    }
    nextVerse();
  },
  // Certains récitateurs n'ont pas de fichier Basmala séparé : on passe directement au verset.
  onError: () => {
    const { active, ayah, from, preview } = useHifdh.getState();
    if (preview) {
      toast(getT().hifdhNeedsNet);
      stopHifdh();
      return true;
    }
    if (!active) return false;
    if (ayah === 0) {
      goTo(from);
      return true;
    }
    toast(getT().hifdhNeedsNet);
    stopHifdh();
    return true;
  },
  step: dir => stepVerse(dir),
});

/** Avance manuelle dans le verset en cours (−5 s), utile pour réécouter un passage difficile. */
export const rewindHifdh = () => seekTo(player.currentTime - 5);

// Lancer une sourate normale (ou toute autre écoute) met fin à la séance de Hifdh
usePlayer.subscribe((s, prev) => {
  if (prev.mode !== 'hifdh' || s.mode !== 'surah') return;
  player.volume = 1;
  const { active, preview } = useHifdh.getState();
  if (active || preview) useHifdh.setState({ active: false, silent: false, preview: null });
});
