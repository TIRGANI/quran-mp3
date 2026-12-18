import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { SettingsButton } from '@/components/SettingsButton';
import { ArText, Button, Card, ProgressBar, Row, Screen, Segmented, Txt } from '@/components/ui';
import { SURAHS } from '@/data/surahs';
import { useIsRTL, useT } from '@/i18n';
import { fromAbs, WIRD_UNITS, type WirdUnit } from '@/lib/divisions';
import { firstUnread, GOALS, rangeRead, streak, surahsDone, today, TOTAL_AYAT, totalRead, useReading } from '@/stores/reading';
import { FONTS, useColors } from '@/theme/colors';

const openReader = (n: number, a?: number) =>
  router.push({ pathname: '/reader/[surah]', params: a ? { surah: String(n), ayah: String(a) } : { surah: String(n) } });

export default function ReadScreen() {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const { read, bookmarks, days, goal, goalUnit, wird, khatmas, lastPos, setGoal, setGoalUnit, ensureWird, removeBookmark, resetKhatma } = useReading();
  // Wird en divisions du Mushaf : passage du jour calculé à l'ouverture (une fois par jour)
  useEffect(() => {
    ensureWird();
  }, [ensureWird, goalUnit, lastPos]);
  const unitWird = goalUnit !== 'verses' && wird && wird.unit === goalUnit ? wird : null;
  const wirdDone = unitWird ? rangeRead(read, unitWird.start, unitWird.end) : 0;
  const wirdLen = unitWird ? unitWird.end - unitWird.start + 1 : 0;
  const place = (i: number) => {
    const p = fromAbs(i);
    return rtl ? `${SURAHS[p.n - 1].ar} ${p.a}` : `${SURAHS[p.n - 1].tr} ${p.a}`;
  };
  const [armed, setArmed] = useState(false);

  const tot = totalRead(read);
  const done = surahsDone(read);
  const td = days[today()] ?? 0;
  const st = streak(days);
  const pct = (tot / TOTAL_AYAT) * 100;
  const complete = tot === TOTAL_AYAT;
  const sortedBm = [...bookmarks].sort((x, y) => x.n - y.n || x.a - y.a);
  const name = (n: number) => (rtl ? SURAHS[n - 1].ar : SURAHS[n - 1].tr);

  const header = (
    <View style={{ gap: 14, paddingBottom: 12 }}>
      <Row>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.navigate('/'))} hitSlop={10} accessibilityLabel={t.back}>
          <Ionicons name={rtl ? 'chevron-forward' : 'chevron-back'} size={26} color={c.text} />
        </Pressable>
        <Txt variant="title" style={{ flex: 1, color: c.primary }}>
          {t.readingProgress}
        </Txt>
        <SettingsButton />
      </Row>

      {/* Reprendre */}
      <Pressable onPress={() => openReader(lastPos?.n ?? 1, lastPos?.a)} accessibilityRole="button">
        <View style={{ backgroundColor: c.hero, borderRadius: 20, padding: 18, gap: 6 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt variant="label" color={c.accent}>
              {lastPos ? t.continueReading : t.startReading}
            </Txt>
            <Ionicons name="book" size={20} color={c.accent} />
          </Row>
          <ArText style={{ color: '#fff', fontSize: 30, lineHeight: 52, fontFamily: FONTS.arabicBold, textAlign: rtl ? 'right' : 'left' }}>
            سورة {SURAHS[(lastPos?.n ?? 1) - 1].ar}
          </ArText>
          <Txt color="rgba(255,255,255,0.75)">{lastPos ? t.surahVerse(SURAHS[lastPos.n - 1].tr, lastPos.a) : SURAHS[0].tr}</Txt>
        </View>
      </Pressable>

      {/* Khatma + objectif du jour */}
      <Row gap={12} style={{ alignItems: 'stretch' }}>
        <Card style={{ flex: 1, gap: 6 }}>
          <Txt variant="label" color={c.accentStrong}>
            {t.khatma}
          </Txt>
          <Txt variant="title">{pct > 0 && pct < 10 ? pct.toFixed(1) : Math.floor(pct)}%</Txt>
          <ProgressBar value={pct / 100} />
          <Txt variant="small">{t.khatmaStat(tot, done)}</Txt>
          {khatmas > 0 && <Txt variant="small">{t.khatmasDone(khatmas)}</Txt>}
        </Card>
        {goalUnit === 'verses' && (
          <Card style={{ flex: 1, gap: 6 }}>
            <Txt variant="label" color={c.accentStrong}>
              {t.today}
            </Txt>
            <Txt variant="title">
              {td}
              <Txt variant="small">{` / ${goal}`}</Txt>
            </Txt>
            <ProgressBar value={td / goal} color={td >= goal ? c.success : c.accent} />
            <Txt variant="small">{t.todayStat(goal, st)}</Txt>
          </Card>
        )}
      </Row>

      {/* Wird du jour en divisions du Mushaf : passage précis, avancement, lecture directe */}
      {unitWird && (
        <Pressable onPress={() => {
          const p = firstUnread(read, unitWird.start, unitWird.end);
          openReader(p.n, p.a);
        }} accessibilityRole="button">
          <Card style={{ gap: 8, borderColor: c.accent, borderWidth: 1.5 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt variant="label" color={c.accentStrong}>
                {`${t.wirdToday} · ${t.wirdUnit[goalUnit]}`}
              </Txt>
              {st > 0 && <Txt variant="small">{t.streakDays(st)}</Txt>}
            </Row>
            <ArText style={{ fontSize: 19, lineHeight: 34, fontFamily: FONTS.arabicBold, textAlign: rtl ? 'right' : 'left' }}>
              {`${t.wirdFrom} ${place(unitWird.start)} ${t.wirdTo} ${place(unitWird.end)}`}
            </ArText>
            <ProgressBar value={wirdLen ? wirdDone / wirdLen : 0} height={7} color={wirdDone === wirdLen ? c.success : c.accent} />
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt variant="small">{wirdDone === wirdLen ? `✓ ${t.wirdDone}` : t.surahProgress(wirdDone, wirdLen)}</Txt>
              <Row gap={4}>
                <Txt variant="label" color={c.accentStrong}>
                  {wirdDone ? t.continueReading : t.startReading}
                </Txt>
                <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={16} color={c.accentStrong} />
              </Row>
            </Row>
          </Card>
        </Pressable>
      )}

      <Card style={{ gap: 10 }}>
        <Txt variant="label">{t.dailyGoal}</Txt>
        <Segmented
          options={(['verses', ...WIRD_UNITS] as WirdUnit[]).map(u => [u, t.wirdUnit[u]] as [WirdUnit, string])}
          value={goalUnit}
          onChange={setGoalUnit}
        />
        {goalUnit === 'verses' && (
          <Segmented options={GOALS.map(g => [g, g === 208 ? t.juz : String(g)] as [number, string])} value={goal} onChange={setGoal} />
        )}
        {(goalUnit === 'thumun' || goalUnit === 'nisfThumun') && <Txt variant="small">{t.athmanNote}</Txt>}
      </Card>

      {/* Marque-pages */}
      <Card style={{ gap: 4 }}>
        <Txt variant="label" color={c.accentStrong}>
          {t.bookmarks}
        </Txt>
        {sortedBm.length === 0 ? (
          <Txt variant="small">{t.noBookmarks}</Txt>
        ) : (
          sortedBm.map(b => (
            <Row key={`${b.n}:${b.a}`} style={{ borderBottomWidth: 1, borderBottomColor: c.line }}>
              <Pressable onPress={() => openReader(b.n, b.a)} style={{ flex: 1, paddingVertical: 9 }} accessibilityRole="button">
                <Row>
                  <Ionicons name="bookmark" size={16} color={c.accent} />
                  <Txt>{`${name(b.n)} — ${t.verseN(b.a)}`}</Txt>
                </Row>
              </Pressable>
              <Pressable onPress={() => removeBookmark(b.n, b.a)} hitSlop={10} accessibilityLabel={t.removeBookmark} style={{ padding: 6 }}>
                <Ionicons name="close" size={18} color={c.muted} />
              </Pressable>
            </Row>
          ))
        )}
      </Card>

      <Button
        label={armed ? t.confirmReset : complete ? t.newKhatma : t.resetKhatma}
        kind="danger"
        onPress={() => {
          if (!armed) return setArmed(true);
          resetKhatma();
          setArmed(false);
        }}
        style={armed ? { backgroundColor: c.danger } : undefined}
      />
      <Txt variant="small">{t.savedNote}</Txt>

    </View>
  );

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 }}>{header}</ScrollView>
    </Screen>
  );
}
