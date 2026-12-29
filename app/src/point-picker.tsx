import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Modal, StyleSheet, Text, TextInput, View } from 'react-native';
import MapView, { type LatLng, Marker, type Region } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { searchPlace } from './place-search.ts';
import { color, font, space } from './theme.ts';
import { Button, Card, Icon, IconButton, styles } from './ui.tsx';

const NO_ANSWER = 'Search isn\'t working right now. You can still move the map yourself.';

/** Full-screen map for choosing the meeting point. Only Done hands the pin back. */
export function PointPicker({ point, region, onDone, onClose }: {
  point: LatLng | null; region: Region; onDone: (point: LatLng) => void; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const map = useRef<MapView>(null);
  const open = useRef(true);
  const [pin, setPin] = useState(point);
  const [text, setText] = useState('');
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);

  // Runs only from the search button or the keyboard's search key.
  const search = async () => {
    if (!text.trim() || searching) return;
    Keyboard.dismiss();
    setSearching(true);
    setMessage(null);
    try {
      const place = await searchPlace(text);
      if (!open.current) return;
      if (place) {
        map.current?.animateToRegion(place.region, 600);
        setMessage({ text: `Showing ${place.name}. Tap the exact spot to put the pin there.` });
      } else {
        setMessage({ text: 'Nothing found. Try adding the town or city.', bad: true });
      }
    } catch {
      if (open.current) setMessage({ text: NO_ANSWER, bad: true });
    }
    if (open.current) setSearching(false);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <MapView ref={map} style={StyleSheet.absoluteFill} initialRegion={region}
          accessibilityLabel="Map for choosing the meeting point"
          onPress={(e) => setPin(e.nativeEvent.coordinate)}
          onPoiClick={(e) => setPin(e.nativeEvent.coordinate)}>
          {pin && <Marker coordinate={pin} pinColor={color.accent} />}
        </MapView>

        <View style={{ position: 'absolute', top: insets.top + space.s, left: space.l, right: space.l, gap: space.s }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
            <IconButton floating icon="close" label="Close without changing the pin" onPress={onClose} />
            <View style={[styles.input, styles.floating, { flex: 1, paddingRight: space.xs }]}>
              <TextInput accessibilityLabel="Search for a place or address" placeholder="Place or address"
                placeholderTextColor={color.muted} value={text} onChangeText={setText} maxLength={200}
                autoCorrect={false} returnKeyType="search" onSubmitEditing={search}
                style={[font.body, { lineHeight: undefined, flex: 1, minWidth: 0, paddingVertical: space.m }]} />
              {searching
                ? <View style={styles.iconButton}><ActivityIndicator color={color.accent} /></View>
                : <IconButton primary icon="search" label="Search" onPress={search} />}
            </View>
          </View>
          {message && (
            <Card style={[styles.floating, { flexDirection: 'row', alignItems: 'center', padding: space.m }]}>
              <Icon name={message.bad ? 'alert-circle' : 'location-outline'} tint={message.bad ? color.danger : color.accent} />
              <Text accessibilityLiveRegion="polite" style={[font.small, { flex: 1, color: message.bad ? color.danger : color.text }]}>
                {message.text}
              </Text>
            </Card>
          )}
        </View>

        <View style={{ position: 'absolute', left: space.l, right: space.l, bottom: insets.bottom + space.l }}>
          <Card style={styles.floating}>
            <Text style={font.strong}>{pin ? 'Tap the map to move the pin' : 'Tap the map to drop the pin'}</Text>
            <Button title="Done" disabled={!pin} onPress={() => { if (pin) onDone(pin); }} />
            <Text style={[font.small, { fontSize: 12, lineHeight: 16 }]}>
              Search text goes to Photon. Place data © OpenStreetMap contributors.
            </Text>
          </Card>
        </View>
      </View>
    </Modal>
  );
}
