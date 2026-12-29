import type { MeetupLocation } from '@altair/contract';
import { useEffect, useRef } from 'react';
import { Modal, Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import MapView, { Circle, Marker } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { regionFor } from './map-region.ts';
import { color, font, space } from './theme.ts';
import { Card, IconButton, Row, styles } from './ui.tsx';

/**
 * Draws what the server sent, and nothing else: the exact pin or the area.
 * The small map and the full-screen map are both this component.
 */
function MeetupMap({ location, style, still }: {
  location: MeetupLocation; style: StyleProp<ViewStyle>; still?: boolean;
}) {
  const map = useRef<MapView>(null);
  const first = useRef(true);
  const region = regionFor(location);

  // Glide between the circle and the pin when an RSVP or withdraw changes it.
  useEffect(() => {
    if (first.current) first.current = false;
    else map.current?.animateToRegion(region, 600);
  }, [location.kind, region.latitude, region.longitude]);

  return (
    <MapView
      ref={map}
      style={style}
      initialRegion={region}
      scrollEnabled={!still}
      zoomEnabled={!still}
      rotateEnabled={!still}
      pitchEnabled={!still}
      accessibilityLabel={location.kind === 'exact'
        ? `Map with a pin at ${location.placeName}`
        : 'Map with a circle around the approximate meeting area'}
    >
      {location.kind === 'exact' ? (
        <Marker
          key="exact"
          pinColor={color.accent}
          coordinate={{ latitude: location.lat, longitude: location.lng }}
          title={location.placeName}
        />
      ) : (
        <Circle
          key="approximate"
          center={{ latitude: location.centerLat, longitude: location.centerLng }}
          radius={location.radiusM}
          strokeColor={color.accent}
          strokeWidth={2}
          fillColor="rgba(176,74,18,0.16)"
        />
      )}
    </MapView>
  );
}

/** What the member may know about the place, in words. */
export function LocationText({ location, closed }: { location: MeetupLocation; closed: boolean }) {
  return location.kind === 'exact' ? (
    <Row icon="location">
      <Text style={font.strong}>{location.placeName}</Text>
      <Text style={font.small}>Exact meeting point</Text>
    </Row>
  ) : (
    <Row icon="map-outline">
      <Text style={font.strong}>Approximate area</Text>
      <Text style={font.small}>
        {closed ? 'Only people who RSVP\'d can see the exact spot.' : 'RSVP to see the exact spot.'}
      </Text>
    </Row>
  );
}

/** The small map on the detail screen. Tapping it opens the full-screen one. */
export function MapPreview({ location, onExpand }: { location: MeetupLocation; onExpand: () => void }) {
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel="Open the map full screen" onPress={onExpand}>
        <View pointerEvents="none"><MeetupMap location={location} style={styles.map} still /></View>
      </Pressable>
      <View style={{ position: 'absolute', top: space.s, right: space.s }}>
        <IconButton floating icon="expand" label="Open the map full screen" onPress={onExpand} />
      </View>
    </View>
  );
}

/**
 * It is handed the same location as the small map and keeps no copy, so it
 * changes, or disappears, at the same moment.
 */
export function FullScreenMap({ location, closed, onClose }: {
  location: MeetupLocation; closed: boolean; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <MeetupMap location={location} style={StyleSheet.absoluteFill} />
        <View style={{ position: 'absolute', top: insets.top + space.s, left: space.l }}>
          <IconButton floating icon="close" label="Close the map" onPress={onClose} />
        </View>
        <View style={{ position: 'absolute', left: space.l, right: space.l, bottom: insets.bottom + space.l }}>
          <Card style={styles.floating}><LocationText location={location} closed={closed} /></Card>
        </View>
      </View>
    </Modal>
  );
}
