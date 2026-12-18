import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';

import { player as mainPlayer } from '@/audio/player';
import { Txt } from '@/components/ui';
import { useIsRTL, useT } from '@/i18n';
import { ADHKAR_SIZES, getChapter, sessionCounts, useAdhkar, type Dhikr } from '@/lib/adhkar';
import { useTasks } from '@/lib/tasks';
import { adhkarTask, finishAdhkar } from '@/lib/today';
import { FONTS, useColors } from '@/theme/colors';

const haptic = (style: Haptics.ImpactFeedbackStyle) => {
  if (Platform.OS !== 'web') Haptics.impactAsync(style).catch(() => {});
};

/**
 * Séance d'adhkar en cours, un dhikr à la fois : le texte occupe l'écran, un grand compteur en perles
 * (comme un chapelet) se touche à chaque répétition, et on passe seul au suivant quand c'est fait.
 */
export function AdhkarFocus({ chapterId, session, taskId }: { chapterId: number; session: string; taskId: string }) {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const ch = getChapter(chapterId)!;
  const items = ch.items;

  const raw = useAdhkar(s => s.counts);
  const owners = useAdhkar(s => s.owners);
  const day = useAdhkar(s => s.day);
  const size = useAdhkar(s => s.size ?? 24);
  const counts = useMemo(() => sessionCounts(ch, { counts: raw, owners, day }, session), [ch, raw, owners, day, session]);
  const n = (d: Dhikr) => Math.min(d.repeat, counts[d.id] ?? 0);
  const firstOpen = () => items.findIndex(d => n(d) < d.repeat);

  const [index, setIndex] = useState(() => Math.max(0, firstOpen()));
  const [flash, setFlash] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const task = adhkarTask(chapterId, taskId);
  const taskDone = useTasks(s => (task ? (s.done[task.key]?.includes(task.id) ?? false) : false));

  const audio = useAudioPlayer(null);
  const status = useAudioPlayerStatus(audio);
  const [playingId, setPlayingId] = useState<number | null>(null);

  const d = items[Math.min(index, items.length - 1)];
  const count = n(d);
  const done = count >= d.repeat;
  const doneCount = items.filter(x => n(x) >= x.repeat).length;
  const allDone = doneCount === items.length;

  const go = (i: number) => {
    if (timer.current) clearTimeout(timer.current);
    setFlash(false);
    setIndex(Math.max(0, Math.min(items.length - 1, i)));
    if (status.playing) audio.pause();
  };

  const tap = () => {
    if (flash) return;
    if (done) {
      // Déjà fait : le toucher mène au suivant pas encore récité
      const next = items.findIndex((x, i) => i > index && n(x) < x.repeat);
      if (next >= 0) go(next);
      return;
    }
    const st = useAdhkar.getState();
    st.claim(ch, session);
    st.increment(d);
    const finished = count + 1 >= d.repeat;
    haptic(finished ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Light);
    if (!finished) return;
    const after = { ...counts, [d.id]: count + 1 };
    const open = (x: Dhikr) => (after[x.id] ?? 0) < x.repeat;
    if (!items.some(open)) {
      // Séance complète : la tâche du jour est cochée
      finishAdhkar(chapterId, taskId);
      return;
    }
    // « ✓ تمّ » un instant, puis le dhikr suivant pas encore fait
    setFlash(true);
    const next = items.findIndex((x, i) => i > index && open(x));
    const target = next >= 0 ? next : items.findIndex(open);
    timer.current = setTimeout(() => {
      setFlash(false);
      setIndex(target);
    }, 700);
  };

  const undo = () => {
    const st = useAdhkar.getState();
    if (count > 0) {
      st.decrement(d);
    } else {
      const prev = [...items.keys()].slice(0, index).reverse().find(i => n(items[i]) > 0);
      if (prev === undefined) return;
      go(prev);
      st.decrement(items[prev]);
    }
    haptic(Haptics.ImpactFeedbackStyle.Light);
  };

  const play = () => {
    if (playingId === d.id && status.playing) return audio.pause();
    if (mainPlayer.playing) mainPlayer.pause();
    audio.replace({ uri: d.audio });
    audio.play();
    setPlayingId(d.id);
  };

  const restart = () => {
    useAdhkar.getState().resetChapter(ch);
    useAdhkar.getState().claim(ch, session);
    go(0);
  };

  const zoom = (k: number) => {
    const i = ADHKAR_SIZES.indexOf(size);
    const next = ADHKAR_SIZES[Math.max(0, Math.min(ADHKAR_SIZES.length - 1, (i < 0 ? 2 : i) + k))];
    useAdhkar.getState().setSize(next);
  };

  const finish = () => {
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    finishAdhkar(chapterId, taskId);
  };

  const ringColor = done ? c.success : c.accentStrong;

  return (
    <View style={{ flex: 1, backgroundColor: c.surface, borderRadius: 26, borderWidth: 1, borderColor: c.line, overflow: 'hidden' }}>
      {/* Avancement de la séance : un trait par dhikr (vert = fait), on peut toucher pour y aller */}
      <View style={{ paddingHorizontal: 16, paddingTop: 14, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Txt variant="label" color={c.muted} style={{ writingDirection: 'ltr' }}>
            {`${index + 1} / ${items.length}`}
          </Txt>
          <View style={{ flex: 1 }} />
          <SmallBtn icon="remove" label={t.adhkarTextSize} onPress={() => zoom(-1)} />
          <SmallBtn icon="add" label={t.adhkarTextSize} onPress={() => zoom(1)} />
          {task && !allDone && (
            taskDone ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 32, borderRadius: 16, backgroundColor: c.success + '22' }}>
                <Ionicons name="checkmark-circle" size={15} color={c.success} />
                <Txt variant="label" color={c.success}>
                  {t.adhkarFinished}
                </Txt>
              </View>
            ) : (
              <Pressable
                onPress={finish}
                accessibilityRole="button"
                accessibilityHint={t.adhkarFinishHint}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: c.success, opacity: pressed ? 0.8 : 1 })}>
                <Ionicons name="checkmark" size={15} color="#fff" />
                <Txt variant="label" color="#fff">
                  {t.adhkarFinish}
                </Txt>
              </Pressable>
            )
          )}
        </View>
        <View style={{ flexDirection: 'row', gap: 3 }}>
          {items.map((x, i) => (
            <Pressable key={x.id} onPress={() => go(i)} hitSlop={{ top: 10, bottom: 10 }} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: n(x) >= x.repeat ? c.success : i === index ? c.accent : c.line }} />
          ))}
        </View>
      </View>

      {allDone ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 }}>
          <View style={{ width: 120, height: 120, borderRadius: 60, backgroundColor: c.success, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="checkmark" size={66} color="#fff" />
          </View>
          <Txt variant="title" style={{ textAlign: 'center' }}>
            {t.adhkarSessionDone}
          </Txt>
          <Txt color={c.muted} style={{ textAlign: 'center' }}>
            {t.allDone}
          </Txt>
          <Pressable onPress={restart} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18, height: 44, borderRadius: 22, borderWidth: 1, borderColor: c.line, opacity: pressed ? 0.7 : 1 })}>
            <Ionicons name="refresh" size={17} color={c.text} />
            <Txt weight="bold">{t.adhkarRestart}</Txt>
          </Pressable>
        </View>
      ) : (
        <>
          {/* Le texte : le toucher compte (la main reste où elle est pendant la récitation) */}
          <View style={{ flex: 1 }}>
            <ScrollView key={d.id} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 18 }}>
              <Pressable onPress={tap} accessibilityRole="button" accessibilityLabel={`${t.tapToCount} ${count}/${d.repeat}`}>
                <Text style={{ fontFamily: FONTS.arabic, fontSize: size, lineHeight: size * 1.9, color: done ? c.muted : c.text, writingDirection: 'rtl', textAlign: 'center' }}>{d.text}</Text>
              </Pressable>
            </ScrollView>
            {flash && (
              <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface + 'e6' }}>
                <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: c.success, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="checkmark" size={48} color="#fff" />
                </View>
                <Txt weight="bold" color={c.success} style={{ marginTop: 10, fontSize: 17 }}>
                  {t.widgetAdhkarDoneOne}
                </Txt>
              </View>
            )}
          </View>

          {/* Commandes : précédent · annuler · COMPTEUR · écouter · suivant */}
          <View style={{ borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.background, paddingTop: 12, paddingBottom: 10, alignItems: 'center', gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
              <RoundBtn icon={rtl ? 'chevron-forward' : 'chevron-back'} label={t.adhkarPrev} disabled={index === 0} onPress={() => go(index - 1)} />
              <RoundBtn icon="arrow-undo" label={t.undo} disabled={count === 0 && !items.slice(0, index).some(x => n(x) > 0)} onPress={undo} />
              <Pressable onPress={tap} accessibilityRole="button" accessibilityLabel={`${t.tapToCount} ${count}/${d.repeat}`}>
                {({ pressed }) => (
                  <View style={{ transform: [{ scale: pressed && !done ? 0.95 : 1 }] }}>
                    <BeadRing size={124} value={count} total={d.repeat} color={ringColor} track={c.line} />
                    <View style={{ position: 'absolute', left: 17, top: 17, width: 90, height: 90, borderRadius: 45, backgroundColor: ringColor, alignItems: 'center', justifyContent: 'center' }}>
                      {done ? (
                        <Ionicons name="checkmark" size={44} color="#fff" />
                      ) : d.repeat > 1 ? (
                        <>
                          <Text style={{ fontFamily: FONTS.uiBold, fontSize: 32, lineHeight: 38, color: '#fff' }}>{count}</Text>
                          <Text style={{ fontFamily: FONTS.ui, fontSize: 12, lineHeight: 15, color: 'rgba(255,255,255,0.8)' }}>{`\u2066/ ${d.repeat}\u2069`}</Text>
                        </>
                      ) : (
                        <Ionicons name="finger-print" size={40} color="#fff" />
                      )}
                    </View>
                  </View>
                )}
              </Pressable>
              <RoundBtn icon={playingId === d.id && status.playing ? 'pause' : 'volume-high'} label={t.playAudio} onPress={play} />
              <RoundBtn icon={rtl ? 'chevron-back' : 'chevron-forward'} label={t.adhkarNext} disabled={index >= items.length - 1} onPress={() => go(index + 1)} />
            </View>
            <Txt variant="small" style={{ textAlign: 'center' }}>
              {d.repeat > 1 && !done ? `${t.times(d.repeat)} · ${t.adhkarTapHint}` : t.adhkarTapHint}
            </Txt>
          </View>
        </>
      )}
    </View>
  );
}

/** Perles autour du compteur, comme un chapelet : elles se remplissent à chaque répétition. */
function BeadRing({ size, value, total, color, track }: { size: number; value: number; total: number; color: string; track: string }) {
  // Toujours 33 perles (un tour de chapelet) : elles se remplissent au prorata des répétitions
  const beads = 33;
  const filled = total <= 0 ? 0 : Math.round((Math.min(value, total) / total) * beads);
  const bead = 7;
  const r = size / 2 - bead / 2 - 1;
  return (
    <View style={{ width: size, height: size }}>
      {total > 1 &&
        Array.from({ length: beads }, (_, i) => {
          const a = -Math.PI / 2 + (i * 2 * Math.PI) / beads;
          return (
            <View
              key={i}
              style={{
                position: 'absolute',
                width: bead,
                height: bead,
                borderRadius: bead / 2,
                left: size / 2 + r * Math.cos(a) - bead / 2,
                top: size / 2 + r * Math.sin(a) - bead / 2,
                backgroundColor: i < filled ? color : track,
              }}
            />
          );
        })}
      {total <= 1 && <View style={{ position: 'absolute', left: 4, top: 4, right: 4, bottom: 4, borderRadius: size, borderWidth: 3, borderColor: value >= 1 ? color : track }} />}
    </View>
  );
}

function RoundBtn({ icon, label, onPress, disabled }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; disabled?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 23, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={20} color={c.text} />
    </Pressable>
  );
}

function SmallBtn({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={16} color={c.muted} />
    </Pressable>
  );
}
