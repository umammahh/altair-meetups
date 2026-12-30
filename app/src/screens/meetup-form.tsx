import type { Group, MeetupDetail } from '@altair/contract';
import { useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Keyboard, ScrollView, Text, View } from 'react-native';
import MapView, { type LatLng, Marker } from 'react-native-maps';
import { type Api, ApiError, messageOf } from '../api.ts';
import { changesTo, filledIn } from '../meetup-changes.ts';
import { regionFor } from '../map-region.ts';
import { searchedFor, shouldCheckName, startName, tappedMap, typeName } from '../place-name.ts';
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

/**
 * Creates a meetup, or edits the one it is given. Only its creator can open it
 * for editing, and they may always see the exact spot. Closing it forgets that.
 */
export function MeetupForm({ api, group, meetup, onDone, onCancel }: {
  api: Api; group: Group; meetup?: MeetupDetail; onDone: (meetupId: string) => void; onCancel: () => void;
}) {
  const spot = meetup?.location.kind === 'exact' ? meetup.location : null;
  const [title, setTitle] = useState(meetup?.title ?? '');
  const [firstStart] = useState(() => (meetup ? new Date(meetup.startsAt) : tomorrow()));
  const [startsAt, setStartsAt] = useState(firstStart);
  const [place, setPlace] = useState(() => startName(spot?.placeName ?? null));
  const [lat, setLat] = useState(spot ? String(spot.lat) : '');
  const [lng, setLng] = useState(spot ? String(spot.lng) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const map = useRef<MapView>(null);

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
    const next = searchedFor(place, found);
    setPlace(next);
    if (next.name !== place.name) edited('meetingPoint.placeName');
  };

  const tapMap = (coordinate: LatLng) => {
    setPoint(coordinate);
    setPlace(tappedMap);
  };

  const draft = { title, startsAt, meetingPoint: { placeName: place.name, lat: toNumber(lat), lng: toNumber(lng) } };
  const changes = meetup && changesTo(meetup, draft);
  const unsaved = meetup ? !!changes : filledIn(draft, firstStart);

  const leave = () => {
    if (busy) return; // the reply will decide where to go
    if (!unsaved) return onCancel();
    Keyboard.dismiss();
    Alert.alert(meetup ? 'Discard your changes?' : 'Discard this meetup?',
      meetup ? 'You have unsaved changes.' : 'You have unsaved changes. The meetup hasn\'t been created yet.', [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: onCancel },
      ]);
  };
  // Android's back button. An open map or picker closes itself first.
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => { leave(); return true; });
    return () => listener.remove();
  });

  const submit = async () => {
    if (meetup && !changes) return onDone(meetup.id); // nothing to save
    setBusy(true);
    setError(null);
    try {
      const saved = meetup
        ? await api.edit(meetup.id, changes)
        : await api.create({ groupId: group.id, ...draft, startsAt: startsAt.toISOString() });
      onDone(saved.id);
    } catch (e) {
      if (e instanceof SessionEnded) return;
      setBusy(false);
      setError(e instanceof ApiError ? e : new ApiError('server_error', messageOf(e)));
    }
  };

  return (
    <View style={styles.screen}>
      <Header title={meetup ? 'Edit meetup' : 'New meetup'}
        left={<IconButton icon="chevron-back" label="Back" onPress={leave} />} />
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
            <PlaceSearch onFound={(found) => {
              map.current?.animateToRegion(found.region, 600);
              setPoint(found.point);
              fillName(found.name);
            }} />
          </View>
          <View>
            <MapView ref={map} style={styles.map} initialRegion={spot ? regionFor(spot) : TOWN}
              onPress={(e) => tapMap(e.nativeEvent.coordinate)}
              onPoiClick={(e) => tapMap(e.nativeEvent.coordinate)}>
              {pointIsValid && <Marker coordinate={point} pinColor={color.accent} />}
            </MapView>
            <View style={{ position: 'absolute', top: space.s, right: space.s }}>
              <IconButton floating icon="expand" label="Open the map full screen"
                onPress={() => { Keyboard.dismiss(); setMapOpen(true); }} />
            </View>
          </View>
          <SearchCredit />
          <Field label="Place name" icon="location-outline" value={place.name} onChangeText={(text) => { setPlace((p) => typeName(p, text)); edited('meetingPoint.placeName'); }}
            placeholder="North gate, Linden Park" error={fieldError('meetingPoint.placeName')}
            {...(shouldCheckName(place) && { hint: 'You moved the pin. Check this name still matches.' })} />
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
            ? `${error.message} ${meetup ? 'Your changes may still have been saved, so check the meetup first.'
              : 'It may still have been created, so check the list first.'}` : error.message} />
        )}
        {meetup
          ? <Button icon="checkmark" title={busy ? 'Saving' : 'Save changes'} onPress={submit} busy={busy} />
          : <Button icon="add" title={busy ? 'Creating' : 'Create meetup'} onPress={submit} busy={busy} />}
      </ScrollView>
      {mapOpen && (
        <PointPicker point={pointIsValid ? point : null} region={pointIsValid ? regionFor(point) : TOWN}
          onClose={() => setMapOpen(false)}
          onDone={(picked, foundName, tapped) => {
            setMapOpen(false);
            if (!tapped && foundName === null) return; // the pin wasn't moved
            setPoint(picked);
            if (foundName !== null) fillName(foundName);
            if (tapped) setPlace(tappedMap);
            map.current?.animateToRegion(regionFor(picked), 0);
          }} />
      )}
    </View>
  );
}
