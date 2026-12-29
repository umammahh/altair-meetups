import type { MeetupLocation } from '@altair/contract';
import { useEffect, useRef } from 'react';
import MapView, { Circle, Marker } from 'react-native-maps';
import { regionFor } from './map-region.ts';
import { styles } from './ui.tsx';

/** Draws what the server sent, and nothing else: the exact pin or the area. */
export function MeetupMap({ location }: { location: MeetupLocation }) {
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
      style={styles.map}
      initialRegion={region}
      accessibilityLabel={location.kind === 'exact'
        ? `Map with a pin at ${location.placeName}`
        : 'Map with a circle around the approximate meeting area'}
    >
      {location.kind === 'exact' ? (
        <Marker
          key="exact"
          coordinate={{ latitude: location.lat, longitude: location.lng }}
          title={location.placeName}
        />
      ) : (
        <Circle
          key="approximate"
          center={{ latitude: location.centerLat, longitude: location.centerLng }}
          radius={location.radiusM}
          strokeColor="rgba(11,87,208,0.8)"
          strokeWidth={2}
          fillColor="rgba(11,87,208,0.15)"
        />
      )}
    </MapView>
  );
}
