import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';

import { Button, Card, Row, Segmented, Toggle, Txt } from '@/components/ui';
import { type DhikrFreq } from '@/data/dhikr';
import { useT } from '@/i18n';
import { Alerts } from '@/lib/alerts';
import { toast } from '@/lib/toast';
import { previewDhikr } from '@/notifications';
import { useSettings } from '@/stores/settings';
import { useColors } from '@/theme/colors';

const FREQS: DhikrFreq[] = ['high', 'medium', 'low', 'rare'];

/** Réglage de la bulle de dhikr par-dessus les autres applis (Android). */
export function DhikrBubbleCard() {
  const c = useColors();
  const t = useT();
  const dhikr = useSettings(s => s.dhikr);
  const set = useSettings(s => s.set);
  const [allowed, setAllowed] = useState(() => Alerts?.canDrawOverlays() ?? false);

  // L'autorisation se donne dans les réglages Android : on la relit au retour dans l'app
  useEffect(() => {
    const sub = AppState.addEventListener('change', st => {
      if (st === 'active') setAllowed(Alerts?.canDrawOverlays() ?? false);
    });
    return () => sub.remove();
  }, []);

  if (!Alerts) return null;

  const toggle = (on: boolean) => {
    set({ dhikr: { ...dhikr, on } });
    if (on && !allowed) Alerts?.openOverlaySettings();
  };
  const tryIt = () => {
    if (!previewDhikr()) {
      toast(t.dhikrPermBody);
      Alerts?.openOverlaySettings();
    }
  };

  return (
    <Card style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ flex: 1 }}>
          <Ionicons name="chatbubble-ellipses" size={20} color={c.accentStrong} />
          <Txt weight="bold" style={{ flex: 1 }}>
            {t.dhikrBubbleTitle}
          </Txt>
        </Row>
        <Toggle value={dhikr.on} onChange={toggle} label={t.dhikrBubbleTitle} />
      </Row>
      <Txt variant="small">{t.dhikrBubbleSub}</Txt>
      {dhikr.on && (
        <>
          <Txt variant="label">{t.dhikrFreqTitle}</Txt>
          <Segmented options={FREQS.map(f => [f, t.dhikrFreq[f]] as [DhikrFreq, string])} value={dhikr.freq} onChange={freq => set({ dhikr: { ...dhikr, freq } })} />
          <Txt variant="small" color={c.accentStrong}>
            {t.dhikrFreqNote[dhikr.freq]}
          </Txt>
          {!allowed && (
            <View style={{ gap: 8, padding: 12, borderRadius: 14, backgroundColor: c.accentSoft }}>
              <Row>
                <Ionicons name="alert-circle" size={18} color={c.accentStrong} />
                <Txt weight="bold" style={{ flex: 1 }}>
                  {t.dhikrPermTitle}
                </Txt>
              </Row>
              <Txt variant="small">{t.dhikrPermBody}</Txt>
              <Button label={t.dhikrPermAction} onPress={() => Alerts?.openOverlaySettings()} style={{ alignSelf: 'flex-start' }} />
            </View>
          )}
          <Button kind="ghost" label={t.dhikrTry} onPress={tryIt} icon={<Ionicons name="eye" size={16} color={c.text} />} style={{ alignSelf: 'flex-start' }} />
        </>
      )}
    </Card>
  );
}
