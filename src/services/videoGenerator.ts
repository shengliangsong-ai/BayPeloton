import type {RideEvent} from '../types/cycling';

export interface GeneratedVideoResult {
  blob: Blob;
  mimeType: string;
  durationSec: number;
}

function getSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording is not supported in this browser.');
  }
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

export async function generateEventRecapVideo(
  event: RideEvent,
  onProgress?: (pct: number) => void
): Promise<GeneratedVideoResult> {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize video rendering canvas.');
  }

  const mimeType = getSupportedMimeType();
  const stream = canvas.captureStream(30);
  const recorder = mimeType
    ? new MediaRecorder(stream, {mimeType, videoBitsPerSecond: 3_200_000})
    : new MediaRecorder(stream, {videoBitsPerSecond: 3_200_000});

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
    }
  };

  const durationSec = 8;
  const fps = 30;
  const totalFrames = durationSec * fps;

  // Normalize path points into map canvas box
  const path =
    event.path.length >= 2
      ? event.path
      : [
          {lat: 37.8591, lng: -122.4853},
          {lat: 37.8266, lng: -122.4995},
          {lat: 37.8591, lng: -122.4853},
        ];

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const p of path) {
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLng = Math.min(minLng, p.lng);
    maxLng = Math.max(maxLng, p.lng);
  }
  const latSpan = Math.max(0.01, maxLat - minLat);
  const lngSpan = Math.max(0.01, maxLng - minLng);

  const mapBox = {x: 68, y: 158, w: 690, h: 325};
  const projectPt = (p: {lat: number; lng: number}) => {
    const nx = (p.lng - minLng) / lngSpan;
    const ny = 1 - (p.lat - minLat) / latSpan;
    return {
      x: mapBox.x + 36 + nx * (mapBox.w - 72),
      y: mapBox.y + 32 + ny * (mapBox.h - 64),
    };
  };
  const projected = path.map(projectPt);

  // Elevation profile samples
  const profile =
    event.elevationProfile.length >= 2
      ? event.elevationProfile
      : [
          {distanceMi: 0, elevationFt: 40, lat: path[0].lat, lng: path[0].lng},
          {
            distanceMi: event.distanceMi,
            elevationFt: 40,
            lat: path[path.length - 1].lat,
            lng: path[path.length - 1].lng,
          },
        ];
  const minElev = Math.min(...profile.map((s) => s.elevationFt));
  const maxElev = Math.max(...profile.map((s) => s.elevationFt), minElev + 100);
  const elevBox = {x: 68, y: 508, w: 690, h: 152};

  const hours = Math.floor(event.durationMin / 60);
  const mins = event.durationMin % 60;

  const drawFrame = (progress: number) => {
    // Background
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, 1280, 720);

    // Subtle grid texture
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < 1280; gx += 64) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, 720);
      ctx.stroke();
    }
    for (let gy = 0; gy < 720; gy += 64) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(1280, gy);
      ctx.stroke();
    }

    // Header
    ctx.fillStyle = '#F59E0B';
    ctx.font = '600 18px sans-serif';
    ctx.fillText(
      `BAY PELOTON  ·  ${event.date}  ·  ${event.region.toUpperCase()}`,
      68,
      64
    );

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 38px sans-serif';
    ctx.fillText(event.routeName.slice(0, 44), 68, 114);

    // Map Panel
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(mapBox.x, mapBox.y, mapBox.w, mapBox.h, 16);
    ctx.fill();
    ctx.stroke();

    // Base Ghost Route
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    projected.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();

    // Animated Active Route Trace
    const activeCount = Math.max(
      2,
      Math.floor(progress * (projected.length - 1)) + 1
    );
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 6;
    ctx.beginPath();
    for (let i = 0; i < activeCount; i++) {
      const pt = projected[i];
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();

    // Lead Rider Marker
    const headPt = projected[Math.min(activeCount - 1, projected.length - 1)];
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(headPt.x, headPt.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#EA580C';
    ctx.beginPath();
    ctx.arc(headPt.x, headPt.y, 5, 0, Math.PI * 2);
    ctx.fill();

    // Elevation Profile Panel
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.roundRect(elevBox.x, elevBox.y, elevBox.w, elevBox.h, 16);
    ctx.fill();
    ctx.stroke();

    const activeProfCount = Math.max(
      2,
      Math.floor(progress * (profile.length - 1)) + 1
    );
    const getProfXY = (i: number) => {
      const s = profile[i];
      const px =
        elevBox.x + 24 + (i / Math.max(1, profile.length - 1)) * (elevBox.w - 48);
      const normY = (s.elevationFt - minElev) / (maxElev - minElev);
      const py = elevBox.y + elevBox.h - 26 - normY * (elevBox.h - 56);
      return {x: px, y: py, elevFt: s.elevationFt};
    };

    // Filled Elevation Area
    ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
    ctx.beginPath();
    const firstP = getProfXY(0);
    ctx.moveTo(firstP.x, elevBox.y + elevBox.h - 26);
    for (let i = 0; i < activeProfCount; i++) {
      const p = getProfXY(i);
      ctx.lineTo(p.x, p.y);
    }
    const lastP = getProfXY(activeProfCount - 1);
    ctx.lineTo(lastP.x, elevBox.y + elevBox.h - 26);
    ctx.closePath();
    ctx.fill();

    // Elevation Line
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < activeProfCount; i++) {
      const p = getProfXY(i);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 14px monospace';
    ctx.fillText(
      `ELEVATION: ${Math.round(lastP.elevFt).toLocaleString()} ft`,
      elevBox.x + 24,
      elevBox.y + 24
    );

    // Right Column Stats Cards
    const rx = 796;
    const rw = 416;
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.roundRect(rx, 158, rw, 502, 16);
    ctx.fill();
    ctx.stroke();

    const curMiles = (event.distanceMi * progress).toFixed(1);
    const curGain = Math.round(event.elevationGainFt * progress).toLocaleString();

    const drawStat = (label: string, val: string, yPos: number) => {
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 15px sans-serif';
      ctx.fillText(label, rx + 32, yPos);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 40px monospace';
      ctx.fillText(val, rx + 32, yPos + 44);
    };

    drawStat('DISTANCE', `${curMiles} mi`, 212);
    drawStat('ELEVATION GAIN', `+${curGain} ft`, 316);
    drawStat('MOVING TIME · AVG PACE', `${hours}h ${mins}m · ${event.avgSpeedMph} mph`, 420);
    drawStat('SATURDAY PELOTON', `${event.riderCount} Riders`, 524);

    if (event.topClimbers.length > 0) {
      ctx.fillStyle = '#F59E0B';
      ctx.font = '600 14px sans-serif';
      ctx.fillText('TOP CLIMBERS', rx + 32, 594);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '400 15px sans-serif';
      const names = event.topClimbers.slice(0, 2).map((c) => c.name).join(' · ');
      ctx.fillText(names, rx + 32, 622);
    }
  };

  return new Promise<GeneratedVideoResult>((resolve, reject) => {
    recorder.onstop = () => {
      const finalType = mimeType || 'video/webm';
      const blob = new Blob(chunks, {type: finalType});
      onProgress?.(100);
      resolve({blob, mimeType: finalType, durationSec});
    };
    recorder.onerror = () => reject(new Error('Failed during video encoding.'));

    recorder.start(250);
    let frame = 0;
    const interval = window.setInterval(() => {
      const progress = Math.min(1, frame / (totalFrames - 1));
      drawFrame(progress);
      onProgress?.(Math.round(progress * 95));
      frame++;
      if (frame >= totalFrames) {
        window.clearInterval(interval);
        window.setTimeout(() => {
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
        }, 250);
      }
    }, Math.round(1000 / fps));
  });
}
