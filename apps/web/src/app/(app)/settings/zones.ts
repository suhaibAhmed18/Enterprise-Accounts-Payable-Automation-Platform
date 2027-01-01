import type { Option } from '@/ui';

/** The ones that most people here look for, from east to west. */
const FIRST = ['America/New_York', 'America/Detroit', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'];

/** "New York, Eastern Time" for America/New_York. */
export function sayZone(zone: string): string {
  const city = zone.split('/').at(-1)!.replaceAll('_', ' ');
  try {
    const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longGeneric' }).formatToParts().find((p) => p.type === 'timeZoneName')!.value;
    return name === city ? name : `${city}, ${name}`;
  } catch {
    // A browser that is older than the server may not know every zone.
    return zone;
  }
}

/** All time zones of this browser. The one that is set now is always among them. */
export const timeZones = (now: string): Option[] =>
  [...new Set([...FIRST, ...Intl.supportedValuesOf('timeZone'), 'UTC', now])].map((zone) => ({ value: zone, label: sayZone(zone) }));
