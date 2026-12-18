import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Row, Txt } from '@/components/ui';
import { useIsRTL, useT } from '@/i18n';
import { locateMe, usePrayer } from '@/lib/prayer';
import { kaabaDistance, qiblaBearing, turn, useCompass } from '@/lib/qibla';
import { toast } from '@/lib/toast';
import { FONTS, useColors } from '@/theme/colors';

/** Écart accepté (degrés) ; un peu plus large pour en sortir, sinon l'affichage clignote à la limite */
const ALIGN_IN = 4;
const ALIGN_OUT = 7;
const GREEN = '#5fc08f';

export default function QiblaScreen() {
  useKeepAwake();
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const place = usePrayer(s => s.place);
  const set = usePrayer(s => s.set);
  const { heading, weak, missing } = useCompass(place);
  const [locating, setLocating] = useState(false);
  const { width, height } = useWindowDimensions();
  const size = Math.min(width - 64, height * 0.42, 380);

  const bearing = place ? qiblaBearing(place) : 0;
  const km = place ? kaabaDistance(place) : 0;
  const diff = heading === null ? null : turn(heading, bearing);

  const [aligned, setAligned] = useState(false);
  const nowAligned = diff !== null && Math.abs(diff) <= (aligned ? ALIGN_OUT : ALIGN_IN);
  if (nowAligned !== aligned) setAligned(nowAligned);
  useEffect(() => {
    if (aligned) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [aligned]);

  // Angle cumulé : de 359° à 1°, le cadran avance de 2° au lieu de refaire un tour complet
  const angle = useRef(0);
  const rotation = useSharedValue(0);
  useEffect(() => {
    if (heading === null) return;
    angle.current += turn(angle.current, -heading);
    rotation.set(withTiming(angle.current, { duration: 120, easing: Easing.linear }));
  }, [heading, rotation]);
  const dial = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.get()}deg` }] }));

  const locate = async () => {
    setLocating(true);
    try {
      const p = await locateMe();
      if (p) set({ place: p });
      else toast(t.locationDenied);
    } catch {
      toast(t.locationDenied);
    } finally {
      setLocating(false);
    }
  };

  const hint = diff === null ? (missing ? t.qiblaNoCompass : t.qiblaWaiting) : aligned ? t.qiblaAligned : t.qiblaTurn(Math.round(Math.abs(diff)), diff > 0);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.hero }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 18, maxWidth: 820, width: '100%', alignSelf: 'center', direction: rtl ? 'rtl' : 'ltr' }}>
        <Row style={{ paddingTop: 8 }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.navigate('/adhan'))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t.back} style={{ width: 40 }}>
            <Ionicons name={rtl ? 'chevron-forward' : 'chevron-back'} size={26} color="#fff" />
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontFamily: rtl ? FONTS.arabicBold : FONTS.uiBold, fontSize: 22, lineHeight: 38, color: '#fff', alignSelf: 'stretch', textAlign: 'center' }}>{t.qiblaTitle}</Text>
            {place && (
              <Txt variant="small" color="rgba(255,255,255,0.7)" numberOfLines={1}>
                {place.label}
              </Txt>
            )}
          </View>
          <View style={{ width: 40 }} />
        </Row>

        {place && (
          <>
            <View style={{ alignItems: 'center', gap: 6 }}>
              {/* Repère fixe : le haut du téléphone */}
              <Ionicons name="caret-down" size={34} color={aligned ? GREEN : c.accent} />
              <View style={{ width: size, height: size, direction: 'ltr' }}>
                <Animated.View style={[{ width: size, height: size }, dial]}>
                  <Dial size={size} bearing={bearing} aligned={aligned} letters={t.compassLetters} />
                </Animated.View>
                <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
                  <Txt weight="bold" color="#fff" style={{ fontSize: 34 }}>
                    {`${Math.round(bearing)}°`}
                  </Txt>
                  <Txt variant="small" color="rgba(255,255,255,0.6)">
                    {t.qiblaFromNorth}
                  </Txt>
                </View>
              </View>
            </View>
            <Row gap={8} style={{ justifyContent: 'center' }}>
              {aligned && <Ionicons name="checkmark-circle" size={24} color={GREEN} />}
              <Txt weight="bold" color={aligned ? GREEN : c.accent} style={{ fontSize: 19, textAlign: 'center', flexShrink: 1 }}>
                {hint}
              </Txt>
            </Row>
          </>
        )}

        {weak && !missing && (
          <Card style={{ gap: 6, backgroundColor: c.accentSoft, borderColor: c.accent }}>
            <Row>
              <Ionicons name="infinite" size={22} color={c.accentStrong} />
              <Txt weight="bold" style={{ flex: 1 }}>
                {t.qiblaWeak}
              </Txt>
            </Row>
            <Txt variant="small">{t.qiblaCalibrate}</Txt>
          </Card>
        )}

        <Card style={{ gap: 10 }}>
          {place ? (
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt>{t.qiblaDistance}</Txt>
              <Txt weight="bold">{t.km(Math.round(km))}</Txt>
            </Row>
          ) : (
            <Txt>{t.qiblaNeedPlace}</Txt>
          )}
          {/* Position approximative : trop imprécise tout près de la Kaaba */}
          {place && km < 15 && <Txt color={c.accentStrong}>{t.qiblaNear}</Txt>}
          <Txt variant="small">{t.qiblaNote}</Txt>
          <Button
            kind={place ? 'ghost' : 'primary'}
            label={locating ? t.locating : t.myLocation}
            icon={locating ? <ActivityIndicator color={place ? c.accentStrong : '#fff'} /> : <Ionicons name="navigate" size={18} color={place ? c.accentStrong : '#fff'} />}
            onPress={locate}
            disabled={locating}
          />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Cadran gradué ; la Kaaba est posée sur le bord, dans la direction de la Qibla. */
function Dial({ size, bearing, aligned, letters }: { size: number; bearing: number; aligned: boolean; letters: readonly string[] }) {
  const c = useColors();
  // Élément placé sur un rayon : un conteneur plein, tourné, dont l'enfant est collé en haut
  const spoke = (deg: number) => ({ position: 'absolute', top: 0, left: 0, width: size, height: size, alignItems: 'center', transform: [{ rotate: `${deg}deg` }] }) as const;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: aligned ? GREEN : 'rgba(198,164,92,0.5)', backgroundColor: 'rgba(255,255,255,0.05)' }}>
      <View style={{ position: 'absolute', top: -2, left: -2, width: size, height: size }}>
        {Array.from({ length: 72 }, (_, i) => (
          <View key={i} style={spoke(i * 5)}>
            <View style={{ marginTop: 6, width: i % 6 ? 1 : 2, height: i % 6 ? 6 : 11, backgroundColor: i % 6 ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.75)' }} />
          </View>
        ))}
        {letters.map((l, i) => (
          <View key={l} style={spoke(i * 90)}>
            <Txt weight="bold" color={i ? 'rgba(255,255,255,0.75)' : '#e8796c'} style={{ marginTop: 22, fontSize: 17 }}>
              {l}
            </Txt>
          </View>
        ))}
        <View style={spoke(bearing)}>
          <View style={{ marginTop: 14, alignItems: 'center' }}>
            <View style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: aligned ? GREEN : c.accent }}>
              {/* Kaaba : cube noir, bande dorée */}
              <View style={{ width: 24, height: 25, borderRadius: 2, backgroundColor: '#14110d' }}>
                <View style={{ marginTop: 6, height: 3, backgroundColor: '#e2c271' }} />
              </View>
            </View>
            <View style={{ width: 3, height: size * 0.12, borderRadius: 2, backgroundColor: aligned ? GREEN : c.accent }} />
          </View>
        </View>
      </View>
    </View>
  );
}
