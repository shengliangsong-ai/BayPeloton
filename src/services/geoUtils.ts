import type {
  CyclingRoute,
  ElevationSample,
  LatLngPoint,
  RideEvent,
} from '../types/cycling';

export function haversineMiles(
  a: {lat: number; lng: number},
  b: {lat: number; lng: number}
): number {
  const R = 3958.8; // Earth radius in miles
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function computeTrackDistanceMi(points: Array<{lat: number; lng: number}>): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineMiles(points[i - 1], points[i]);
  }
  return Number(total.toFixed(2));
}

export function metersToFeet(meters: number): number {
  return meters * 3.28084;
}

export function computeElevationGainFt(samples: ElevationSample[]): number {
  if (samples.length < 2) return 0;
  let gain = 0;
  // Smooth micro-jitter (< 3 ft) while preserving authentic climb totals
  for (let i = 1; i < samples.length; i++) {
    const diff = samples[i].elevationFt - samples[i - 1].elevationFt;
    if (diff > 2.5) {
      gain += diff;
    }
  }
  return Math.round(gain);
}

export function interpolateElevationFromProfile(
  lat: number,
  lng: number,
  profile: ElevationSample[]
): number | null {
  if (!profile || profile.length === 0) return null;
  let bestDist = Infinity;
  let bestElev: number | null = null;
  for (const s of profile) {
    const d = haversineMiles({lat, lng}, {lat: s.lat, lng: s.lng});
    if (d < bestDist) {
      bestDist = d;
      bestElev = s.elevationFt;
    }
  }
  // Use cached route elevation if rider is within 0.6 miles of the route
  return bestDist <= 0.6 ? bestElev : null;
}

export function buildElevationSamplesFromPoints(
  points: LatLngPoint[]
): ElevationSample[] {
  if (points.length === 0) return [];
  let runningDistMi = 0;
  let lastKnownElevFt = 0;
  for (const pt of points) {
    if (pt.elevationM != null) {
      lastKnownElevFt = Math.round(metersToFeet(pt.elevationM));
      break;
    }
  }

  return points.map((pt, i) => {
    if (i > 0) {
      runningDistMi += haversineMiles(points[i - 1], pt);
    }
    const elevFt =
      pt.elevationM != null ? Math.round(metersToFeet(pt.elevationM)) : lastKnownElevFt;
    lastKnownElevFt = elevFt;
    return {
      distanceMi: Number(runningDistMi.toFixed(2)),
      elevationFt: elevFt,
      lat: pt.lat,
      lng: pt.lng,
      gradePct: 0,
    };
  });
}

export function downsamplePath<T>(items: T[], maxItems: number): T[] {
  if (items.length <= maxItems) return items;
  const step = (items.length - 1) / (maxItems - 1);
  const out: T[] = [];
  for (let i = 0; i < maxItems; i++) {
    out.push(items[Math.round(i * step)]);
  }
  return out;
}

export function formatDuration(totalMinutes: number): string {
  const hrs = Math.floor(totalMinutes / 60);
  const mins = Math.round(totalMinutes % 60);
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

export function downloadEventJson(event: RideEvent) {
  const blob = new Blob([JSON.stringify(event, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${event.id}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildGpxXml(
  trackName: string,
  path: Array<{lat: number; lng: number}>,
  elevationProfile: ElevationSample[]
): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Bay Peloton" xmlns="http://www.topografix.com/GPX/1/1">',
    `  <metadata><name>${escapeXml(trackName)}</name></metadata>`,
    '  <trk>',
    `    <name>${escapeXml(trackName)}</name>`,
    '    <trkseg>',
  ];

  for (let i = 0; i < path.length; i++) {
    const pt = path[i];
    const sample =
      elevationProfile.length > 0
        ? elevationProfile[
            Math.min(
              elevationProfile.length - 1,
              Math.round(
                (i / Math.max(1, path.length - 1)) * (elevationProfile.length - 1)
              )
            )
          ]
        : undefined;
    const eleMeters =
      sample != null ? (sample.elevationFt / 3.28084).toFixed(1) : null;
    if (eleMeters !== null) {
      lines.push(
        `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lng.toFixed(6)}"><ele>${eleMeters}</ele></trkpt>`
      );
    } else {
      lines.push(
        `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lng.toFixed(6)}" />`
      );
    }
  }

  lines.push('    </trkseg>', '  </trk>', '</gpx>');
  return lines.join('\n');
}

function triggerGpxDownload(xml: string, baseSlug: string) {
  const safeName = baseSlug
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  const blob = new Blob([xml], {type: 'application/gpx+xml'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName || 'bay-peloton-ride'}.gpx`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadRouteGpx(route: CyclingRoute) {
  const xml = buildGpxXml(route.name, route.path, route.elevationProfile);
  triggerGpxDownload(xml, route.id || route.name);
}

export function downloadEventGpx(event: RideEvent) {
  const xml = buildGpxXml(event.routeName || event.title, event.path, event.elevationProfile);
  triggerGpxDownload(xml, event.id || event.routeName);
}

export interface ParsedGpxRide {
  name: string;
  date: string;
  points: LatLngPoint[];
  distanceMi: number;
  elevationGainFt: number;
  durationMin: number;
  elevationProfile: ElevationSample[];
}

export function parseGpxText(xmlText: string): ParsedGpxRide {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('Invalid GPX XML file.');
  }

  const nameEl =
    doc.querySelector('trk > name') ??
    doc.querySelector('rte > name') ??
    doc.querySelector('metadata > name');
  const rawName = (nameEl?.textContent ?? '').trim().slice(0, 100);

  let rawNodes = Array.from(doc.querySelectorAll('trkpt'));
  if (rawNodes.length < 2) {
    rawNodes = Array.from(doc.querySelectorAll('rtept'));
  }
  if (rawNodes.length < 2) {
    throw new Error('GPX file must contain at least 2 track or route points.');
  }

  const allPoints: LatLngPoint[] = [];
  for (const node of rawNodes) {
    const lat = Number(node.getAttribute('lat'));
    const lng = Number(node.getAttribute('lon'));
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      continue;
    }

    const eleText = node.querySelector('ele')?.textContent;
    const eleNum = eleText != null ? Number(eleText) : NaN;
    const elevationM =
      Number.isFinite(eleNum) && eleNum >= -500 && eleNum <= 9000
        ? eleNum
        : undefined;

    const timeText = node.querySelector('time')?.textContent;
    const parsedTime = timeText ? Date.parse(timeText) : NaN;
    const timestamp = Number.isFinite(parsedTime) ? parsedTime : undefined;

    allPoints.push({lat, lng, elevationM, timestamp});
  }

  if (allPoints.length < 2) {
    throw new Error('GPX file had fewer than 2 valid coordinates.');
  }

  const points = downsamplePath(allPoints, 1200);
  const distanceMi = computeTrackDistanceMi(points);
  const samples = downsamplePath(buildElevationSamplesFromPoints(points), 96);
  const elevationGainFt = computeElevationGainFt(samples);

  const firstTs = allPoints.find((p) => p.timestamp != null)?.timestamp;
  const lastTs = [...allPoints].reverse().find((p) => p.timestamp != null)?.timestamp;
  const durationMin =
    firstTs && lastTs && lastTs > firstTs
      ? Math.max(5, Math.round((lastTs - firstTs) / 60000))
      : Math.max(15, Math.round((distanceMi / 14) * 60));

  const date =
    firstTs != null
      ? new Date(firstTs).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);

  return {
    name: rawName || 'Imported GPX Ride',
    date,
    points,
    distanceMi,
    elevationGainFt,
    durationMin,
    elevationProfile: samples,
  };
}

function escapeIcsText(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function parseStartTimeTo24h(timeStr: string): {hours: number; minutes: number} {
  const m = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return {hours: 7, minutes: 30};
  let hours = Number(m[1]);
  const minutes = Number(m[2]);
  const ampm = m[3]?.toUpperCase();
  if (ampm === 'PM' && hours < 12) hours += 12;
  if (ampm === 'AM' && hours === 12) hours = 0;
  return {
    hours: Math.max(0, Math.min(23, hours)),
    minutes: Math.max(0, Math.min(59, minutes)),
  };
}

export function downloadNextRideIcs(input: {
  title: string;
  date: string;
  startTime: string;
  meetupSpot: string;
  distanceMi: number;
  elevationGainFt: number;
  durationMin?: number;
  notes?: string;
  routeUrl?: string;
}) {
  const [yr, mo, dy] = input.date.split('-').map((n) => Number(n));
  const startDate = new Date(
    Number.isFinite(yr) ? yr : new Date().getFullYear(),
    Number.isFinite(mo) ? mo - 1 : new Date().getMonth(),
    Number.isFinite(dy) ? dy : new Date().getDate()
  );
  const {hours, minutes} = parseStartTimeTo24h(input.startTime);
  startDate.setHours(hours, minutes, 0, 0);
  const durMs = Math.max(60, input.durationMin ?? 165) * 60 * 1000;
  const endDate = new Date(startDate.getTime() + durMs);

  const fmtLocal = (d: Date) =>
    `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
      d.getDate()
    ).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}${String(
      d.getMinutes()
    ).padStart(2, '0')}00`;

  const descriptionLines = [
    `Bay Area Saturday Peloton — ${input.distanceMi} mi · +${input.elevationGainFt.toLocaleString()} ft`,
    input.notes?.trim() || '',
    input.routeUrl ? `Live Route & Map: ${input.routeUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Bay Peloton//Saturday Ride//EN',
    'BEGIN:VEVENT',
    `UID:bay-peloton-${input.date}-${Date.now()}@baypeloton.local`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}`,
    `DTSTART:${fmtLocal(startDate)}`,
    `DTEND:${fmtLocal(endDate)}`,
    `SUMMARY:${escapeIcsText(input.title)}`,
    `LOCATION:${escapeIcsText(input.meetupSpot)}`,
    `DESCRIPTION:${escapeIcsText(descriptionLines)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bay-peloton-${input.date}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

