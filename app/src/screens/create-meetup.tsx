import type { Group } from '@altair/contract';
import { useRef, useState } from 'react';
import { Keyboard, ScrollView, Text, View } from 'react-native';
import MapView, { type LatLng, Marker } from 'react-native-maps';
import { type Api, ApiError, messageOf } from '../api.ts';
import { regionFor } from '../map-region.ts';
import { nameAfterSearch } from '../place-search.ts';
import { PlaceSearch, SearchCredit } from '../place-search-box.tsx';
import { PointPicker } from '../point-picker.tsx';
import { SessionEnded } from '../session.ts';
import { tomorrow } from '../start-time.ts';
import { StartFields } from '../start-fields.tsx';
import { color, font, space } from '../theme.ts';
import { Button, Card, Field, Header, IconButton, Notice, Row, styles } from '../ui.tsx';

// The seed data's fictional town. A real app would open on the group's area,
// never on the member's home.
const TOWN = { latitude: 40, longitude: -100, latitudeDelta: 0.05, longitudeDelta: 0.05 };

// Blank isn't zero: let the shared schema say a number is needed.
const toNumber = (text: string) => (text.trim() === '' ? undefined : Number(text.replace(',', '.')));

export function CreateMeetup({ api, group, onDone, onCancel }: {
  api: Api; group: Group; onDone: (meetupId: string) => void; onCancel: () => void;
}) {
  const [title, setTitle] = useState('');
  const [startsAt, setStartsAt] = useState(() => tomorrow());
  const [placeName, setPlaceName] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const map = useRef<MapView>(null);
  const filledName = useRef<string | null>(null);

  const fieldError = (path: string) => error?.fields.find((f) => f.path === path)?.message;
  // A corrected field stops showing its old error straight away.
  const edited = (...paths: string[]) => setError((e) => {
    const left = e?.fields.filter((f) => !paths.includes(f.path)) ?? [];
    return e && left.length > 0 ? new ApiError(e.code, e.message, left) : null;
  });
  const point = { latitude: toNumber(lat) ?? NaN, longitude: toNumber(lng) ?? NaN };
  const pointIsValid = Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180;

  const setPoint = ({ latitude, longitude }: LatLng) => {
    setLat(latitude.toFixed(6));
    setLng(longitude.toFixed(6));
    edited('meetingPoint.lat', 'meetingPoint.lng');
  };

  const fillName = (found: string) => {
    const name = nameAfterSearch(placeName, filledName.current, found);
    if (name === placeName) return;
    filledName.current = name;
    setPlaceName(name);
    edited('meetingPoint.placeName');
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const meetup = await api.create({
        groupId: group.id,
        title,
        startsAt: startsAt.toISOString(),
        meetingPoint: { placeName, lat: toNumber(lat), lng: toNumber(lng) },
      });
      onDone(meetup.id);
    } catch (e) {
      if (e instanceof SessionEnded) return;
      setBusy(false);
      setError(e instanceof ApiError ? e : new ApiError('server_error', messageOf(e)));
    }
  };

  return (
    <View style={styles.screen}>
      <Header title="New meetup"
        left={<IconButton icon="chevron-back" label="Back" onPress={() => { if (!busy) onCancel(); }} />} />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: space.s }]} keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets>
        <Card>
          <Row icon="people">
            <Text style={font.small}>For your walking group</Text>
            <Text style={font.strong}>{group.name}</Text>
          </Row>
        </Card>

        <Card>
          <Field label="Title" icon="paw-outline" value={title} onChangeText={(text) => { setTitle(text); edited('title'); }} error={fieldError('title')}
            hint="Everyone in the group sees the title, so don't put the meeting place in it." />
          <StartFields value={startsAt} error={fieldError('startsAt')}
            onChange={(date) => { setStartsAt(date); edited('startsAt'); }} />
        </Card>

        <Card>
          <View style={{ gap: space.xs }}>
            <Text accessibilityRole="header" style={font.heading}>Meeting point</Text>
            <Text style={font.small}>
              Pick a public place. Only you and people who RSVP see the exact spot and its name. The rest of the
              group sees the general area.
            </Text>
          </View>
          <View style={{ gap: space.xs }}>
            <Text style={font.label}>Search, or tap the map to drop the pin</Text>
            <PlaceSearch onFound={(place) => {
              map.current?.animateToRegion(place.region, 600);
              setPoint(place.point);
              fillName(place.name);
            }} />
          </View>
          <View>
            <MapView ref={map} style={styles.map} initialRegion={TOWN}
              onPress={(e) => setPoint(e.nativeEvent.coordinate)}
              onPoiClick={(e) => setPoint(e.nativeEvent.coordinate)}>
              {pointIsValid && <Marker coordinate={point} pinColor={color.accent} />}
            </MapView>
            <View style={{ position: 'absolute', top: space.s, right: space.s }}>
              <IconButton floating icon="expand" label="Open the map full screen"
                onPress={() => { Keyboard.dismiss(); setMapOpen(true); }} />
            </View>
          </View>
          <SearchCredit />
          <Field label="Place name" icon="location-outline" value={placeName} onChangeText={(text) => { setPlaceName(text); edited('meetingPoint.placeName'); }}
            placeholder="North gate, Linden Park" error={fieldError('meetingPoint.placeName')} />
          <View style={{ flexDirection: 'row', gap: space.m }}>
            <View style={{ flex: 1 }}>
              <Field label="Latitude" value={lat} onChangeText={(text) => { setLat(text); edited('meetingPoint.lat'); }} keyboardType="numbers-and-punctuation"
                error={fieldError('meetingPoint.lat')} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Longitude" value={lng} onChangeText={(text) => { setLng(text); edited('meetingPoint.lng'); }} keyboardType="numbers-and-punctuation"
                error={fieldError('meetingPoint.lng')} />
            </View>
          </View>
        </Card>

        {error && (
          <Notice message={error.code === 'unreachable'
            ? `${error.message} It may still have been created, so check the list first.` : error.message} />
        )}
        <Button icon="add" title={busy ? 'Creating' : 'Create meetup'} onPress={submit} busy={busy} />
      </ScrollView>
      {mapOpen && (
        <PointPicker point={pointIsValid ? point : null} region={pointIsValid ? regionFor(point) : TOWN}
          onClose={() => setMapOpen(false)}
          onDone={(picked, foundName) => {
            setMapOpen(false);
            setPoint(picked);
            if (foundName) fillName(foundName);
            map.current?.animateToRegion(regionFor(picked), 0);
          }} />
      )}
    </View>
  );
}
