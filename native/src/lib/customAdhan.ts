import { Directory, File, Paths } from 'expo-file-system';

import { DEFAULT_VOICE } from '@/data/adhanVoices';
import { Alerts } from '@/lib/alerts';
import { usePrayer, type CustomAdhan } from '@/lib/prayer';

// Adhans choisis dans les fichiers du téléphone (Android). Le fichier est copié dans l'app :
// l'adhan sonne même si l'original est déplacé ou supprimé. Rien ne quitte l'appareil.
const dir = () => new Directory(Paths.document, 'adhan');
const fileOf = (id: string) => new File(dir(), id.slice('file:'.length));
const MAX_MS = 10 * 60_000;

export type PickResult = 'added' | 'canceled' | 'unreadable' | 'tooLong';

export async function pickAdhan(): Promise<PickResult> {
  if (!Alerts) return 'canceled';
  const picked = await File.pickFileAsync({ mimeTypes: ['audio/*', 'application/ogg'] });
  if (picked.canceled) return 'canceled';
  const src = picked.result;
  const name = ((await Alerts.fileDisplayName(src.uri)) ?? src.name).replace(/\.[a-z0-9]{2,4}$/i, '').trim() || 'Adhan';
  const fileName = `adhan_${Date.now()}`;
  const id = `file:${fileName}`;
  const dest = new File(dir(), fileName);
  try {
    dir().create({ intermediates: true, idempotent: true });
    await src.copy(dest);
    const ms = await Alerts.voiceDuration(id);
    if (ms <= 0 || ms > MAX_MS) {
      dest.delete();
      return ms > MAX_MS ? 'tooLong' : 'unreadable';
    }
  } catch {
    if (dest.exists) dest.delete();
    return 'unreadable';
  }
  const { customAdhans, set } = usePrayer.getState();
  set({ customAdhans: [...customAdhans, { id, name }], adhanVoice: id });
  return 'added';
}

/** Retire un adhan ajouté ; s'il était choisi, retour à l'adhan d'origine. L'original reste sur le téléphone. */
export function removeAdhan(a: CustomAdhan) {
  Alerts?.stopAdhan();
  const { customAdhans, adhanVoice, set } = usePrayer.getState();
  set({ customAdhans: customAdhans.filter(x => x.id !== a.id), adhanVoice: adhanVoice === a.id ? DEFAULT_VOICE : adhanVoice });
  const f = fileOf(a.id);
  if (f.exists) f.delete();
}
