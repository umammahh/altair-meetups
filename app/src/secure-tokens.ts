import * as SecureStore from 'expo-secure-store';
import type { TokenStorage } from './session.ts';

const KEY = 'altair.session';
// Readable only while the phone is unlocked, and never copied to a backup or
// another device.
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const secureTokens: TokenStorage = {
  read: () => SecureStore.getItemAsync(KEY, options),
  write: (value) => SecureStore.setItemAsync(KEY, value, options),
  remove: () => SecureStore.deleteItemAsync(KEY, options),
};
