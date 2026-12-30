import type { MeetupDetail as Meetup } from '@altair/contract';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import type { Api } from '../api.ts';
import { formatStart } from '../format.ts';
import { StatusPill } from '../meetup-card.tsx';
import { FullScreenMap, LocationText, MapPreview } from '../meetup-map.tsx';
import { MeetupStore } from '../meetup-store.ts';
import { viewOf } from '../meetup-view.ts';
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
  const { location } = meetup;
  const { closed, going, isCreator, canEdit, canCancel, canRsvp, people, rsvps } = viewOf(meetup, userId);

  const confirmWithdraw = () =>
    Alert.alert('Withdraw your RSVP?', isCreator
      ? 'You\'ll still be shown as the host, but no longer counted as an RSVP. Hosts don\'t need one, so you can\'t add it back.'
      : `You'll be taken off the Going list. You'll no longer see the exact meeting spot. ${
        closed ? 'You can\'t RSVP to this meetup again.' : 'You can RSVP again until it starts.'}`, [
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
        right={
          <>
            {canEdit && <IconButton icon="create-outline" label="Edit meetup" onPress={() => onEdit(meetup)} disabled={busy} />}
            {canCancel && <IconButton danger icon="ban-outline" label="Cancel meetup" onPress={confirmCancel} disabled={busy} />}
          </>
        } />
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
            {rsvps > 0 && <Pill icon="people" label={rsvps === 1 ? '1 RSVP' : `${rsvps} RSVPs`} />}
          </View>
          {people.length === 0 ? (
            <EmptyState icon="paw-outline" title="Nobody yet"
              text={closed ? 'Nobody RSVP\'d to this walk.' : 'Be the first to join this walk.'} />
          ) : people.map((a) => (
            <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
              <Avatar name={a.displayName} />
              <Text style={[font.body, { flex: 1 }]} numberOfLines={1}>{a.displayName}</Text>
              {a.isHost && <Pill icon="star" label="Host" />}
              {a.id === userId && <Pill tone="neutral" label="You" />}
            </View>
          ))}
          {people.length > 0 && rsvps === 0 && (
            <Text style={font.small}>
              {closed ? 'Nobody RSVP\'d to this walk.' : canRsvp ? 'No RSVPs yet. Be the first to join.' : 'No RSVPs yet.'}
            </Text>
          )}
        </Card>
      </ScrollView>

      {(going || canRsvp) && (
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
