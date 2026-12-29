import type { Group } from '@altair/contract';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { type Api, ApiError, messageOf } from '../api.ts';
import { SessionEnded } from '../session.ts';
import { color, font, space } from '../theme.ts';
import { Button, Card, Field, FieldError, Header, IconButton, Notice, Row, styles } from '../ui.tsx';

// The seed data's fictional town. A real app would open on the group's area,
// never on the member's home.
const TOWN = { latitude: 40, longitude: -100, latitudeDelta: 0.05, longitudeDelta: 0.05 };

const tomorrow = () => {
  const date = new Date(Date.now() + 24 * 3_600_000);
  date.setMinutes(0, 0, 0);
  return date;
};
// Blank isn't zero: let the shared schema say a number is needed.
const toNumber = (text: string) => (text.trim() === '' ? undefined : Number(text.replace(',', '.')));

export function CreateMeetup({ api, group, onDone, onCancel }: {
  api: Api; group: Group; onDone: (meetupId: string) => void; onCancel: () => void;
}) {
  const [title, setTitle] = useState('');
  const [startsAt, setStartsAt] = useState(tomorrow);
  const [placeName, setPlaceName] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const fieldError = (path: string) => error?.fields.find((f) => f.path === path)?.message;
  // A corrected field stops showing its old error straight away.
  const edited = (...paths: string[]) => setError((e) => {
    const left = e?.fields.filter((f) => !paths.includes(f.path)) ?? [];
    return e && left.length > 0 ? new ApiError(e.code, e.message, left) : null;
  });
  const point = { latitude: toNumber(lat) ?? NaN, longitude: toNumber(lng) ?? NaN };
  const pointIsValid = Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180;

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
          <View style={{ gap: space.xs }}>
            <Text style={font.label}>Date and time</Text>
            <View style={{ alignItems: 'flex-start' }}>
              <DateTimePicker mode="datetime" value={startsAt} accentColor={color.accent}
                onChange={(_, date) => { if (date) { setStartsAt(date); edited('startsAt'); } }} />
            </View>
            <FieldError message={fieldError('startsAt')} />
          </View>
        </Card>

        <Card>
          <View style={{ gap: space.xs }}>
            <Text accessibilityRole="header" style={font.heading}>Meeting point</Text>
            <Text style={font.small}>
              Pick a public place. Only you and people who RSVP see the exact spot and its name. The rest of the
              group sees the general area.
            </Text>
          </View>
          <Field label="Place name" icon="location-outline" value={placeName} onChangeText={(text) => { setPlaceName(text); edited('meetingPoint.placeName'); }}
            placeholder="North gate, Linden Park" error={fieldError('meetingPoint.placeName')} />
          <Text style={font.label}>Tap the map to drop the pin, or type coordinates</Text>
          <MapView style={styles.map} initialRegion={TOWN}
            onPress={(e) => {
              const { latitude, longitude } = e.nativeEvent.coordinate;
              setLat(latitude.toFixed(6));
              setLng(longitude.toFixed(6));
              edited('meetingPoint.lat', 'meetingPoint.lng');
            }}>
            {pointIsValid && <Marker coordinate={point} pinColor={color.accent} />}
          </MapView>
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
    </View>
  );
}
