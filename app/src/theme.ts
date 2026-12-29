import { Platform, type TextStyle } from 'react-native';

// One accent colour, taken from the sign-in photo. Red is kept for errors and
// for things that can't be undone.
export const color = {
  background: '#FBF6F0',
  surface: '#FFFFFF',
  text: '#2E2520',
  muted: '#6B5E55',
  border: '#EBE0D5',
  accent: '#B04A12',
  accentSoft: '#FBE8DB',
  onAccent: '#FFFFFF',
  danger: '#A3261B',
  dangerSoft: '#FBE7E4',
};

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 };
export const radius = { s: 10, m: 16, l: 24, round: 999 };

// The iPhone's own rounded typeface: friendly, with nothing to download.
const fontFamily = Platform.select({ ios: 'ui-rounded' });
const type = (fontSize: number, lineHeight: number, fontWeight: TextStyle['fontWeight'], tone = color.text): TextStyle =>
  ({ ...(fontFamily && { fontFamily }), fontSize, lineHeight, fontWeight, color: tone });

export const font = {
  display: type(30, 36, '700'),
  title: type(20, 26, '700'),
  heading: type(17, 22, '600'),
  body: type(16, 22, '400'),
  strong: type(16, 22, '600'),
  small: type(14, 19, '400', color.muted),
  label: type(14, 19, '600'),
};
