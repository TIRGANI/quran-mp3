import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  chooseReciter,
  HIFDH_RECITERS,
  knownVerses,
  nextPassage,
  previewReciter,
  removePassage,
  REPS,
  rewindHifdh,
  ROUNDS,
  selectPassage,
  setKnown,
  startHifdh,
  stepVerse,
  stopHifdh,
  useHifdh,
  type Recite,
} from '@/audio/hifdh';
import { setRate, togglePlay, usePlayer } from '@/audio/player';
import { SettingsButton } from '@/components/SettingsButton';
import { NumberStepper, SurahPicker } from '@/components/SurahPicker';
import { Tip } from '@/components/Tip';
import { Button, Card, Chip, Row, Segmented, Toggle, Txt } from '@/components/ui';
import { SURAHS } from '@/data/surahs';
import { arNum, useIsRTL, useT } from '@/i18n';
import { basmala, surahVerses } from '@/lib/quran';
import { useSettings } from '@/stores/settings';
import { FONTS, useColors } from '@/theme/colors';

const RATES = [0.75, 1, 1.25, 1.5];
const SOFT = 'rgba(255,255,255,0.7)';

/** Même structure que l'onglet Adhan : l'essentiel en haut sur fond vert, les réglages en cartes dessous. */
export default function HifdhScreen() {
  const c = useColors();
  const rtl = useIsRTL();
  const active = useHifdh(s => s.active);

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: c.hero }}>
        <View style={{ alignItems: 'center', paddingTop: 10, paddingHorizontal: 60 }}>
          <SettingsButton onHero size={40} style={[{ position: 'absolute', top: 6, zIndex: 1 }, rtl ? { left: 12 } : { right: 12 }]} />
          <Text style={{ fontFamily: FONTS.arabicBold, fontSize: 21, lineHeight: 36, color: '#fff' }}>حفظ القرآن</Text>
        </View>
        {active ? <Session /> : <Ready />}
      </SafeAreaView>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40, maxWidth: 820, width: '100%', alignSelf: 'center', direction: rtl ? 'rtl' : 'ltr' }}>
        <Tip id="hifdh" />
        {!active && <PassageCard />}
        <RepeatCard />
        <ReciterCard />
        {!active && <MyPassages />}
      </ScrollView>
    </View>
  );
}

function HeroBar({ value, start, end }: { value: number; start: string; end: string }) {
  const c = useColors();
  const rtl = useIsRTL();
  return (
    <View style={{ width: '78%', maxWidth: 420, gap: 4, direction: rtl ? 'rtl' : 'ltr' }}>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.15)', overflow: 'hidden' }}>
        <View style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, height: '100%', borderRadius: 3, backgroundColor: c.accent }} />
      </View>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt variant="small" color="rgba(255,255,255,0.6)">
          {start}
        </Txt>
        <Txt variant="small" color="rgba(255,255,255,0.6)">
          {end}
        </Txt>
      </Row>
    </View>
  );
}

/** Hors séance : le passage choisi, ce qui est déjà mémorisé, et « Commencer » (ou la suite, après une séance). */
function Ready() {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const h = useHifdh();
  const s = SURAHS[h.n - 1];
  const known = knownVerses(h.passages, h.n);
  const isKnown = h.passages.some(p => p.known && p.n === h.n && p.from === h.from && p.to === h.to);
  const next = nextPassage(h);
  const listens = (h.to - h.from + 1) * h.reps * h.rounds;

  return (
    <View style={{ alignItems: 'center', paddingBottom: 18, gap: 2, direction: rtl ? 'rtl' : 'ltr' }}>
      {h.finished && (
        <Row gap={6}>
          <Ionicons name="checkmark-circle" size={18} color={c.accent} />
          <Txt variant="label" color="#fff">
            {t.hifdhFinished}
          </Txt>
        </Row>
      )}
      <Text style={{ fontFamily: rtl ? FONTS.arabicBold : FONTS.uiBold, fontSize: 30, lineHeight: 50, color: c.accent }}>{rtl ? `سورة ${s.ar}` : s.tr}</Text>
      <Txt color="#fff" weight="bold" style={{ fontSize: 18 }}>
        {t.hifdhRange(h.from, h.to)}
      </Txt>
      <Txt variant="small" color={SOFT}>
        {h.rounds === 0 ? `${t.repsPerVerse}: ${h.reps} · ${t.rangeRepeats}: ${t.infinite}` : t.hifdhListens(listens)}
      </Txt>
      <View style={{ height: 8 }} />
      <HeroBar value={known / s.verses} start={t.hifdhKnownOf(known, s.verses)} end={`${Math.floor((known / s.verses) * 100)}%`} />
      <Row gap={10} style={{ marginTop: 12, flexWrap: 'wrap', justifyContent: 'center', paddingHorizontal: 16 }}>
        {h.finished ? (
          <>
            {!isKnown && <HeroButton main icon="checkmark" label={t.hifdhMarkKnown} onPress={() => setKnown(h, true)} />}
            {next && <HeroButton main={isKnown} icon={rtl ? 'arrow-back' : 'arrow-forward'} label={t.hifdhNext} onPress={() => selectPassage(next)} />}
            <HeroButton icon="refresh" label={t.hifdhAgain} onPress={startHifdh} />
          </>
        ) : (
          <HeroButton main icon="play" label={t.start} onPress={startHifdh} />
        )}
      </Row>
    </View>
  );
}

function HeroButton({ icon, label, onPress, main }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; main?: boolean }) {
  const c = useColors();
  const fg = main ? c.primaryDark : '#fff';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: main ? 26 : 16,
        paddingVertical: 10,
        borderRadius: 33,
        borderWidth: 1,
        borderColor: main ? c.accent : 'rgba(255,255,255,0.3)',
        backgroundColor: main ? c.accent : 'transparent',
        opacity: pressed ? 0.75 : 1,
      })}>
      <Ionicons name={icon} size={18} color={fg} />
      <Txt weight="bold" color={fg}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** Séance en cours : verset affiché en grand, répétition, commandes. */
function Session() {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const h = useHifdh();
  const playing = usePlayer(st => st.playing);
  const { height } = useWindowDimensions();
  const s = SURAHS[h.n - 1];
  const text = h.ayah === 0 ? basmala() : surahVerses(h.n).verses[h.ayah - 1];
  // Texte masqué pour s'entraîner de mémoire : seul le premier mot reste visible
  const shown = h.hideText && h.ayah !== 0 ? `${text.split(' ')[0]} …` : text;
  const total = h.to - h.from + 1;
  const pos = h.ayah === 0 ? 0 : h.ayah - h.from + (h.rep - 1) / h.reps;

  const ctrl = (icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void, big?: boolean) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={{ width: big ? 62 : 44, height: big ? 62 : 44, borderRadius: 31, alignItems: 'center', justifyContent: 'center', backgroundColor: big ? c.accent : 'rgba(255,255,255,0.08)' }}>
      <Ionicons name={icon} size={big ? 28 : 20} color={big ? c.primaryDark : '#fff'} />
    </Pressable>
  );

  return (
    <View style={{ alignItems: 'center', paddingBottom: 16, gap: 10, direction: rtl ? 'rtl' : 'ltr' }}>
      <Txt variant="small" color={SOFT}>
        {`${rtl ? `سورة ${s.ar}` : s.tr} · ${t.hifdhRange(h.from, h.to)}${h.rounds === 1 ? '' : ` · ${h.rounds ? t.hifdhRound(h.round, h.rounds) : `${t.hifdhPassage} ${h.round}`}`}`}
      </Txt>
      {/* Un long verset défile, pour que les commandes restent toujours visibles */}
      <ScrollView key={h.ayah} style={{ maxHeight: height * 0.3, flexGrow: 0, width: '100%' }} contentContainerStyle={{ paddingHorizontal: 20 }}>
        <Text style={{ fontFamily: FONTS.arabic, fontSize: 27, lineHeight: 54, color: '#fff', textAlign: 'center', writingDirection: 'rtl' }}>
          {shown}
          {h.ayah !== 0 && <Text style={{ color: c.accent }}>{` ۝${arNum(h.ayah)}`}</Text>}
        </Text>
      </ScrollView>
      <Row gap={6}>
        {h.silent && <Ionicons name="mic" size={18} color={c.accent} />}
        <Txt color={c.accent} weight="bold">
          {h.silent ? t.hifdhYourTurn : h.ayah === 0 ? t.hifdhBasmala : t.hifdhStatus(h.ayah, h.rep, h.reps)}
        </Txt>
      </Row>
      <HeroBar value={pos / total} start={t.verseN(h.from)} end={t.verseN(h.to)} />
      <Row gap={10} style={{ justifyContent: 'center', direction: 'ltr' }}>
        {ctrl(h.hideText ? 'eye-off' : 'eye', h.hideText ? t.showText : t.hideText, () => h.setConfig({ hideText: !h.hideText }))}
        {ctrl('play-skip-back', t.prevVerse, () => stepVerse(-1))}
        {ctrl(playing ? 'pause' : 'play', playing ? t.pause : t.listen, togglePlay, true)}
        {ctrl('play-skip-forward', t.nextVerse, () => stepVerse(1))}
        {ctrl('play-back', '-5 s', rewindHifdh)}
        {ctrl('stop', t.stop, stopHifdh)}
      </Row>
    </View>
  );
}

/** Sourate et versets, repliés sur une ligne comme le lieu dans l'onglet Adhan. */
function PassageCard() {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const h = useHifdh();
  const [open, setOpen] = useState(false);
  const s = SURAHS[h.n - 1];
  const next = nextPassage(h);
  const pick = (n: number, from: number, to: number) => selectPassage({ n, from, to: Math.min(to, SURAHS[n - 1].verses) });

  return (
    <Card style={{ gap: 12 }}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name="book" size={18} color={c.accentStrong} />
        <Txt weight="bold" numberOfLines={1} style={{ flex: 1 }}>
          {`${rtl ? s.ar : s.tr} · ${t.hifdhRange(h.from, h.to)}`}
        </Txt>
        <Txt variant="label" color={c.accentStrong}>
          {open ? t.close : t.change}
        </Txt>
      </Pressable>
      {open && (
        <>
          <SurahPicker value={h.n} onChange={n => pick(n, 1, 10)} />
          <Row gap={16} style={{ flexWrap: 'wrap' }}>
            <View style={{ gap: 6 }}>
              <Txt variant="label">{t.fromVerse}</Txt>
              <NumberStepper label={t.fromVerse} value={h.from} min={1} max={s.verses} onChange={from => pick(h.n, from, Math.max(from, h.to))} />
            </View>
            <View style={{ gap: 6 }}>
              <Txt variant="label">{t.toVerse}</Txt>
              <NumberStepper label={t.toVerse} value={h.to} min={h.from} max={s.verses} onChange={to => pick(h.n, h.from, to)} />
            </View>
          </Row>
        </>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {[3, 5, 10]
          .filter(len => h.from + len - 1 <= s.verses)
          .map(len => (
            <Chip key={len} label={t.verses(len)} on={h.to - h.from + 1 === len} onPress={() => pick(h.n, h.from, h.from + len - 1)} />
          ))}
        <Chip label={t.hifdhWhole} on={h.from === 1 && h.to === s.verses} onPress={() => pick(h.n, 1, s.verses)} />
        {next && <Chip label={t.hifdhNext} on={false} onPress={() => selectPassage(next)} />}
      </View>
    </Card>
  );
}

/** Répétitions, temps pour réciter, texte et vitesse : modifiables aussi pendant la séance. */
function RepeatCard() {
  const c = useColors();
  const t = useT();
  const h = useHifdh();
  const rate = useSettings(s => s.rate);
  const [more, setMore] = useState(false);
  return (
    <Card style={{ gap: 10 }}>
      <Txt weight="bold">{t.hifdhRepeat}</Txt>
      <Txt variant="label">{t.repsPerVerse}</Txt>
      <Segmented options={REPS.map(r => [r, `${r}×`] as [number, string])} value={h.reps} onChange={reps => useHifdh.setState({ reps, rep: Math.min(h.rep, reps) })} />
      <Txt variant="label">{t.rangeRepeats}</Txt>
      <Segmented options={ROUNDS.map(r => [r, r === 0 ? t.infinite : `${r}×`] as [number, string])} value={h.rounds} onChange={rounds => useHifdh.setState({ rounds, round: rounds ? Math.min(h.round, rounds) : h.round })} />
      <View style={{ height: 1, backgroundColor: c.line }} />
      <Txt variant="label">{t.hifdhRecite}</Txt>
      <Segmented options={(['off', 'verse', 'rep'] as const).map(r => [r, t.hifdhReciteOpts[r]] as [Recite, string])} value={h.recite} onChange={recite => h.setConfig({ recite })} />
      <Txt variant="small">{t.hifdhReciteNote}</Txt>
      <Pressable onPress={() => setMore(!more)} accessibilityRole="button" accessibilityState={{ expanded: more }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 4 }}>
        <Txt variant="label" color={c.accentStrong} style={{ flex: 1 }}>
          {t.hifdhMore}
        </Txt>
        <Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
      </Pressable>
      {more && (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt style={{ flex: 1 }}>{t.hideText}</Txt>
            <Toggle value={h.hideText} onChange={hideText => h.setConfig({ hideText })} label={t.hideText} />
          </Row>
          <Txt variant="label">{t.speed}</Txt>
          <Segmented options={RATES.map(r => [r, `${r}×`] as [number, string])} value={rate} onChange={setRate} />
        </>
      )}
    </Card>
  );
}

/** Choix de la voix avec écoute, comme la voix de l'adhan. */
function ReciterCard() {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const reciter = useHifdh(s => s.reciter);
  const preview = useHifdh(s => s.preview);
  const active = useHifdh(s => s.active);
  return (
    <Card style={{ gap: 6 }}>
      <Txt weight="bold" style={{ marginBottom: 4 }}>
        {t.reciter}
      </Txt>
      {HIFDH_RECITERS.map(r => {
        const on = r.id === reciter;
        const name = rtl ? r.ar : r.fr;
        return (
          <Pressable
            key={r.id}
            onPress={() => !on && chooseReciter(r.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 12, minHeight: 46, borderRadius: 14, borderWidth: 1, borderColor: on ? c.accentStrong : c.line, backgroundColor: on ? c.accentSoft : 'transparent' }}>
            <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? c.accentStrong : c.muted} />
            <Txt weight={on ? 'bold' : undefined} numberOfLines={1} style={{ flex: 1 }}>
              {name}
            </Txt>
            {/* Pendant la séance, choisir un récitateur le fait déjà entendre */}
            {!active && (
              <Pressable
                onPress={() => previewReciter(r.id)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`${preview === r.id ? t.stop : t.adhanVoiceListen} : ${name}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, borderWidth: 1, borderColor: c.line }}>
                <Ionicons name={preview === r.id ? 'stop' : 'play'} size={14} color={c.accentStrong} />
                <Txt variant="small" color={c.accentStrong}>
                  {preview === r.id ? t.stop : t.adhanVoiceListen}
                </Txt>
              </Pressable>
            )}
          </Pressable>
        );
      })}
    </Card>
  );
}

/** Passages déjà travaillés : reprendre, marquer comme mémorisé, retirer. */
function MyPassages() {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const h = useHifdh();
  const [all, setAll] = useState(false);
  if (!h.passages.length) return null;
  const list = all ? h.passages : h.passages.slice(0, 5);
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <View style={{ padding: 16, paddingBottom: 12, gap: 4 }}>
        <Txt weight="bold">{t.hifdhMine}</Txt>
        <Txt variant="small">{t.hifdhMineNote}</Txt>
      </View>
      {list.map(p => {
        const s = SURAHS[p.n - 1];
        const current = p.n === h.n && p.from === h.from && p.to === h.to;
        const name = `${rtl ? s.ar : s.tr} · ${t.hifdhRange(p.from, p.to)}`;
        return (
          <Pressable
            key={`${p.n}:${p.from}-${p.to}`}
            onPress={() => selectPassage(p)}
            accessibilityRole="button"
            accessibilityLabel={name}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: current ? c.accentSoft : 'transparent' }}>
            <View style={{ flex: 1 }}>
              <Txt weight="bold" numberOfLines={1}>
                {name}
              </Txt>
              <Txt variant="small">{p.known ? t.hifdhKnown : t.hifdhDoneTimes(p.done)}</Txt>
            </View>
            {/* Un passage mémorisé ne se retire pas d'un seul toucher : il faut d'abord enlever la coche */}
            {!p.known && (
              <Pressable onPress={() => removePassage(p)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${t.hifdhRemove} : ${name}`} style={{ padding: 4 }}>
                <Ionicons name="close" size={20} color={c.muted} />
              </Pressable>
            )}
            <Pressable onPress={() => setKnown(p, !p.known)} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: p.known }} accessibilityLabel={`${t.hifdhKnown} : ${name}`} style={{ padding: 4 }}>
              <Ionicons name={p.known ? 'checkmark-circle' : 'checkmark-circle-outline'} size={26} color={p.known ? c.accentStrong : c.muted} />
            </Pressable>
          </Pressable>
        );
      })}
      {h.passages.length > 5 && !all && <Button kind="ghost" label={t.hifdhShowAll} onPress={() => setAll(true)} style={{ margin: 12 }} />}
    </Card>
  );
}
