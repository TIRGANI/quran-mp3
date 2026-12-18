import { Ionicons } from '@expo/vector-icons';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';

import { CAN_DOWNLOAD, dlKey, useDownloads } from '@/audio/downloads';
import { isAvailable, playSurah, togglePlay, usePlayer } from '@/audio/player';
import { DownloadButton } from '@/components/DownloadButton';
import { NextPrayerCard } from '@/components/NextPrayerCard';
import { ReciterCarousel } from '@/components/ReciterCarousel';
import { SettingsButton } from '@/components/SettingsButton';
import { Tip } from '@/components/Tip';
import { ArText, Chip, ProgressBar, Row, Screen, SurahNumber, Txt } from '@/components/ui';
import { SURAHS, type Surah } from '@/data/surahs';
import { useIsRTL, useT } from '@/i18n';
import { norm } from '@/lib/text';
import { readCount, today, TOTAL_AYAT, totalRead, useReading } from '@/stores/reading';
import { useReciter, useSettings } from '@/stores/settings';
import { FONTS, useColors } from '@/theme/colors';
import { tourEvent } from '@/tour/store';
import { TourTarget } from '@/tour/TourTarget';

type Filter = 'all' | 'meccan' | 'medinan' | 'downloaded';
const SEARCH_INDEX = SURAHS.map(s => norm(`${s.n} ${s.tr} ${s.tr.replace(/-/g, ' ')} ${s.fr} ${s.ar} سورة ${s.ar}`));

const openReader = (n: number, a?: number) =>
  router.push({ pathname: '/reader/[surah]', params: a ? { surah: String(n), ayah: String(a) } : { surah: String(n) } });

/**
 * Onglet Coran : une seule liste de sourates, à écouter ou à lire (bouton en haut).
 * Dans chaque mode, l'autre action reste à portée sur chaque sourate.
 */
export default function QuranScreen() {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const reciter = useReciter();
  const mode = useSettings(s => s.quranMode ?? 'listen');
  const setSettings = useSettings(s => s.set);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const done = useDownloads(s => s.done);
  const current = usePlayer(s => (s.reciterId === reciter.id ? s.surah : null));
  const playing = usePlayer(s => s.playing);
  const read = useReading(s => s.read);
  const lastPos = useReading(s => s.lastPos);
  const days = useReading(s => s.days);
  const goal = useReading(s => s.goal);
  const goalUnit = useReading(s => s.goalUnit);
  const listen = mode === 'listen';

  const data = useMemo(() => {
    const nq = norm(q);
    return SURAHS.filter(s => {
      if (nq && !SEARCH_INDEX[s.n - 1].includes(nq)) return false;
      if (filter === 'meccan') return !s.medinan;
      if (filter === 'medinan') return s.medinan;
      if (filter === 'downloaded') return listen && !!done[dlKey(reciter.id, s.n)];
      return true;
    });
  }, [q, filter, done, reciter.id, listen]);

  const setMode = (m: 'listen' | 'read') => {
    setSettings({ quranMode: m });
    if (m === 'read') tourEvent('mode:read');
    if (filter === 'downloaded') setFilter('all');
  };
  const play = (s: Surah) => (s.n === current ? togglePlay() : playSurah(s.n));

  const pct = (totalRead(read) / TOTAL_AYAT) * 100;
  const td = days[today()] ?? 0;
  const resumeN = lastPos?.n ?? 1;

  const modeBtn = (m: 'listen' | 'read') => {
    const on = mode === m;
    return (
      <Pressable
        onPress={() => setMode(m)}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        style={{ flex: 1, height: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: on ? c.hero : 'transparent' }}>
        <Ionicons name={m === 'listen' ? 'headset' : 'book'} size={18} color={on ? c.accent : c.muted} />
        <Txt weight="bold" color={on ? '#fff' : c.text}>
          {m === 'listen' ? t.tabListen : t.tabRead}
        </Txt>
      </Pressable>
    );
  };

  const header = (
    <View style={{ gap: 14, paddingBottom: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt variant="title" style={{ fontFamily: rtl ? FONTS.arabicBold : FONTS.uiBold, color: c.primary }}>
          {t.appName}
        </Txt>
        <TourTarget id="listen.settings">
          <SettingsButton />
        </TourTarget>
      </Row>
      <NextPrayerCard />

      {/* Écouter ou lire : la même liste de sourates */}
      <View style={{ flexDirection: 'row', padding: 4, borderRadius: 28, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
        {modeBtn('listen')}
        <TourTarget id="quran.read" style={{ flex: 1, flexDirection: 'row' }}>
          {modeBtn('read')}
        </TourTarget>
      </View>

      {listen ? (
        <>
          <Tip id="listen" />
          <TourTarget id="listen.reciter">
            <ReciterCarousel />
          </TourTarget>
        </>
      ) : (
        <>
          {/* Reprendre la lecture, puis l'avancement (khatma, wird, marque-pages) en une ligne */}
          <TourTarget id="read.resume">
            <Pressable onPress={() => openReader(resumeN, lastPos?.a)} accessibilityRole="button">
              <View style={{ backgroundColor: c.hero, borderRadius: 20, padding: 16, gap: 4 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="label" color={c.accent}>
                    {lastPos ? t.continueReading : t.startReading}
                  </Txt>
                  <Ionicons name="book" size={20} color={c.accent} />
                </Row>
                <ArText style={{ color: '#fff', fontSize: 28, lineHeight: 48, fontFamily: FONTS.arabicBold, textAlign: rtl ? 'right' : 'left' }}>
                  سورة {SURAHS[resumeN - 1].ar}
                </ArText>
                <Txt color="rgba(255,255,255,0.75)">{lastPos ? t.surahVerse(SURAHS[lastPos.n - 1].tr, lastPos.a) : SURAHS[0].tr}</Txt>
              </View>
            </Pressable>
          </TourTarget>
          <Pressable
            onPress={() => router.push('/read')}
            accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, opacity: pressed ? 0.85 : 1 })}>
            <View style={{ flex: 1, gap: 6 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Txt weight="bold">{t.readingProgress}</Txt>
                <Txt variant="label" color={c.accentStrong}>
                  {`${t.khatma} ${pct > 0 && pct < 10 ? pct.toFixed(1) : Math.floor(pct)}%`}
                </Txt>
              </Row>
              <ProgressBar value={pct / 100} height={5} />
              <Txt variant="small">{goalUnit === 'verses' ? `${t.today} : ${td} / ${goal} · ${t.readingProgressSub}` : t.readingProgressSub}</Txt>
            </View>
            <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={18} color={c.muted} />
          </Pressable>
        </>
      )}

      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, borderRadius: 33, paddingHorizontal: 14, borderWidth: 1, borderColor: c.line }}>
        <Ionicons name="search" size={18} color={c.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={t.searchSurah}
          placeholderTextColor={c.muted}
          returnKeyType="search"
          style={{ flex: 1, paddingVertical: 11, paddingHorizontal: 10, color: c.text, fontFamily: FONTS.ui, fontSize: 15, textAlign: rtl ? 'right' : 'left' }}
        />
        {!!q && (
          <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityLabel={t.close}>
            <Ionicons name="close-circle" size={18} color={c.muted} />
          </Pressable>
        )}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Chip label={t.all} on={filter === 'all'} onPress={() => setFilter('all')} />
        <Chip label={t.meccanPl} on={filter === 'meccan'} onPress={() => setFilter('meccan')} />
        <Chip label={t.medinanPl} on={filter === 'medinan'} onPress={() => setFilter('medinan')} />
        {CAN_DOWNLOAD && listen && <Chip label={t.downloaded} on={filter === 'downloaded'} onPress={() => setFilter('downloaded')} />}
      </ScrollView>
    </View>
  );

  return (
    <Screen>
      <FlashList
        data={data}
        keyExtractor={s => String(s.n)}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <Txt style={{ textAlign: 'center', padding: 30 }} color={c.muted}>
            {t.noSurah}
          </Txt>
        }
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 }}
        extraData={[current, playing, mode, read]}
        renderItem={({ item: s }) => {
          const active = s.n === current;
          const available = isAvailable(reciter, s.n);
          const rc = listen ? 0 : readCount(read, s.n);
          const row = (
            <Pressable
              onPress={() => (listen ? play(s) : openReader(s.n))}
              disabled={listen && !available}
              accessibilityRole="button"
              accessibilityLabel={`${s.n}. ${s.tr}`}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingVertical: 10,
                paddingHorizontal: 8,
                borderRadius: 14,
                opacity: listen && !available ? 0.4 : 1,
                backgroundColor: listen && active ? c.accentSoft : pressed ? c.line : 'transparent',
              })}>
              <SurahNumber n={s.n} active={listen ? active : rc === s.verses} />
              <View style={{ flex: 1, gap: 4 }}>
                <Txt weight="bold" numberOfLines={1}>
                  {s.tr}
                </Txt>
                {!listen && rc > 0 ? (
                  <ProgressBar value={rc / s.verses} height={4} color={rc === s.verses ? c.success : c.accent} />
                ) : (
                  <Txt variant="small" numberOfLines={1}>
                    {`${rtl ? '' : `${s.fr} · `}${t.verses(s.verses)} · ${s.medinan ? t.medinan : t.meccan}${listen && reciter.kb[s.n - 1] ? ` · ${t.mb(reciter.kb[s.n - 1] / 1024)}` : ''}`}
                  </Txt>
                )}
              </View>
              <ArText numberOfLines={1} style={{ fontSize: 21, fontFamily: FONTS.arabicBold, flexShrink: 0 }}>
                {s.ar}
              </ArText>
              {/* L'autre action, à portée : lire en mode écoute, écouter en mode lecture */}
              {listen ? (
                <>
                  <MiniAction icon="book-outline" label={t.tabRead} onPress={() => openReader(s.n)} />
                  {s.n === 1 ? (
                    <TourTarget id="listen.download">
                      <DownloadButton reciter={reciter} n={s.n} />
                    </TourTarget>
                  ) : (
                    <DownloadButton reciter={reciter} n={s.n} />
                  )}
                </>
              ) : (
                <MiniAction icon={active && playing ? 'pause' : 'play'} label={t.tabListen} disabled={!available} onPress={() => play(s)} />
              )}
            </Pressable>
          );
          // Première sourate : cible de la visite guidée (« touchez Al-Fatiha »)
          return s.n === 1 && listen ? <TourTarget id="listen.surah">{row}</TourTarget> : row;
        }}
      />
    </Screen>
  );
}

function MiniAction({ icon, label, onPress, disabled }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; disabled?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={16} color={c.accentStrong} />
    </Pressable>
  );
}
