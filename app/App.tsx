// Part 0 connection check. Replaced by the real screens in Part 2.
import { createClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Circle, Marker } from 'react-native-maps';

// Expo Go already knows the laptop's address: it loaded this bundle from it.
const host = Constants.expoConfig?.hostUri?.split(':')[0] ?? '127.0.0.1';
const url = process.env.EXPO_PUBLIC_SUPABASE_URL || `http://${host}:54321`;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '';

// Seed file's spare public place, not a hidden meeting point.
const TOWN_GREEN = { latitude: 39.999134, longitude: -99.999461 };

export default function App() {
  const [status, setStatus] = useState('Signing in as Sam...');

  useEffect(() => {
    (async () => {
      try {
        const supabase = createClient(url, key, { auth: { persistSession: false } });
        const { data, error } = await supabase.auth.signInWithPassword({
          email: 'sam@example.test',
          password: 'altair-fixture-pass',
        });
        setStatus(error ? `FAILED: ${error.message}` : `OK: signed in as ${data.user.email}`);
      } catch (e) {
        setStatus(`FAILED: ${String(e)}`);
      }
    })();
  }, []);

  return (
    <View style={styles.fill}>
      <View style={styles.header}>
        <Text style={styles.status}>{status}</Text>
        <Text>{url}</Text>
      </View>
      <MapView
        style={styles.fill}
        initialRegion={{ ...TOWN_GREEN, latitudeDelta: 0.03, longitudeDelta: 0.03 }}
      >
        <Marker coordinate={TOWN_GREEN} title="Fountain plaza, Town Green" />
        <Circle center={TOWN_GREEN} radius={750} fillColor="rgba(0,100,255,0.15)" />
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { paddingTop: 70, padding: 16 },
  status: { fontSize: 18, fontWeight: '600' },
});
