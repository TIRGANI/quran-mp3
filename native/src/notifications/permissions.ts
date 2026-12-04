import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { IosAuthorizationStatus } from 'expo-notifications';
import { Linking, Platform } from 'react-native';

import { CAN_NOTIFY } from './scheduler';

// Tout ce qui peut empêcher une notification d'arriver à l'heure, vérifié au même endroit.

/** Demande l'autorisation d'afficher des notifications ; false si l'utilisateur refuse. */
export async function ensurePermission(): Promise<boolean> {
  if (!CAN_NOTIFY) return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || current.ios?.status === IosAuthorizationStatus.PROVISIONAL) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

export type Health = {
  /** Notifications autorisées */
  allowed: boolean;
  /** Peut-on encore afficher la demande système ? Sinon il faut passer par les réglages du téléphone */
  canAsk: boolean;
  /** Android 12+ : alarmes exactes autorisées (sinon retard possible d'une heure) */
  exact: boolean;
  /** Marque connue pour fermer les applications en arrière-plan */
  aggressiveOem: boolean;
  brand: string;
};

// Constructeurs dont les réglages d'économie d'énergie bloquent souvent les rappels (dontkillmyapp.com)
const AGGRESSIVE = ['xiaomi', 'redmi', 'poco', 'oppo', 'realme', 'oneplus', 'vivo', 'huawei', 'honor', 'samsung', 'tecno', 'infinix', 'itel', 'meizu', 'asus', 'nokia', 'motorola'];

export async function getHealth(): Promise<Health> {
  const brand = (Device.manufacturer ?? Device.brand ?? '').toLowerCase();
  if (!CAN_NOTIFY) return { allowed: false, canAsk: false, exact: false, aggressiveOem: false, brand };
  const perm = await Notifications.getPermissionsAsync();
  const exact = Platform.OS === 'android' ? (await Notifications.getExactAlarmPermissionsAsync()).granted : true;
  return {
    allowed: perm.granted || perm.ios?.status === IosAuthorizationStatus.PROVISIONAL,
    canAsk: perm.canAskAgain,
    exact,
    aggressiveOem: Platform.OS === 'android' && AGGRESSIVE.some(b => brand.includes(b)),
    brand,
  };
}

/** Ouvre l'écran système « Alarmes et rappels » et attend le retour dans l'app. */
export async function requestExactAlarms(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try {
    return (await Notifications.requestExactAlarmPermissionsAsync()).granted;
  } catch {
    await Linking.openSettings();
    return false;
  }
}

/** Réglages de notification de l'app (quand la demande système n'est plus possible). */
export const openAppSettings = () => Linking.openSettings();

/** Liste « Optimisation de la batterie » du téléphone, pour exclure Wirdan. */
export async function openBatterySettings() {
  if (Platform.OS !== 'android') return;
  try {
    await Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS');
  } catch {
    await Linking.openSettings();
  }
}

/** Guide par marque (dontkillmyapp.com) */
export function oemGuideUrl(brand: string): string {
  const known = ['xiaomi', 'samsung', 'huawei', 'oneplus', 'oppo', 'realme', 'vivo', 'asus', 'nokia', 'motorola', 'meizu', 'tecno', 'infinix'];
  const slug = known.find(b => brand.includes(b)) ?? (['redmi', 'poco'].some(b => brand.includes(b)) ? 'xiaomi' : brand.includes('honor') ? 'huawei' : '');
  return slug ? `https://dontkillmyapp.com/${slug}` : 'https://dontkillmyapp.com/';
}
