import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { useT } from '@/i18n';
import { useColors } from '@/theme/colors';

/**
 * Bouton « Paramètres » présent en haut de chaque onglet.
 * `onHero` : version claire pour les en-têtes sur fond vert foncé (Adhan, Roqya).
 */
export function SettingsButton({ onHero, size = 42, style }: { onHero?: boolean; size?: number; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const t = useT();
  return (
    <Pressable
      onPress={() => router.push('/settings')}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={t.tabSettings}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 1,
          borderColor: onHero ? 'rgba(255,255,255,0.25)' : c.line,
          backgroundColor: onHero ? 'rgba(255,255,255,0.08)' : c.surface,
          opacity: pressed ? 0.7 : 1,
        },
        style,
      ]}>
      <Ionicons name="settings-sharp" size={20} color={onHero ? '#fff' : c.text} />
    </Pressable>
  );
}
