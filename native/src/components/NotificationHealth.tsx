import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState, Linking, Platform, Pressable, View } from 'react-native';

import { Button, Row, Txt, Toggle } from '@/components/ui';
import { useT } from '@/i18n';
import { fmtClock, usePrayer } from '@/lib/prayer';
import { toast } from '@/lib/toast';
import { useAsync } from '@/lib/use-async';
import { ensurePermission, getHealth, oemGuideUrl, openAppSettings, openBatterySettings, requestExactAlarms, sendTestNotification, syncNotifications, useNotifState } from '@/notifications';
import { resolveAlarmMode } from '@/notifications/device';
import { useSettings } from '@/stores/settings';
import { useColors } from '@/theme/colors';

/**
 * État des notifications : ce qui peut les empêcher d'arriver à l'heure, avec un bouton pour
 * corriger chaque point, la prochaine notification prévue et un essai en 5 secondes.
 */
export function NotificationHealth({ alarmOption = false }: { alarmOption?: boolean }) {
  const c = useColors();
  const t = useT();
  const lang = useSettings(s => s.lang);
  const batteryDone = useSettings(s => !!s.seenTips.batteryCard);
  const setSettings = useSettings(s => s.set);
  const sync = useNotifState(s => s.sync);
  const alarmMode = resolveAlarmMode(usePrayer(s => s.alarmMode));
  const setPrayer = usePrayer(s => s.set);
  // Revérifié au retour des réglages du téléphone
  const [round, setRound] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => s === 'active' && setRound(r => r + 1));
    return () => sub.remove();
  }, []);
  const health = useAsync(`health:${round}`, getHealth);
  const h = health.status === 'ok' ? health.value : null;
  const refresh = () => {
    setRound(r => r + 1);
    syncNotifications('fix');
  };

  return (
    <View style={{ gap: 10 }}>
      {h && !h.allowed && (
        <Issue
          icon="notifications-off"
          color={c.danger}
          title={t.nhOffTitle}
          body={t.nhOffBody}
          action={t.nhAllow}
          onPress={async () => {
            if (h.canAsk && (await ensurePermission())) return refresh();
            openAppSettings();
          }}
        />
      )}
      {h && h.allowed && !h.exact && (
        <Issue
          icon="time"
          color={c.accentStrong}
          title={t.nhExactTitle}
          body={t.nhExactBody}
          action={t.nhExactAction}
          onPress={async () => {
            await requestExactAlarms();
            refresh();
          }}
        />
      )}
      {h && h.allowed && h.aggressiveOem && !batteryDone && (
        <Issue
          icon="battery-half"
          color={c.line}
          title={t.nhBatteryTitle(h.brand ? h.brand[0].toUpperCase() + h.brand.slice(1) : '')}
          body={alarmMode ? t.nhBatteryAuto : t.nhBatteryBody}
          action={t.nhBatteryAction}
          onPress={openBatterySettings}
          extra={
            <>
              <Button label={t.nhGuide} kind="ghost" onPress={() => Linking.openURL(oemGuideUrl(h.brand))} style={{ paddingVertical: 8 }} />
              {/* L'app ne peut pas lire ce réglage : l'utilisateur confirme, la carte disparaît */}
              <Button label={t.nhBatteryDone} kind="ghost" onPress={() => setSettings({ seenTips: { ...useSettings.getState().seenTips, batteryCard: true } })} style={{ paddingVertical: 8 }} />
            </>
          }
        />
      )}

      {alarmOption && Platform.OS === 'android' && (
        <View style={{ gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt style={{ flex: 1 }}>{t.nhAlarmMode}</Txt>
            <Toggle value={alarmMode} onChange={v => setPrayer({ alarmMode: v })} />
          </Row>
          <Txt variant="small">{t.nhAlarmModeNote}</Txt>
        </View>
      )}

      {/* Ce qui est programmé */}
      {h?.allowed && sync && (
        <Row gap={8} style={{ alignItems: 'flex-start' }}>
          <Ionicons name={sync.error ? 'alert-circle' : 'checkmark-circle'} size={18} color={sync.error ? c.danger : c.success} />
          <Txt variant="small" style={{ flex: 1, lineHeight: 19 }}>
            {sync.error ? t.nhError(sync.error) : sync.next ? t.nhNext(sync.count, sync.next.title, `${sameDay(sync.next.at) ? '' : dayLabel(sync.next.at, lang)} ${fmtClock(new Date(sync.next.at))}`.trim()) : t.nhScheduled(sync.count)}
          </Txt>
        </Row>
      )}
      {h?.allowed && (
        <Pressable
          onPress={async () => {
            await sendTestNotification();
            toast(t.nhTestSent);
          }}
          accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 4 }}>
          <Ionicons name="paper-plane-outline" size={16} color={c.accentStrong} />
          <Txt variant="label" color={c.accentStrong}>
            {t.nhTest}
          </Txt>
        </Pressable>
      )}
    </View>
  );
}

type IssueProps = { icon: keyof typeof Ionicons.glyphMap; color: string; title: string; body: string; action: string; onPress: () => void; extra?: ReactNode };

/** Un point à corriger, avec son bouton */
function Issue({ icon, color, title, body, action, onPress, extra }: IssueProps) {
  const c = useColors();
  return (
    <View style={{ gap: 6, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: color, backgroundColor: c.background }}>
      <Row gap={8}>
        <Ionicons name={icon} size={18} color={color} />
        <Txt weight="bold" style={{ flex: 1 }}>
          {title}
        </Txt>
      </Row>
      <Txt variant="small" style={{ lineHeight: 19 }}>
        {body}
      </Txt>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Button label={action} onPress={onPress} style={{ paddingVertical: 8 }} />
        {extra}
      </Row>
    </View>
  );
}

const sameDay = (ms: number) => new Date(ms).toDateString() === new Date().toDateString();
const dayLabel = (ms: number, lang: string) => new Date(ms).toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'fr-FR', { weekday: 'short' });
