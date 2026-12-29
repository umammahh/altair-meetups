import type { MeetupDetail as Meetup } from '@altair/contract';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import type { Api } from '../api.ts';
import { formatStart } from '../format.ts';
import { StatusPill } from '../meetup-card.tsx';
import { FullScreenMap, LocationText, MapPreview } from '../meetup-map.tsx';
import { MeetupStore } from '../meetup-store.ts';
import type { Session } from '../session.ts';
import { color, font, space } from '../theme.ts';
import {
  Avatar, Button, Card, EmptyState, Header, IconButton, Loading, Notice, Pill, Problem, Row, styles,
} from '../ui.tsx';

export function MeetupDetail({ session, api, id, onBack, onEdit }: {
  session: Session; api: Api; id: string; onBack: () => void; onEdit: (meetup: Meetup) => void;
}) {
  const [store, setStore] = useState<MeetupStore | null>(null);
  useEffect(() => {
    const opened = new MeetupStore(session, api, id);
    setStore(opened);
    void opened.load();
    return opened.close; // leaving the screen forgets the meetup
  }, [session, api, id]);

  return (
    <View style={styles.screen}>
      {store ? <Content store={store} userId={session.userId} onBack={onBack} onEdit={onEdit} /> : <Loading />}
    </View>
  );
}

function Content({ store, userId, onBack, onEdit }: {
  store: MeetupStore; userId: string; onBack: () => void; onEdit: (meetup: Meetup) => void;
}) {
  const state = useSyncExternalStore(store.subscribe, store.state);
  const [mapOpen, setMapOpen] = useState(false);
  const back = <IconButton icon="chevron-back" label="Back" onPress={onBack} />;

  if (state.status !== 'ready') {
    return (
      <>
        <Header title="" left={back} />
        {state.status === 'loading'
          ? <Loading label="Loading meetup..." />
          : <Problem message={state.message} retry={store.load} />}
      </>
    );
  }

  const { meetup, busy, notice } = state;
  const { location, attendees } = meetup;
  const cancelled = meetup.status === 'cancelled';
  const started = Date.parse(meetup.startsAt) <= Date.now();
  const closed = cancelled || started;
  const going = attendees.some((a) => a.id === userId);
  // Only decides which buttons to show; the server decides who may do what.
  const isCreator = meetup.createdBy === userId;

  const confirmWithdraw = () =>
    Alert.alert('Withdraw your RSVP?', [
      'You\'ll be taken off the Going list.',
      !isCreator && 'You\'ll no longer see the exact meeting spot.',
      closed ? 'You can\'t RSVP to this meetup again.' : 'You can RSVP again until it starts.',
    ].filter(Boolean).join(' '), [
      { text: 'Keep my RSVP', style: 'cancel' },
      { text: 'Withdraw', style: 'destructive', onPress: () => void store.withdraw() },
    ]);
  const confirmCancel = () =>
    Alert.alert('Cancel this meetup?', 'Everyone will see it as cancelled. This can\'t be undone.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Cancel meetup', style: 'destructive', onPress: () => void store.cancel() },
    ]);

  return (
    <>
      <Header title={meetup.title} left={back}
        right={isCreator && !closed && (
          <IconButton icon="create-outline" label="Edit meetup" onPress={() => { if (!busy) onEdit(meetup); }} />
        )} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.content, { paddingTop: space.s }]}
        refreshControl={<RefreshControl refreshing={false} onRefresh={store.load} tintColor={color.accent} />}>
        <StatusPill meetup={meetup} />
        {!!notice && <Notice message={notice} />}

        <Card>
          <Row icon="calendar-outline"><Text style={font.strong}>{formatStart(meetup.startsAt)}</Text></Row>
          <LocationText location={location} closed={closed} />
          <MapPreview location={location} onExpand={() => setMapOpen(true)} />
        </Card>

        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text accessibilityRole="header" style={font.heading}>Going</Text>
            {attendees.length > 0 && (
              <View accessible accessibilityLabel={`${attendees.length} going`}>
                <Pill icon="people" label={String(attendees.length)} />
              </View>
            )}
          </View>
          {attendees.length === 0 ? (
            <EmptyState icon="paw-outline" title="Nobody yet"
              text={closed ? 'Nobody RSVP\'d to this walk.' : 'Be the first to join this walk.'} />
          ) : attendees.map((a) => (
            <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
              <Avatar name={a.displayName} />
              <Text style={[font.body, { flex: 1 }]} numberOfLines={1}>{a.displayName}</Text>
              {a.id === userId && <Pill tone="neutral" label="You" />}
            </View>
          ))}
        </Card>

        {isCreator && !cancelled && (
          <Button kind="danger" icon="close-circle-outline" title="Cancel meetup" onPress={confirmCancel} disabled={busy} />
        )}
      </ScrollView>

      {(going || !closed) && (
        <View style={{ padding: space.l, paddingBottom: space.s, borderTopWidth: 1, borderColor: color.border }}>
          {going
            ? <Button kind="secondary" title="Withdraw my RSVP" onPress={confirmWithdraw} busy={busy} />
            : <Button icon="paw" title="RSVP" onPress={store.rsvp} busy={busy} />}
        </View>
      )}

      {mapOpen && <FullScreenMap location={location} closed={closed} onClose={() => setMapOpen(false)} />}
    </>
  );
}
