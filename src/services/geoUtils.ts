import type {ElevationSample, LatLngPoint, RideEvent} from '../types/cycling';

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
