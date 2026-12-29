import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Text, TextInput, View } from 'react-native';
import { type Place, searchPlace } from './place-search.ts';
import { color, font, space } from './theme.ts';
import { Card, Icon, IconButton, styles } from './ui.tsx';

/** Used above the small map and on the full-screen one. Searches only when asked to. */
export function PlaceSearch({ onFound, floating }: { onFound: (place: Place) => void; floating?: boolean }) {
  const open = useRef(true);
  const [text, setText] = useState('');
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);

  const search = async () => {
    if (!text.trim() || searching) return;
    Keyboard.dismiss();
    setSearching(true);
    setMessage(null);
    try {
      const place = await searchPlace(text);
      if (!open.current) return;
      if (place) {
        onFound(place);
        setMessage({ text: `Found ${place.label}. Tap the map to move the pin.` });
      } else {
        setMessage({ text: 'Nothing found. Try adding the town or city.', bad: true });
      }
    } catch {
      if (open.current) {
        setMessage({ text: 'Search isn\'t working right now. You can still move the map yourself.', bad: true });
      }
    }
    if (open.current) setSearching(false);
  };

  return (
    <View style={{ gap: space.s }}>
      <View style={[styles.input, floating && styles.floating, { paddingRight: space.xs }]}>
        <TextInput accessibilityLabel="Search for a place or address" placeholder="Place or address"
          placeholderTextColor={color.muted} value={text} onChangeText={setText} maxLength={200}
          autoCorrect={false} returnKeyType="search" onSubmitEditing={search}
          style={[font.body, { lineHeight: undefined, flex: 1, minWidth: 0, paddingVertical: space.m }]} />
        {searching
          ? <View style={[styles.iconButton, styles.bare]}><ActivityIndicator color={color.accent} /></View>
          : <IconButton primary icon="search" label="Search" onPress={search} />}
      </View>
      {message && (
        <Card style={[{ flexDirection: 'row', alignItems: 'center', padding: space.m }, floating && styles.floating]}>
          <Icon name={message.bad ? 'alert-circle' : 'checkmark-circle'} tint={message.bad ? color.danger : color.accent} />
          <Text accessibilityLiveRegion="polite" style={[font.small, { flex: 1, color: message.bad ? color.danger : color.text }]}>
            {message.text}
          </Text>
        </Card>
      )}
    </View>
  );
}

export function SearchCredit() {
  return (
    <Text style={[font.small, { fontSize: 12, lineHeight: 16 }]}>
      Search text goes to Photon. Place data © OpenStreetMap contributors.
    </Text>
  );
}
