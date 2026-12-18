// Les actes de la journée d'un musulman, avec leur importance de base et leur créneau horaire.
// importance : 5 = obligatoire (fard), 4 = sunna très recommandée, 3 = sunna, 2 = surérogatoire, 1 = bien.
// Le créneau [début, fin] sert à l'urgence : la tâche devient « urgente » vers la fin, « manquée » après.

export type DayCtx = {
  /** Jour civil (le jour « islamique » va de Fajr à Fajr du lendemain) */
  date: Date;
  weekday: number; // 0 = dimanche … 5 = vendredi
  hijriDay: number | null;
  hijriMonth: number | null;
  t: Record<'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha', number>;
  /** Fajr du lendemain (fin des tâches de la nuit) */
  nextFajr: number;
  /** Milieu de la nuit (entre Maghrib et Fajr) : fin du temps préféré d'Isha */
  midnight: number;
};

export type TaskKind = 'fard' | 'wajib' | 'sunnah' | 'nafl' | 'custom';

export type TaskDef = {
  id: string;
  ar: string;
  fr: string;
  kind: TaskKind;
  importance: 1 | 2 | 3 | 4 | 5;
  /** Créneau du jour (ms), ou null si la tâche ne s'applique pas ce jour-là */
  window: (d: DayCtx) => [number, number] | null;
  /** Début de l'urgence (ms) ; par défaut le dernier quart du créneau (entre 20 min et 3 h) */
  urgentAt?: (d: DayCtx) => number;
  /** Écran à ouvrir */
  url?: string;
  defaultOn: boolean;
};

const MIN = 60_000;
const isFriday = (d: DayCtx) => d.weekday === 5;

export const TASKS: TaskDef[] = [
  // Prières obligatoires : du début de la prière au début de la suivante
  {
    id: 'fajr',
    ar: 'صلاة الفجر',
    fr: 'Prière du Fajr',
    kind: 'fard',
    importance: 5,
    window: d => [d.t.fajr, d.t.sunrise],
    url: '/adhan',
    defaultOn: true,
  },
  {
    id: 'dhuhr',
    ar: 'صلاة الظهر',
    fr: 'Prière du Dhuhr',
    kind: 'fard',
    importance: 5,
    window: d => (isFriday(d) ? null : [d.t.dhuhr, d.t.asr]),
    url: '/adhan',
    defaultOn: true,
  },
  {
    id: 'jumuah',
    ar: 'صلاة الجمعة',
    fr: 'Prière du vendredi (Jumu‘a)',
    kind: 'fard',
    importance: 5,
    window: d => (isFriday(d) ? [d.t.dhuhr, d.t.asr] : null),
    url: '/adhan',
    defaultOn: true,
  },
  {
    id: 'asr',
    ar: 'صلاة العصر',
    fr: 'Prière du ‘Asr',
    kind: 'fard',
    importance: 5,
    window: d => [d.t.asr, d.t.maghrib],
    urgentAt: d => d.t.maghrib - 40 * MIN,
    url: '/adhan',
    defaultOn: true,
  },
  {
    id: 'maghrib',
    ar: 'صلاة المغرب',
    fr: 'Prière du Maghrib',
    kind: 'fard',
    importance: 5,
    window: d => [d.t.maghrib, d.t.isha],
    url: '/adhan',
    defaultOn: true,
  },
  {
    id: 'isha',
    ar: 'صلاة العشاء',
    fr: 'Prière de l’Isha',
    kind: 'fard',
    importance: 5,
    window: d => [d.t.isha, d.nextFajr],
    urgentAt: d => d.midnight,
    url: '/adhan',
    defaultOn: true,
  },
  // Ramadan : jeûne obligatoire
  {
    id: 'ramadan',
    ar: 'صيام رمضان',
    fr: 'Jeûne de Ramadan',
    kind: 'fard',
    importance: 5,
    window: d => (d.hijriMonth === 9 ? [d.t.fajr, d.t.maghrib] : null),
    defaultOn: true,
  },
  // Sunnas très recommandées
  {
    id: 'fajrSunnah',
    ar: 'سنة الفجر (ركعتان)',
    fr: 'Sunna du Fajr (2 rak‘a)',
    kind: 'sunnah',
    importance: 4,
    window: d => [d.t.fajr, d.t.sunrise],
    defaultOn: true,
  },
  {
    id: 'witr',
    ar: 'صلاة الوتر',
    fr: 'Prière du Witr',
    kind: 'wajib',
    importance: 4,
    window: d => [d.t.isha, d.nextFajr],
    urgentAt: d => d.nextFajr - 90 * MIN,
    defaultOn: true,
  },
  {
    id: 'morning',
    ar: 'أذكار الصباح',
    fr: 'Adhkar du matin',
    kind: 'sunnah',
    importance: 4,
    window: d => [d.t.fajr, d.t.dhuhr],
    urgentAt: d => d.t.sunrise + 60 * MIN,
    url: '/adhkar/27',
    defaultOn: true,
  },
  {
    id: 'evening',
    ar: 'أذكار المساء',
    fr: 'Adhkar du soir',
    kind: 'sunnah',
    importance: 4,
    window: d => [d.t.asr, d.t.maghrib],
    url: '/adhkar/27',
    defaultOn: true,
  },
  {
    id: 'wird',
    ar: 'الورد اليومي من القرآن',
    fr: 'Wird quotidien de Coran',
    kind: 'sunnah',
    importance: 4,
    window: d => [d.t.fajr, d.midnight],
    url: '/read',
    defaultOn: true,
  },
  {
    id: 'kahf',
    ar: 'سورة الكهف',
    fr: 'Sourate al-Kahf',
    kind: 'sunnah',
    importance: 3,
    window: d => (isFriday(d) ? [d.t.fajr, d.t.maghrib] : null),
    url: '/reader/18',
    defaultOn: true,
  },
  // Sunnas
  {
    id: 'rawatib',
    ar: 'السنن الرواتب (12 ركعة)',
    fr: 'Sunan rawatib (12 rak‘a)',
    kind: 'sunnah',
    importance: 3,
    window: d => [d.t.dhuhr, d.midnight],
    defaultOn: true,
  },
  {
    id: 'afterPrayer',
    ar: 'أذكار بعد الصلاة',
    fr: 'Adhkar après la prière',
    kind: 'sunnah',
    importance: 3,
    window: d => [d.t.fajr, d.midnight],
    url: '/adhkar/25',
    defaultOn: true,
  },
  {
    id: 'sleep',
    ar: 'أذكار النوم',
    fr: 'Adhkar du coucher',
    kind: 'sunnah',
    importance: 3,
    window: d => [d.t.isha, d.nextFajr],
    urgentAt: d => d.midnight,
    url: '/adhkar/28',
    defaultOn: true,
  },
  {
    id: 'monThu',
    ar: 'صيام الاثنين والخميس',
    fr: 'Jeûne du lundi / jeudi',
    kind: 'nafl',
    importance: 2,
    window: d => ((d.weekday === 1 || d.weekday === 4) && d.hijriMonth !== 9 ? [d.t.fajr, d.t.maghrib] : null),
    defaultOn: true,
  },
  {
    id: 'whiteDays',
    ar: 'صيام الأيام البيض',
    fr: 'Jeûne des jours blancs (13-14-15)',
    kind: 'nafl',
    importance: 2,
    window: d => (d.hijriDay !== null && d.hijriDay >= 13 && d.hijriDay <= 15 && d.hijriMonth !== 9 ? [d.t.fajr, d.t.maghrib] : null),
    defaultOn: true,
  },
  {
    id: 'salawat',
    ar: 'الإكثار من الصلاة على النبي ﷺ',
    fr: 'Prières sur le Prophète ﷺ',
    kind: 'sunnah',
    importance: 2,
    window: d => (isFriday(d) ? [d.t.fajr, d.t.maghrib] : null),
    defaultOn: true,
  },
  {
    id: 'duha',
    ar: 'صلاة الضحى',
    fr: 'Prière du Duha',
    kind: 'nafl',
    importance: 2,
    window: d => [d.t.sunrise + 15 * MIN, d.t.dhuhr - 10 * MIN],
    defaultOn: true,
  },
  {
    id: 'qiyam',
    ar: 'قيام الليل',
    fr: 'Prière de nuit (Qiyam)',
    kind: 'nafl',
    importance: 2,
    window: d => [d.t.isha, d.nextFajr],
    urgentAt: d => d.nextFajr - 60 * MIN,
    defaultOn: false,
  },
  {
    id: 'istighfar',
    ar: 'الاستغفار (100 مرة)',
    fr: 'Istighfar (100 fois)',
    kind: 'nafl',
    importance: 2,
    window: d => [d.t.fajr, d.midnight],
    url: '/adhkar/129',
    defaultOn: true,
  },
  {
    id: 'sadaqa',
    ar: 'صدقة ولو قليلة',
    fr: 'Une aumône, même petite',
    kind: 'nafl',
    importance: 1,
    window: d => [d.t.fajr, d.t.maghrib],
    defaultOn: false,
  },
];

export const getTask = (id: string) => TASKS.find(t => t.id === id);

// --- Tâches ajoutées par l'utilisateur ---

/** Moment de la journée d'une tâche personnelle (bornes : horaires de prière du jour) */
export type CustomSlot = 'day' | 'morning' | 'afternoon' | 'evening' | 'night';
export const CUSTOM_SLOTS: CustomSlot[] = ['day', 'morning', 'afternoon', 'evening', 'night'];

export type CustomTask = {
  id: string; // « c_… »
  title: string;
  importance: 1 | 2 | 3 | 4;
  slot: CustomSlot;
  /** Jours de la semaine (0 = dimanche) ; vide = tous les jours */
  days: number[];
};

const SLOT_WINDOW: Record<CustomSlot, (d: DayCtx) => [number, number]> = {
  day: d => [d.t.fajr, d.midnight],
  morning: d => [d.t.fajr, d.t.dhuhr],
  afternoon: d => [d.t.dhuhr, d.t.maghrib],
  evening: d => [d.t.maghrib, d.midnight],
  night: d => [d.t.isha, d.nextFajr],
};

export function customDef(c: CustomTask): TaskDef {
  return {
    id: c.id,
    ar: c.title,
    fr: c.title,
    kind: 'custom',
    importance: c.importance,
    window: d => (c.days.length === 0 || c.days.includes(d.weekday) ? SLOT_WINDOW[c.slot](d) : null),
    defaultOn: true,
  };
}
