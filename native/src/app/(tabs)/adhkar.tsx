import { Ionicons } from '@expo/vector-icons';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AdhkarFocus } from '@/components/AdhkarFocus';
import { DhikrBubbleCard } from '@/components/DhikrBubbleCard';
import { SettingsButton } from '@/components/SettingsButton';
import { Tip } from '@/components/Tip';
import { ProgressBar, Row, Screen, Txt } from '@/components/ui';
import { useIsRTL, useT } from '@/i18n';
import { chapterProgress, FEATURED, getChapter, getChapters, searchChapters, useAdhkar } from '@/lib/adhkar';
import { currentSessionId, SESSION_CHAPTER, sessionKey, type SessionId } from '@/lib/adhkarWidget';
import { Alerts } from '@/lib/alerts';
import { useSettings } from '@/stores/settings';
import { FONTS, useColors } from '@/theme/colors';

const SESSIONS: { id: SessionId; icon: keyof typeof Ionicons.glyphMap; task: string }[] = [
  { id: 'morning', icon: 'sunny', task: 'morning' },
  { id: 'prayer', icon: 'hand-left', task: 'afterPrayer' },
  { id: 'evening', icon: 'moon', task: 'evening' },
  { id: 'sleep', icon: 'bed', task: 'sleep' },
];

/**
 * Onglet Adhkar : la séance de l'heure (matin, après la prière, soir, coucher) occupe l'écran ;
 * tout Hisn al-Muslim reste à portée dans le panneau « كل الأذكار » en bas.
 */
export default function AdhkarScreen() {
  const c = useColors();
  const t = useT();
  const [now, setNow] = useState(currentSessionId);
  const nowKey = useRef(now.key);
  const [picked, setPicked] = useState<SessionId | null>(null);
  const [allOpen, setAllOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const bubbleOn = useSettings(s => s.dhikr.on);

  // La séance suit l'heure (retour dans l'app, changement de prière) tant qu'on n'en a pas choisi une
  useEffect(() => {
    const tick = () => {
      const next = currentSessionId();
      if (next.key === nowKey.current) return;
      nowKey.current = next.key;
      setNow(next);
      setPicked(null);
    };
    const id = setInterval(tick, 60_000);
    const sub = AppState.addEventListener('change', s => s === 'active' && tick());
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, []);

  const sel = picked ?? now.id;
  const key = picked ? sessionKey(picked) : now.key;
  const meta = SESSIONS.find(s => s.id === sel)!;
  const label = (id: SessionId) => ({ morning: t.widgetAdhkarMorning, prayer: t.widgetAdhkarPrayer, evening: t.widgetAdhkarEvening, sleep: t.widgetAdhkarSleep })[id];
  const short = (id: SessionId) => ({ morning: t.widgetAdhkarMorningShort, prayer: t.widgetAdhkarPrayerShort, evening: t.widgetAdhkarEveningShort, sleep: t.widgetAdhkarSleepShort })[id];

  return (
    <Screen>
      <View style={{ flex: 1, paddingHorizontal: 14, paddingTop: 8, gap: 10 }}>
        {/* En-tête : séance en cours, rappel de dhikr et réglages en boutons ronds */}
        <Row style={{ gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Txt variant="title" style={{ color: c.primary, fontSize: 22, lineHeight: 32 }} numberOfLines={1}>
              {label(sel)}
            </Txt>
            <Txt variant="small" numberOfLines={1}>
              {t.adhkarSubtitle}
            </Txt>
          </View>
          {Alerts && (
            <Pressable
              onPress={() => setBellOpen(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t.dhikrBubbleTitle}
              style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: bubbleOn ? c.accentStrong : c.line, backgroundColor: bubbleOn ? c.accentStrong : c.surface, opacity: pressed ? 0.7 : 1 })}>
              <Ionicons name={bubbleOn ? 'chatbubble-ellipses' : 'chatbubble-ellipses-outline'} size={20} color={bubbleOn ? '#fff' : c.text} />
            </Pressable>
          )}
          <SettingsButton />
        </Row>

        {/* Séances du jour : celle de l'heure est marquée d'un point */}
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {SESSIONS.map(s => {
            const on = s.id === sel;
            return (
              <Pressable
                key={s.id}
                onPress={() => setPicked(s.id === now.id ? null : s.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={({ pressed }) => ({ flex: 1, height: 40, borderRadius: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: on ? c.hero : c.surface, borderWidth: 1, borderColor: on ? c.hero : c.line, opacity: pressed ? 0.8 : 1 })}>
                <Ionicons name={s.icon} size={14} color={on ? c.accent : c.muted} />
                <Txt variant="label" numberOfLines={1} color={on ? '#fff' : c.text} style={{ fontSize: 12.5 }}>
                  {short(s.id)}
                </Txt>
                {s.id === now.id && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.success }} />}
              </Pressable>
            );
          })}
        </View>

        <AdhkarFocus key={key} chapterId={SESSION_CHAPTER[sel]} session={key} taskId={meta.task} />

        {/* Panneau replié : tout Hisn al-Muslim */}
        <Pressable
          onPress={() => setAllOpen(true)}
          accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, marginBottom: 8, borderRadius: 18, backgroundColor: c.hero, opacity: pressed ? 0.9 : 1 })}>
          <Ionicons name="library" size={20} color={c.accent} />
          <View style={{ flex: 1 }}>
            <Txt weight="bold" color="#fff">
              {t.adhkarAll}
            </Txt>
            <Txt variant="small" color="rgba(255,255,255,0.7)" numberOfLines={1}>
              {t.adhkarAllSub(getChapters().length)}
            </Txt>
          </View>
          <Ionicons name="chevron-up" size={20} color={c.accent} />
        </Pressable>
      </View>

      <Sheet open={bellOpen} onClose={() => setBellOpen(false)} height="auto">
        <View style={{ padding: 16, paddingTop: 4 }}>
          <DhikrBubbleCard />
        </View>
      </Sheet>

      <Sheet open={allOpen} onClose={() => setAllOpen(false)} height="92%">
        <AllAdhkar onOpen={() => setAllOpen(false)} />
      </Sheet>
    </Screen>
  );
}

/** Feuille qui monte du bas ; toucher le fond ou la poignée la referme. */
function Sheet({ open, onClose, height, children }: { open: boolean; onClose: () => void; height: '92%' | 'auto'; children: ReactNode }) {
  const c = useColors();
  const rtl = useIsRTL();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable onPress={onClose} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' }} />
        <View style={{ height: height === 'auto' ? undefined : height, backgroundColor: c.background, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingBottom: insets.bottom, direction: rtl ? 'rtl' : 'ltr', overflow: 'hidden' }}>
          <Pressable onPress={onClose} hitSlop={10} style={{ alignItems: 'center', paddingVertical: 10 }}>
            <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: c.line }} />
          </Pressable>
          {children}
        </View>
      </View>
    </Modal>
  );
}

/** Tout Hisn al-Muslim : roqya, chapitres mis en avant, recherche et liste complète. */
function AllAdhkar({ onOpen }: { onOpen: () => void }) {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const [q, setQ] = useState('');
  const counts = useAdhkar(s => s.counts);
  const day = useAdhkar(s => s.day);
  const data = useMemo(() => searchChapters(q), [q]);
  const open = (id: number) => {
    onOpen();
    router.push({ pathname: '/adhkar/[id]', params: { id: String(id) } });
  };

  const header = (
    <View style={{ gap: 14, paddingBottom: 12 }}>
      <Txt variant="title" style={{ color: c.primary }}>
        {t.adhkarAll}
      </Txt>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, borderRadius: 33, paddingHorizontal: 14, borderWidth: 1, borderColor: c.line }}>
        <Ionicons name="search" size={18} color={c.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={t.searchAdhkar}
          placeholderTextColor={c.muted}
          style={{ flex: 1, paddingVertical: 11, paddingHorizontal: 10, color: c.text, fontFamily: FONTS.ui, fontSize: 15, textAlign: rtl ? 'right' : 'left' }}
        />
      </View>
      {!q && (
        <>
          <Tip id="adhkar" />
          <Pressable
            onPress={() => {
              onOpen();
              router.navigate('/ruqya');
            }}
            accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.hero, borderRadius: 18, padding: 14, opacity: pressed ? 0.85 : 1 })}>
            <View style={{ width: 42, height: 42, borderRadius: 21, borderWidth: 1.5, borderColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="shield-checkmark" size={22} color={c.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt color="#fff" style={{ fontFamily: FONTS.arabicBold, fontSize: 19, lineHeight: 30, textAlign: rtl ? 'auto' : 'left' }}>
                الرقية الشرعية
              </Txt>
              <Txt variant="small" color="rgba(255,255,255,0.75)" numberOfLines={1}>
                {t.ruqyaCard}
              </Txt>
            </View>
            <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={20} color={c.accent} />
          </Pressable>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            {FEATURED.map(({ id, icon }) => {
              const ch = getChapter(id);
              if (!ch) return null;
              const p = chapterProgress(ch, counts, day);
              const complete = p.done === p.total;
              return (
                <Pressable
                  key={id}
                  onPress={() => open(id)}
                  accessibilityRole="button"
                  style={({ pressed }) => ({ width: 150, backgroundColor: c.surface, borderRadius: 18, padding: 12, gap: 6, borderWidth: 1, borderColor: c.line, opacity: pressed ? 0.85 : 1 })}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Ionicons name={icon} size={20} color={c.accent} />
                    {complete && <Ionicons name="checkmark-circle" size={18} color={c.success} />}
                  </Row>
                  <Txt numberOfLines={2} style={{ fontFamily: FONTS.arabicBold, fontSize: 16, lineHeight: 27, minHeight: 54, textAlign: rtl ? 'auto' : 'left' }}>
                    {ch.title}
                  </Txt>
                  <ProgressBar value={p.done / p.total} height={4} color={complete ? c.success : c.accent} />
                </Pressable>
              );
            })}
          </ScrollView>
          <Txt variant="h2">{t.allChapters}</Txt>
        </>
      )}
    </View>
  );

  return (
    <FlashList
      data={data}
      keyExtractor={ch => String(ch.id)}
      ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
      extraData={counts}
      renderItem={({ item: ch }) => {
        const p = chapterProgress(ch, counts, day);
        return (
          <Pressable
            onPress={() => open(ch.id)}
            accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: c.line, backgroundColor: pressed ? c.line : 'transparent' })}>
            <Txt style={{ flex: 1, fontFamily: FONTS.arabic, fontSize: 18, lineHeight: 30, writingDirection: 'rtl', textAlign: rtl ? 'auto' : 'right' }}>{ch.title}</Txt>
            {p.done === p.total ? <Ionicons name="checkmark-circle" size={18} color={c.success} /> : <Txt variant="small">{ch.items.length}</Txt>}
          </Pressable>
        );
      }}
    />
  );
}
