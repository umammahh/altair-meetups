const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Sat 3 Jan", in the phone's own time zone. */
export function formatDate(d: Date, now = new Date()): string {
  // Without the year, a date this far off could be mistaken for a nearer one.
  const farOff = Math.abs(d.getTime() - now.getTime()) > 300 * 24 * 3_600_000;
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${farOff ? ` ${d.getFullYear()}` : ''}`;
}

/** "9:00 AM" */
export function formatTime(d: Date): string {
  const hours = d.getHours();
  return `${hours % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

/** "Sat 3 Jan, 9:00 AM" */
export function formatStart(iso: string, now = new Date()): string {
  const d = new Date(iso);
  return `${formatDate(d, now)}, ${formatTime(d)}`;
}

/** "Sam Okafor" gives "SO". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const picked = words.length > 1 ? [words[0]!, words[words.length - 1]!] : words;
  return picked.map((w) => [...w][0]!.toUpperCase()).join('') || '?';
}
