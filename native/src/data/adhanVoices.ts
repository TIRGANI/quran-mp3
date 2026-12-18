// Voix de l'adhan (Android). Fichiers dans assets/sounds, déclarés dans app.json
// (plugin expo-notifications > sounds, copiés dans res/raw) ; sources et licences : assets/sounds/LICENSE.txt.
// `id` = nom du fichier sans extension.
export type AdhanVoice = { id: string; ar: string; fr: string };

export const ADHAN_VOICES: AdhanVoice[] = [
  { id: 'adhan_full', ar: 'الأذان الأصلي', fr: 'Adhan d’origine' },
  { id: 'adhan_makkah', ar: 'المسجد الحرام — مكة المكرمة', fr: 'Masjid al-Haram — La Mecque' },
  { id: 'adhan_fakhri', ar: 'صباح فخري — حلب', fr: 'Sabah Fakhri — Alep' },
  { id: 'adhan_azeez', ar: 'عاقب عزيز', fr: 'Aaqib Azeez' },
  { id: 'adhan_casablanca', ar: 'مسجد الحسن الثاني — الدار البيضاء', fr: 'Mosquée Hassan II — Casablanca' },
];

export const DEFAULT_VOICE = ADHAN_VOICES[0].id;
export const getVoice = (id: string) => ADHAN_VOICES.find(v => v.id === id) ?? ADHAN_VOICES[0];
