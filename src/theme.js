import { Platform } from 'react-native';

export const COLORS = {
  primary: '#073B0B',
  primaryDark: '#052A08',
  primaryLight: '#0F5A15',
  primarySoft: '#E8F2E9',
  primaryTint: '#F0F6F0',

  accent: '#E5A91A',
  accentDark: '#C48D0E',
  accentSoft: '#FDF5DF',

  background: '#F6F8F6',
  surface: '#FFFFFF',
  surfaceMuted: '#EFF3EF',

  text: '#102013',
  textSecondary: '#4E6051',
  textMuted: '#78897B',
  textInverse: '#FFFFFF',

  border: '#DFE6E0',
  borderStrong: '#C5D1C7',

  success: '#16794B',
  successSoft: '#E6F5ED',
  warning: '#B87700',
  warningSoft: '#FFF4DC',
  danger: '#C62828',
  dangerSoft: '#FDECEC',
  info: '#155E75',
  infoSoft: '#E6F4F7',

  skeletonBase: '#E5EBE6',
  skeletonHighlight: '#F4F7F4',
  overlay: 'rgba(7, 25, 10, 0.54)',
};

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

export const SHADOW = Platform.select({
  ios: {
    shadowColor: '#073B0B',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
  },
  android: {
    elevation: 2,
  },
  default: {
    boxShadow: '0 2px 10px rgba(7, 59, 11, 0.06)',
  },
});

export const SHADOW_STRONG = Platform.select({
  ios: {
    shadowColor: '#073B0B',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
  },
  android: {
    elevation: 5,
  },
  default: {
    boxShadow: '0 6px 20px rgba(7, 59, 11, 0.12)',
  },
});

export const FONT = {
  xs: 11,
  sm: 12,
  md: 14,
  lg: 16,
  xl: 19,
  xxl: 24,
  hero: 28,
};

export function formatCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '₹0';
  const rounded = Math.round(num * 100) / 100;
  const parts = String(rounded).split('.');
  const intPart = parts[0];
  const lastThree = intPart.slice(-3);
  const rest = intPart.slice(0, -3);
  const formattedInt = rest
    ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + lastThree
    : lastThree;
  return parts.length > 1 && Number(parts[1]) > 0
    ? `₹${formattedInt}.${parts[1].padEnd(2, '0')}`
    : `₹${formattedInt}`;
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = d.getDate();
  const mon = months[d.getMonth()];
  let hours = d.getHours();
  const mins = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${day} ${mon}, ${hours}:${mins} ${ampm}`;
}
