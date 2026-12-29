import Constants from 'expo-constants';

// Expo Go already knows the laptop's address: it loaded this app from there.
// Set these two variables to use a hosted backend instead.
const host = Constants.expoConfig?.hostUri?.split(':')[0] ?? '127.0.0.1';

export const config = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL || `http://${host}:54321`,
  apiUrl: process.env.EXPO_PUBLIC_API_URL || `http://${host}:8787`,
  publishableKey: process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '',
};
