import * as Device from 'expo-device';
import { Platform } from 'react-native';

// Constructeurs dont l'économie d'énergie retarde ou supprime souvent les rappels (dontkillmyapp.com).
// Sur ces téléphones, l'adhan passe automatiquement en mode alarme, sans réglage de l'utilisateur.
const AGGRESSIVE = ['xiaomi', 'redmi', 'poco', 'oppo', 'realme', 'oneplus', 'vivo', 'huawei', 'honor', 'samsung', 'tecno', 'infinix', 'itel', 'meizu', 'asus', 'nokia', 'motorola'];

export const deviceBrand = (Device.manufacturer ?? Device.brand ?? '').toLowerCase();
export const isAggressiveOem = Platform.OS === 'android' && AGGRESSIVE.some(b => deviceBrand.includes(b));

/** Mode alarme effectif : choix de l'utilisateur, sinon automatique selon la marque */
export const resolveAlarmMode = (choice: boolean | null) => (Platform.OS === 'android' ? (choice ?? isAggressiveOem) : false);
