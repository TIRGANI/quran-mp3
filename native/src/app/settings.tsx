import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { CAN_DOWNLOAD, deleteAll, usedBytes, useDownloads } from '@/audio/downloads';
import { setRate } from '@/audio/player';
import { Tip } from '@/components/Tip';
import { Button, Card, Row, Screen, Segmented, Txt, Toggle } from '@/components/ui';
import { useIsRTL, useT } from '@/i18n';
import { toast } from '@/lib/toast';
import { NotificationHealth } from '@/components/NotificationHealth';
import { fmtClock, timesFor, usePrayer } from '@/lib/prayer';
import { CAN_NOTIFY, ensurePermission } from '@/notifications';
import { AFTER_PRAYER_MIN } from '@/notifications/planner';
import { useSettings, type ReminderKey } from '@/stores/settings';
import { startTour } from '@/tour/steps';
import { router } from 'expo-router';
import { useColors } from '@/theme/colors';

export default function SettingsScreen() {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const { lang, theme, rate, autoNext, repeat, autoSave, reminders, set } = useSettings();
  // Adhkar du matin / du soir calés sur Fajr / Asr : on affiche la vraie heure, pas l'heure fixe ignorée
  const withPrayers = usePrayer(s => s.adhkarWithPrayers && !!s.place);
  const setPrayer = usePrayer(s => s.set);
  const today = withPrayers ? timesFor(new Date()) : null;
  const anchor = (key: ReminderKey) => {
    if (!today || (key !== 'morning' && key !== 'evening')) return undefined;
    const prayer = key === 'morning' ? 'fajr' : 'asr';
    return { text: t.afterPrayer(t.prayerNames[prayer], AFTER_PRAYER_MIN), time: fmtClock(new Date(today[prayer].getTime() + AFTER_PRAYER_MIN * 60_000)) };
  };
  const done = useDownloads(s => s.done);
  const [armed, setArmed] = useState(false);
  const count = Object.keys(done).length;
  const mb = usedBytes(done) / 1024 / 1024;

  const toggle = (label: string, value: boolean, onChange: (v: boolean) => void) => (
    <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
      <Txt style={{ flex: 1 }}>{label}</Txt>
      <Toggle value={value} onChange={onChange} />
    </Row>
  );

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 30 }}>
        <Row gap={6}>
          <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel={t.back} style={{ padding: 4 }}>
            <Ionicons name={rtl ? 'chevron-forward' : 'chevron-back'} size={26} color={c.text} />
          </Pressable>
          <Txt variant="title" style={{ color: c.primary }}>
            {t.tabSettings}
          </Txt>
        </Row>
        <Tip id="settings" />

        <Card style={{ gap: 12 }}>
          <Txt variant="label" color={c.accentStrong}>
            {t.language}
          </Txt>
          <Segmented
            options={[
              ['ar', 'العربية'],
              ['fr', 'Français'],
            ]}
            value={lang}
            onChange={v => set({ lang: v })}
          />
          <Txt variant="label" color={c.accentStrong}>
            {t.appearance}
          </Txt>
          <Segmented
            options={[
              ['system', t.themeSystem],
              ['light', t.themeLight],
              ['dark', t.themeNight],
            ]}
            value={theme}
            onChange={v => set({ theme: v })}
          />
        </Card>

        <Card style={{ gap: 6 }}>
          <Txt variant="label" color={c.accentStrong}>
            {t.playback}
          </Txt>
          <Txt variant="small">{t.speed}</Txt>
          <Segmented
            options={[
              [0.75, '0.75×'],
              [1, '1×'],
              [1.25, '1.25×'],
              [1.5, '1.5×'],
            ]}
            value={rate}
            onChange={setRate}
          />
          {toggle(t.autoNext, autoNext, v => set({ autoNext: v }))}
          {toggle(t.repeat, repeat, v => set({ repeat: v }))}
        </Card>

        {CAN_NOTIFY && (
          <Card style={{ gap: 4 }}>
            <Txt variant="label" color={c.accentStrong}>
              {t.reminders}
            </Txt>
            <Txt variant="small">{t.remindersNote}</Txt>
            {Object.values(reminders).some(r => r.on) && <NotificationHealth />}
            <Button label={t.adhanTitle} kind="ghost" icon={<Ionicons name="time" size={16} color={c.text} />} onPress={() => router.navigate('/adhan')} style={{ alignSelf: 'flex-start', marginVertical: 4 }} />
            {(
              [
                ['morning', t.reminderMorning],
                ['evening', t.reminderEvening],
                ['sleep', t.reminderSleep],
                ['wird', t.reminderWird],
                ['kahf', t.reminderKahf],
              ] as [ReminderKey, string][]
            ).map(([key, label]) => (
              <ReminderRow
                key={key}
                label={label}
                value={reminders[key]}
                anchor={anchor(key)}
                onUseFixedTime={() => {
                  setPrayer({ adhkarWithPrayers: false });
                  toast(t.fixedTimeOn);
                }}
                onChange={async next => {
                  if (next.on && !reminders[key].on && !(await ensurePermission())) return toast(t.notifDenied);
                  set({ reminders: { ...useSettings.getState().reminders, [key]: next } });
                }}
              />
            ))}
          </Card>
        )}

        {CAN_DOWNLOAD && (
          <Card style={{ gap: 8 }}>
            <Txt variant="label" color={c.accentStrong}>
              {t.offline}
            </Txt>
            {toggle(t.autoSave, autoSave, v => set({ autoSave: v }))}
            <Txt variant="small">{t.storageUsed(t.mb(mb), count)}</Txt>
            {count > 0 && (
              <Button
                label={armed ? t.confirmDeleteAll : t.deleteAll}
                kind="danger"
                style={armed ? { backgroundColor: c.danger } : undefined}
                onPress={() => {
                  if (!armed) return setArmed(true);
                  deleteAll();
                  setArmed(false);
                }}
              />
            )}
          </Card>
        )}

        <Card style={{ gap: 10 }}>
          <Txt variant="label" color={c.accentStrong}>
            {t.help}
          </Txt>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            <Button label={t.tourReplay} kind="ghost" onPress={startTour} />
            <Button label={t.feedback} kind="ghost" onPress={() => router.push('/feedback')} />
            <Button
              label={t.replayTips}
              kind="ghost"
              onPress={() => {
                set({ seenTips: {} });
                toast(t.tipsReset);
              }}
            />
          </Row>
        </Card>

        <Card style={{ gap: 8 }}>
          <Txt variant="label" color={c.accentStrong}>
            {t.about}
          </Txt>
          <Txt>{t.freeNote}</Txt>
          <View style={{ height: 1, backgroundColor: c.line }} />
          <Txt variant="small">{t.copyright}</Txt>
        </Card>
      </ScrollView>
    </Screen>
  );
}

/** Un rappel : interrupteur + heure réglable par pas de 15 minutes. */
type ReminderValue = { on: boolean; hour: number; minute: number };
function ReminderRow({
  label,
  value,
  onChange,
  anchor,
  onUseFixedTime,
}: {
  label: string;
  value: ReminderValue;
  onChange: (v: ReminderValue) => void;
  /** Rappel calé sur une prière : texte et heure réelle d'aujourd'hui */
  anchor?: { text: string; time: string };
  onUseFixedTime: () => void;
}) {
  const c = useColors();
  const t = useT();
  const shift = (delta: number) => {
    const total = (value.hour * 60 + value.minute + delta + 24 * 60) % (24 * 60);
    onChange({ ...value, hour: Math.floor(total / 60), minute: total % 60 });
  };
  const time = `${String(value.hour).padStart(2, '0')}:${String(value.minute).padStart(2, '0')}`;
  return (
    <View style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.line, gap: 6 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt style={{ flex: 1 }}>{label}</Txt>
        <Toggle value={value.on} onChange={on => onChange({ ...value, on })} />
      </Row>
      {value.on && anchor && (
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <Ionicons name="time-outline" size={18} color={c.accentStrong} />
          <Txt variant="label" weight="regular">
            {anchor.text}
          </Txt>
          <Txt weight="bold" style={{ direction: 'ltr' }}>
            {anchor.time}
          </Txt>
          <Pressable onPress={onUseFixedTime} hitSlop={8} accessibilityRole="button">
            <Txt variant="label" color={c.accentStrong}>
              {t.useFixedTime}
            </Txt>
          </Pressable>
        </Row>
      )}
      {value.on && !anchor && (
        <Row gap={10} style={{ direction: 'ltr', alignSelf: 'flex-start' }}>
          <Pressable onPress={() => shift(-15)} hitSlop={8} accessibilityLabel={t.earlier} style={{ padding: 6, borderRadius: 18, borderWidth: 1, borderColor: c.line }}>
            <Ionicons name="remove" size={18} color={c.text} />
          </Pressable>
          <Txt variant="h2" style={{ minWidth: 60, textAlign: 'center' }}>
            {time}
          </Txt>
          <Pressable onPress={() => shift(15)} hitSlop={8} accessibilityLabel={t.later} style={{ padding: 6, borderRadius: 18, borderWidth: 1, borderColor: c.line }}>
            <Ionicons name="add" size={18} color={c.text} />
          </Pressable>
        </Row>
      )}
    </View>
  );
}
