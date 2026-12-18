import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { Button, Card, Txt } from '@/components/ui';
import { ADHAN_VOICES } from '@/data/adhanVoices';
import { useIsRTL, useT } from '@/i18n';
import { Alerts } from '@/lib/alerts';
import { pickAdhan, removeAdhan } from '@/lib/customAdhan';
import { usePrayer } from '@/lib/prayer';
import { toast } from '@/lib/toast';
import { previewAdhan } from '@/notifications';
import { useColors } from '@/theme/colors';

/** Choix de la voix de l'adhan, avec écoute et ajout d'un fichier du téléphone (Android : joué par le service natif). */
export function AdhanVoicePicker() {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const voice = usePrayer(s => s.adhanVoice);
  const set = usePrayer(s => s.set);
  const custom = usePrayer(s => s.customAdhans);
  const silent = usePrayer(s => !s.adhanOn || s.adhanSound === 'simple');
  const [busy, setBusy] = useState(false);
  if (!Alerts) return null;

  const add = async () => {
    setBusy(true);
    try {
      const r = await pickAdhan();
      if (r === 'unreadable') toast(t.adhanFileBad);
      if (r === 'tooLong') toast(t.adhanFileLong);
    } catch {
      toast(t.adhanFileBad);
    } finally {
      setBusy(false);
    }
  };

  const row = (id: string, name: string, onRemove?: () => void) => {
    const on = id === voice;
    return (
      <Pressable
        key={id}
        onPress={() => set({ adhanVoice: id })}
        accessibilityRole="radio"
        accessibilityState={{ selected: on }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: on ? c.accentStrong : c.line, backgroundColor: on ? c.accentSoft : 'transparent' }}>
        <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? c.accentStrong : c.muted} />
        <Txt weight={on ? 'bold' : undefined} numberOfLines={2} style={{ flex: 1 }}>
          {name}
        </Txt>
        {onRemove && (
          <Pressable onPress={onRemove} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${t.hifdhRemove} : ${name}`}>
            <Ionicons name="trash-outline" size={18} color={c.muted} />
          </Pressable>
        )}
        <Pressable
          onPress={() => previewAdhan(id)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`${t.adhanVoiceListen} : ${name}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, borderWidth: 1, borderColor: c.line }}>
          <Ionicons name="play" size={14} color={c.accentStrong} />
          <Txt variant="small" color={c.accentStrong}>
            {t.adhanVoiceListen}
          </Txt>
        </Pressable>
      </Pressable>
    );
  };

  return (
    <Card style={{ gap: 6 }}>
      <Txt weight="bold" style={{ marginBottom: 4 }}>
        {t.adhanVoice}
      </Txt>
      {ADHAN_VOICES.map(v => row(v.id, rtl ? v.ar : v.fr))}
      {custom.map(a => row(a.id, a.name, () => removeAdhan(a)))}
      <Button kind="ghost" label={t.adhanFilePick} icon={<Ionicons name="musical-notes" size={18} color={c.accentStrong} />} onPress={add} disabled={busy} style={{ marginTop: 4 }} />
      <Txt variant="small">{silent ? t.adhanVoiceOff : t.adhanFileNote}</Txt>
    </Card>
  );
}
