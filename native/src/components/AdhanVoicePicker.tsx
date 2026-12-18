import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';

import { Txt } from '@/components/ui';
import { ADHAN_VOICES } from '@/data/adhanVoices';
import { useIsRTL, useT } from '@/i18n';
import { Alerts } from '@/lib/alerts';
import { usePrayer } from '@/lib/prayer';
import { previewAdhan } from '@/notifications';
import { useColors } from '@/theme/colors';

/** Choix de la voix de l'adhan, avec écoute (Android : joué par le service natif). */
export function AdhanVoicePicker() {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const voice = usePrayer(s => s.adhanVoice);
  const set = usePrayer(s => s.set);
  if (!Alerts) return null;
  return (
    <View style={{ gap: 6 }}>
      <Txt variant="label">{t.adhanVoice}</Txt>
      {ADHAN_VOICES.map(v => {
        const on = v.id === voice;
        return (
          <Pressable
            key={v.id}
            onPress={() => set({ adhanVoice: v.id })}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: on ? c.accentStrong : c.line, backgroundColor: on ? c.accentSoft : 'transparent' }}>
            <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? c.accentStrong : c.muted} />
            <Txt weight={on ? 'bold' : undefined} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>
              {rtl ? v.ar : v.fr}
            </Txt>
            <Pressable
              onPress={() => previewAdhan(v.id)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`${t.adhanVoiceListen} : ${rtl ? v.ar : v.fr}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, borderWidth: 1, borderColor: c.line }}>
              <Ionicons name="play" size={14} color={c.accentStrong} />
              <Txt variant="small" color={c.accentStrong}>
                {t.adhanVoiceListen}
              </Txt>
            </Pressable>
          </Pressable>
        );
      })}
    </View>
  );
}
