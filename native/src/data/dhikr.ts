// Adhkar courts affichés dans la bulle, l'un après l'autre.
export const BUBBLE_DHIKR = [
  'سبحان الله وبحمده',
  'سبحان الله العظيم',
  'الحمد لله',
  'لا إله إلا الله',
  'الله أكبر',
  'أستغفر الله وأتوب إليه',
  'اللهم صلِّ وسلِّم على نبينا محمد',
  'لا حول ولا قوة إلا بالله',
  'سبحان الله وبحمده، سبحان الله العظيم',
  'حسبي الله ونعم الوكيل',
  'لا إله إلا أنت سبحانك إني كنت من الظالمين',
  'رب اغفر لي ولوالديّ',
  'سبحان الله، والحمد لله، ولا إله إلا الله، والله أكبر',
  'لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير',
];

export type DhikrFreq = 'high' | 'medium' | 'low' | 'rare';
/** Nombre de bulles par jour (entre 7 h et 23 h) */
export const DHIKR_PER_DAY: Record<DhikrFreq, number> = { high: 20, medium: 10, low: 5, rare: 2 };
export const DHIKR_START_MIN = 7 * 60;
export const DHIKR_END_MIN = 23 * 60;
