import type { Group } from '@altair/contract';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { type Api, ApiError, messageOf } from '../api.ts';
import { SessionEnded } from '../session.ts';
import { Button, Field, Header, styles } from '../ui.tsx';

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
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets>
      <Header title="New meetup" left={<Button kind="plain" title="Back" onPress={onCancel} disabled={busy} />} />
      <Text style={styles.muted}>For {group.name}</Text>

      <Field label="Title" value={title} onChangeText={setTitle} error={fieldError('title')} />
      <Text style={styles.muted}>
        Everyone in the group sees the title, so don't put the meeting place in it. The place is only
        shown to people who RSVP.
      </Text>

      <View style={{ gap: 4, alignItems: 'flex-start' }}>
        <Text style={styles.label}>Start time</Text>
        <DateTimePicker mode="datetime" value={startsAt}
          onChange={(_, date) => { if (date) setStartsAt(date); }} />
        {!!fieldError('startsAt') && <Text style={styles.error}>{fieldError('startsAt')}</Text>}
      </View>

      <Field label="Place name" value={placeName} onChangeText={setPlaceName}
        placeholder="North gate, Linden Park" error={fieldError('meetingPoint.placeName')} />

      <Text style={styles.label}>Meeting point: tap the map, or type coordinates</Text>
      <MapView style={styles.map} initialRegion={TOWN}
        onPress={(e) => {
          const { latitude, longitude } = e.nativeEvent.coordinate;
          setLat(latitude.toFixed(6));
          setLng(longitude.toFixed(6));
        }}>
        {pointIsValid && <Marker coordinate={point} />}
      </MapView>
      <Field label="Latitude" value={lat} onChangeText={setLat} keyboardType="numbers-and-punctuation"
        error={fieldError('meetingPoint.lat')} />
      <Field label="Longitude" value={lng} onChangeText={setLng} keyboardType="numbers-and-punctuation"
        error={fieldError('meetingPoint.lng')} />

      {error && (
        <Text accessibilityLiveRegion="polite" style={styles.notice}>
          {error.message}
          {error.code === 'unreachable' && ' It may still have been created, so check the list first.'}
        </Text>
      )}
      <Button title={busy ? 'Creating...' : 'Create meetup'} onPress={submit} disabled={busy} />
    </ScrollView>
  );
}
