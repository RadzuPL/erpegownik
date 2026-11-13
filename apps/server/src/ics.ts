/**
 * iCalendar (RFC 5545) for a session or a list of them. Dates and times are kept as typed, with no time zone, so they are written
 * as "floating" times: 18:00 is 18:00 wherever the file is opened, which is how the diary treats them everywhere else.
 * A session with no time is an all-day event; with no duration the event has no end (the diary does not invent one).
 */

export interface IcsEvent {
  /** Stable id of the event: the id of the session. */
  id: string;
  summary: string;
  description: string;
  /** `YYYY-MM-DD` */
  date: string;
  /** `HH:MM`, or null for an all-day event. */
  time: string | null;
  durationMin: number | null;
  status: 'planned' | 'played' | 'cancelled';
  /** When the session was last changed (ISO); used as DTSTAMP so that the same data gives the same file. */
  updatedAt: string;
}

/** Text values: backslash, semicolon, comma and line breaks are escaped. */
export const icsText = (s: string): string => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');

/** Folds a content line at 75 octets (RFC 5545 3.1) without cutting a multi-byte character. */
export function fold(line: string): string {
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  // the continuation lines begin with a space, which counts too
  let limit = 75;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (bytes + n > limit) {
      out.push(cur);
      cur = '';
      bytes = 0;
      limit = 74;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** `YYYY-MM-DD` + `HH:MM` + minutes as a floating `YYYYMMDDTHHMMSS`; the arithmetic is on the written numbers, no zone involved. */
function addMinutes(date: string, time: string, minutes: number): string {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const [h, mi] = time.split(':').map(Number) as [number, number];
  const t = new Date(Date.UTC(y, mo - 1, d, h, mi + minutes));
  return `${pad(t.getUTCFullYear(), 4)}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}00`;
}

const compactDate = (date: string): string => date.replace(/-/g, '');

function nextDay(date: string): string {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, mo - 1, d + 1));
  return `${pad(t.getUTCFullYear(), 4)}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}`;
}

const stamp = (iso: string): string => {
  const d = new Date(iso);
  const t = Number.isNaN(d.getTime()) ? new Date(0) : d;
  return `${pad(t.getUTCFullYear(), 4)}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}${pad(t.getUTCSeconds())}Z`;
};

export function buildCalendar(events: IcsEvent[], host: string, name = 'Chronomancer'): string {
  const lines: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Chronomancer//Session diary//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${icsText(name)}`];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.id}@${host}`, `DTSTAMP:${stamp(e.updatedAt)}`);
    if (e.time) {
      lines.push(`DTSTART:${compactDate(e.date)}T${e.time.replace(':', '')}00`);
      if (e.durationMin !== null && e.durationMin > 0) lines.push(`DTEND:${addMinutes(e.date, e.time, e.durationMin)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${compactDate(e.date)}`, `DTEND;VALUE=DATE:${nextDay(e.date)}`);
    }
    lines.push(`SUMMARY:${icsText(e.summary)}`);
    if (e.description) lines.push(`DESCRIPTION:${icsText(e.description)}`);
    lines.push(`STATUS:${e.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
