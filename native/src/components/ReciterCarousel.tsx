import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { memo, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Animated, Easing, Pressable, ScrollView, TextInput, View } from 'react-native';

import { onReciterChanged, usePlayer } from '@/audio/player';
import { ReciterAvatar } from '@/components/ReciterAvatar';
import { Txt } from '@/components/ui';
import { RECITERS, type Reciter } from '@/data/reciters';
import { useIsRTL, useT } from '@/i18n';
import { norm } from '@/lib/text';
import { getReciter, useSettings } from '@/stores/settings';
import { FONTS, useColors } from '@/theme/colors';

// Choix du récitateur comme sur le site : Hafs / Warsh, recherche, carrousel de cartes
// (photo, nom arabe, nom latin). La carte choisie est centrée et en blanc, avec des barres
// animées pendant l'écoute.

const CARD_W = 116;
const GAP = 10;
const PAD = 14;
const INDEX = RECITERS.map(r => norm(`${r.fr} ${r.ar}`));
const GOLD = '#C6A45C';

function choose(r: Reciter) {
  const s = useSettings.getState();
  if (r.id === s.reciterId) return;
  s.set({ reciterId: r.id, reciterByRiwaya: { ...s.reciterByRiwaya, [r.warsh ? 'warsh' : 'hafs']: r.id } });
  onReciterChanged(r.id);
}

/** Petites barres d'égaliseur (animées si la récitation joue) */
function Eq({ playing, color, rtl }: { playing: boolean; color: string; rtl: boolean }) {
  const [bars] = useState(() => [0, 1, 2].map(() => new Animated.Value(0.3)));
  useEffect(() => {
    if (!playing) {
      bars.forEach(b => b.setValue(0.3));
      return;
    }
    const loops = bars.map((b, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 150),
          Animated.timing(b, { toValue: 1, duration: 450, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.timing(b, { toValue: 0.3, duration: 450, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        ]),
      ),
    );
    loops.forEach(l => l.start());
    return () => loops.forEach(l => l.stop());
  }, [playing, bars]);
  return (
    <View style={{ position: 'absolute', top: 10, ...(rtl ? { left: 10 } : { right: 10 }), flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 12 }}>
      {bars.map((b, i) => (
        <Animated.View key={i} style={{ width: 3, height: 12, borderRadius: 2, backgroundColor: color, transform: [{ translateY: 6 }, { scaleY: b }, { translateY: -6 }] }} />
      ))}
    </View>
  );
}

const Card = memo(function Card({ r, on, playing }: { r: Reciter; on: boolean; playing: boolean }) {
  const c = useColors();
  const rtl = useIsRTL();
  return (
    <Pressable
      onPress={() => choose(r)}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${r.ar} — ${r.fr}`}
      style={({ pressed }) => ({
        width: CARD_W,
        alignItems: 'center',
        gap: 2,
        paddingTop: 12,
        paddingBottom: 10,
        paddingHorizontal: 6,
        borderRadius: 18,
        borderWidth: on ? 2 : 1,
        borderColor: on ? GOLD : 'rgba(255,255,255,0.14)',
        backgroundColor: on ? '#fff' : pressed ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.06)',
      })}>
      {on && <Eq playing={playing} color={c.hero} rtl={rtl} />}
      <View style={{ marginBottom: 4 }}>
        <ReciterAvatar reciter={r} size={64} />
      </View>
      <Txt numberOfLines={2} style={{ fontFamily: FONTS.arabicBold, fontSize: 16, lineHeight: 22, textAlign: 'center', color: on ? '#252B28' : '#fff' }}>
        {r.ar}
      </Txt>
      <Txt numberOfLines={2} style={{ fontSize: 11, lineHeight: 14, textAlign: 'center', color: on ? '#123F35' : 'rgba(255,255,255,0.7)' }}>
        {r.fr}
      </Txt>
    </Pressable>
  );
});

export function ReciterCarousel() {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const currentId = useSettings(s => s.reciterId);
  const current = getReciter(currentId);
  const playing = usePlayer(s => s.playing && s.reciterId === currentId);
  const [q, setQ] = useState('');
  const list = useRef<ComponentRef<typeof ScrollView>>(null);

  // Comme sur le site : seulement les récitateurs de la lecture choisie (Hafs ou Warsh)
  const data = useMemo(() => {
    const nq = norm(q.trim());
    return RECITERS.filter((r, i) => r.warsh === current.warsh && (!nq || INDEX[i].includes(nq)));
  }, [q, current.warsh]);
  const index = data.findIndex(r => r.id === currentId);

  // Centre le récitateur choisi (position calculée : toutes les cartes ont la même largeur)
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (index < 0 || !width) return;
    const content = 2 * PAD + data.length * CARD_W + (data.length - 1) * GAP;
    const max = Math.max(0, content - width);
    const fromStart = Math.min(max, Math.max(0, PAD + (CARD_W + GAP) * index + CARD_W / 2 - width / 2));
    // En arabe la mise en page est de droite à gauche, mais la position de défilement se compte
    // toujours depuis la gauche : on la retourne
    const offset = rtl ? max - fromStart : fromStart;
    const id = setTimeout(() => list.current?.scrollTo({ x: offset, animated: true }), 50);
    return () => clearTimeout(id);
  }, [index, width, data.length, rtl]);

  /** Passer de Hafs à Warsh reprend le dernier récitateur choisi dans cette lecture */
  const setRiwaya = (warsh: boolean) => {
    if (warsh === current.warsh) return;
    const last = useSettings.getState().reciterByRiwaya[warsh ? 'warsh' : 'hafs'];
    choose(RECITERS.find(r => r.id === last && r.warsh === warsh) ?? RECITERS.find(r => r.warsh === warsh)!);
  };

  return (
    <View style={{ backgroundColor: c.hero, borderRadius: 22, paddingTop: 14, paddingBottom: 6, gap: 10, alignItems: 'center' }}>
      {/* Hafs / Warsh */}
      <View style={{ flexDirection: 'row', padding: 4, borderRadius: 33, backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' }}>
        {[false, true].map(w => {
          const on = w === current.warsh;
          return (
            <Pressable
              key={String(w)}
              onPress={() => setRiwaya(w)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, paddingHorizontal: 20, paddingVertical: 3, borderRadius: 33, backgroundColor: on ? c.accentStrong : 'transparent' }}>
              <Txt style={{ fontFamily: FONTS.arabicBold, fontSize: 19, lineHeight: 28, color: '#fff' }}>{w ? 'ورش' : 'حفص'}</Txt>
              <Txt style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)' }}>{w ? 'Warsh' : 'Hafs'}</Txt>
            </Pressable>
          );
        })}
      </View>

      {/* Recherche */}
      <View style={{ flexDirection: 'row', alignItems: 'center', width: '88%', maxWidth: 340, borderRadius: 33, paddingHorizontal: 14, backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' }}>
        <Ionicons name="search" size={16} color="rgba(255,255,255,0.6)" />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={t.searchReciter}
          placeholderTextColor="rgba(255,255,255,0.6)"
          returnKeyType="search"
          style={{ flex: 1, paddingVertical: 7, paddingHorizontal: 8, color: '#fff', fontFamily: FONTS.ui, fontSize: 14, textAlign: rtl ? 'right' : 'left' }}
        />
        {!!q && (
          <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityLabel={t.close}>
            <Ionicons name="close-circle" size={16} color="rgba(255,255,255,0.6)" />
          </Pressable>
        )}
      </View>

      {/* Carrousel */}
      <ScrollView
        ref={list}
        horizontal
        style={{ alignSelf: 'stretch' }}
        onLayout={e => setWidth(e.nativeEvent.layout.width)}
        contentContainerStyle={{ paddingHorizontal: PAD, paddingVertical: 6, gap: GAP }}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {data.map(r => (
          <Card key={r.id} r={r} on={r.id === currentId} playing={playing} />
        ))}
        {data.length === 0 && <Txt style={{ color: 'rgba(255,255,255,0.7)', paddingVertical: 30, width: width - 2 * PAD, textAlign: 'center' }}>{t.noReciter}</Txt>}
      </ScrollView>

      {/* Liste complète (écran dédié) */}
      <Pressable onPress={() => router.push('/reciters')} hitSlop={8} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 }}>
        <Txt variant="small" color={GOLD} weight="bold">
          {t.allReciters(RECITERS.length)}
        </Txt>
        <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={14} color={GOLD} />
      </Pressable>
    </View>
  );
}
