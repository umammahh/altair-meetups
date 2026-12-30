/** The place name field, and what is needed to tell whether it still fits the pin. */
export type PlaceName = {
  name: string;
  /** The name already saved, when editing. */
  saved: string | null;
  /** The last name the person didn't type here: the saved one, or one a search filled in. */
  filled: string | null;
  /** Whether the pin was last moved by tapping the map. */
  tapped: boolean;
};

export const startName = (saved: string | null): PlaceName =>
  ({ name: saved ?? '', saved, filled: saved, tapped: false });

export const typeName = (place: PlaceName, name: string): PlaceName => ({ ...place, name });

/**
 * A search moved the pin. Its name fills an empty field or replaces a saved or
 * searched name. A name the person typed or edited is left alone. A place with
 * no name empties the field, so an old name is never kept for a new place.
 */
export const searchedFor = (place: PlaceName, found: string): PlaceName =>
  place.name.trim() === '' || place.name === place.filled
    ? { ...place, name: found, filled: found, tapped: false }
    : { ...place, tapped: false };

export const tappedMap = (place: PlaceName): PlaceName => ({ ...place, tapped: true });

/** Editing: the pin was moved by hand but the saved name is still there. */
export const shouldCheckName = ({ name, saved, tapped }: PlaceName) =>
  tapped && saved !== null && name.trim() === saved;
