import { useRef, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import MapView, { type LatLng, Marker, type Region } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlaceSearch, SearchCredit } from './place-search-box.tsx';
import { color, font, space } from './theme.ts';
import { Button, Card, IconButton, styles } from './ui.tsx';

/**
 * Full-screen map for choosing the meeting point. Only Done hands back the
 * pin, with the name of the place if a search found one, and whether the pin
 * was last moved by tapping.
 */
export function PointPicker({ point, region, onDone, onClose }: {
  point: LatLng | null; region: Region;
  onDone: (point: LatLng, foundName: string | null, tapped: boolean) => void; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const map = useRef<MapView>(null);
  const [pin, setPin] = useState(point);
  const [foundName, setFoundName] = useState<string | null>(null);
  const [tapped, setTapped] = useState(false);
  const tapMap = (coordinate: LatLng) => {
    setPin(coordinate);
    setTapped(true);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <MapView ref={map} style={StyleSheet.absoluteFill} initialRegion={region}
          accessibilityLabel="Map for choosing the meeting point"
          onPress={(e) => tapMap(e.nativeEvent.coordinate)}
          onPoiClick={(e) => tapMap(e.nativeEvent.coordinate)}>
          {pin && <Marker coordinate={pin} pinColor={color.accent} />}
        </MapView>

        <View style={{ position: 'absolute', top: insets.top + space.s, left: space.l, right: space.l, gap: space.s, flexDirection: 'row' }}>
          <IconButton floating icon="close" label="Close without changing the pin" onPress={onClose} />
          <View style={{ flex: 1 }}>
            <PlaceSearch floating onFound={(place) => {
              map.current?.animateToRegion(place.region, 600);
              setPin(place.point);
              setFoundName(place.name);
              setTapped(false);
            }} />
          </View>
        </View>

        <View style={{ position: 'absolute', left: space.l, right: space.l, bottom: insets.bottom + space.l }}>
          <Card style={styles.floating}>
            <Text style={font.strong}>{pin ? 'Tap the map to move the pin' : 'Tap the map to drop the pin'}</Text>
            <Button title="Done" disabled={!pin} onPress={() => { if (pin) onDone(pin, foundName, tapped); }} />
            <SearchCredit />
          </Card>
        </View>
      </View>
    </Modal>
  );
}
