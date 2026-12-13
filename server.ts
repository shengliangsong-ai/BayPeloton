import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import dotenv from 'dotenv';
import {createServer as createViteServer} from 'vite';
import {
  buildSeedEvents,
  buildSeedRiders,
  buildSeedRoutes,
} from './server/seedData.ts';
import type {
  BayAreaRegion,
  ClubSummary,
  CyclingRoute,
  PaceGroup,
  RideEvent,
  RiderMember,
} from './src/types/cycling.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const EVENTS_DIR = path.resolve(DATA_DIR, 'events');
const ROUTES_DIR = path.resolve(DATA_DIR, 'routes');
const RIDERS_FILE = path.resolve(DATA_DIR, 'riders.json');

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,100}$/;

function isSafeId(id: string): boolean {
  return SAFE_ID_REGEX.test(id);
}

function resolveInside(baseDir: string, fileName: string): string | null {
  const resolved = path.resolve(baseDir, fileName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

function isValidYouTubeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtu.be'
    );
  } catch {
    return false;
  }
}

function extractYouTubeId(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.toLowerCase() === 'youtu.be') {
      return parsed.pathname.slice(1).split('/')[0] || undefined;
    }
    return parsed.searchParams.get('v') || undefined;
  } catch {
    return undefined;
  }
}

function ensureSeededStorage() {
  fs.mkdirSync(EVENTS_DIR, {recursive: true});
  fs.mkdirSync(ROUTES_DIR, {recursive: true});

  let riders: RiderMember[];
  if (!fs.existsSync(RIDERS_FILE)) {
    riders = buildSeedRiders();
    fs.writeFileSync(RIDERS_FILE, JSON.stringify(riders, null, 2), 'utf8');
  } else {
    riders = JSON.parse(fs.readFileSync(RIDERS_FILE, 'utf8')) as RiderMember[];
  }

  const existingRouteFiles = fs
    .readdirSync(ROUTES_DIR)
    .filter((f) => f.endsWith('.json'));
  let routes: CyclingRoute[];
  if (existingRouteFiles.length === 0) {
    routes = buildSeedRoutes();
    for (const route of routes) {
      const target = resolveInside(ROUTES_DIR, `${route.id}.json`);
      if (target) {
        fs.writeFileSync(target, JSON.stringify(route, null, 2), 'utf8');
      }
    }
  } else {
    routes = existingRouteFiles.map(
      (f) =>
        JSON.parse(
          fs.readFileSync(path.join(ROUTES_DIR, f), 'utf8')
        ) as CyclingRoute
    );
  }

  const existingEventFiles = fs
    .readdirSync(EVENTS_DIR)
    .filter((f) => f.endsWith('.json'));
  if (existingEventFiles.length === 0) {
    const events = buildSeedEvents(routes, riders);
    for (const ev of events) {
      const target = resolveInside(EVENTS_DIR, `${ev.id}.json`);
      if (target) {
        fs.writeFileSync(target, JSON.stringify(ev, null, 2), 'utf8');
      }
    }
  }
}

function readAllRoutes(): CyclingRoute[] {
  const files = fs
    .readdirSync(ROUTES_DIR)
    .filter((f) => f.endsWith('.json'));
  return files
    .map(
      (f) =>
        JSON.parse(
          fs.readFileSync(path.join(ROUTES_DIR, f), 'utf8')
        ) as CyclingRoute
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

function readAllEvents(): RideEvent[] {
  const files = fs
    .readdirSync(EVENTS_DIR)
    .filter((f) => f.endsWith('.json'));
  return files
    .map(
      (f) =>
        JSON.parse(
          fs.readFileSync(path.join(EVENTS_DIR, f), 'utf8')
        ) as RideEvent
    )
    .sort((a, b) => b.date.localeCompare(a.date));
}

function readAllRiders(): RiderMember[] {
  return JSON.parse(fs.readFileSync(RIDERS_FILE, 'utf8')) as RiderMember[];
}

function writeRiders(riders: RiderMember[]) {
  fs.writeFileSync(RIDERS_FILE, JSON.stringify(riders, null, 2), 'utf8');
}

async function startServer() {
  ensureSeededStorage();

  const app = express();
  app.use(express.json({limit: '4mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({ok: true, storage: 'structured-json'});
  });

  app.get('/api/summary', (_req, res) => {
    const riders = readAllRiders();
    const events = readAllEvents();
    const completed = events.filter((e) => e.status === 'completed');

    const totalClubDistanceMi = Number(
      riders.reduce((acc, r) => acc + r.totalDistanceMi, 0).toFixed(1)
    );
    const totalClubElevationFt = Math.round(
      riders.reduce((acc, r) => acc + r.totalElevationFt, 0)
    );

    const avgSaturdayDistanceMi =
      completed.length > 0
        ? Number(
            (
              completed.reduce((acc, e) => acc + e.distanceMi, 0) /
              completed.length
            ).toFixed(1)
          )
        : 0;
    const avgSaturdayElevationFt =
      completed.length > 0
        ? Math.round(
            completed.reduce((acc, e) => acc + e.elevationGainFt, 0) /
              completed.length
          )
        : 0;

    const recentWeeklyStats = completed
      .slice(0, 8)
      .reverse()
      .map((e) => ({
        date: e.date,
        label: e.date.slice(5),
        distanceMi: e.distanceMi,
        elevationFt: e.elevationGainFt,
        riders: e.riderCount,
      }));

    const summary: ClubSummary = {
      totalClubDistanceMi,
      totalClubElevationFt,
      totalCompletedEvents: completed.length,
      totalRiders: riders.length,
      avgSaturdayDistanceMi,
      avgSaturdayElevationFt,
      recentWeeklyStats,
    };

    res.json(summary);
  });

  app.get('/api/riders', (req, res) => {
    const q = String(req.query.q ?? '')
      .trim()
      .toLowerCase();
    const group = String(req.query.group ?? 'all');
    const sort = String(req.query.sort ?? 'distance');

    let riders = readAllRiders();

    if (q) {
      riders = riders.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.city.toLowerCase().includes(q) ||
          r.bike.toLowerCase().includes(q)
      );
    }

    if (group !== 'all') {
      riders = riders.filter((r) => r.paceGroup.startsWith(group));
    }

    riders.sort((a, b) => {
      if (sort === 'elevation') return b.totalElevationFt - a.totalElevationFt;
      if (sort === 'rides') return b.ridesAttended - a.ridesAttended;
      if (sort === 'speed') return b.bestAvgMph - a.bestAvgMph;
      return b.totalDistanceMi - a.totalDistanceMi;
    });

    res.json(riders);
  });

  app.post('/api/riders', (req, res) => {
    const body = req.body as Partial<RiderMember>;
    const name = String(body.name ?? '').trim().slice(0, 80);
    const city = String(body.city ?? 'San Francisco').trim().slice(0, 60);
    const bike = String(body.bike ?? 'Road Bike').trim().slice(0, 80);
    const paceGroup = (body.paceGroup ?? 'B-Tempo (15-17 mph)') as PaceGroup;

    if (name.length < 2) {
      res.status(400).json({error: 'Rider name must be at least 2 characters.'});
      return;
    }

    const riders = readAllRiders();
    const parts = name.split(/\s+/);
    const initials =
      parts.length >= 2
        ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
        : name.slice(0, 2).toUpperCase();

    const newRider: RiderMember = {
      id: `rider-${Date.now()}`,
      name,
      initials,
      city,
      paceGroup,
      bike,
      totalDistanceMi: 0,
      totalElevationFt: 0,
      ridesAttended: 0,
      bestAvgMph: 0,
      saturdayStreak: 0,
      joinedYear: new Date().getFullYear(),
    };

    riders.push(newRider);
    writeRiders(riders);
    res.status(201).json(newRider);
  });

  app.get('/api/routes', (_req, res) => {
    res.json(readAllRoutes());
  });

  app.get('/api/routes/:id', (req, res) => {
    const id = req.params.id;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Invalid route ID'});
      return;
    }
    const target = resolveInside(ROUTES_DIR, `${id}.json`);
    if (!target || !fs.existsSync(target)) {
      res.status(404).json({error: 'Route not found'});
      return;
    }
    res.json(JSON.parse(fs.readFileSync(target, 'utf8')));
  });

  app.post('/api/routes', (req, res) => {
    const body = req.body as Partial<CyclingRoute>;
    const name = String(body.name ?? '').trim().slice(0, 100);
    if (!name || !Array.isArray(body.path) || body.path.length < 2) {
      res.status(400).json({error: 'Route name and valid path are required.'});
      return;
    }

    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 50);
    const id = `${slug || 'bay-route'}-${Date.now().toString().slice(-4)}`;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Unable to create valid route ID.'});
      return;
    }

    const route: CyclingRoute = {
      id,
      name,
      region: (body.region ?? 'Marin') as BayAreaRegion,
      meetupSpot: String(body.meetupSpot ?? 'Bay Area Trailhead').slice(0, 100),
      distanceMi: Number(body.distanceMi ?? 26.0),
      elevationGainFt: Math.round(Number(body.elevationGainFt ?? 1800)),
      estimatedDurationMin: Math.round(Number(body.estimatedDurationMin ?? 160)),
      difficulty: body.difficulty ?? 'Steady Tempo',
      description: String(body.description ?? 'Shared Saturday group route.').slice(0, 400),
      coverImage: '/src/assets/images/bay_area_hero_ride_1797142446172.jpg',
      waypoints: Array.isArray(body.waypoints) ? body.waypoints.slice(0, 12) : [],
      path: body.path.slice(0, 2000),
      elevationProfile: Array.isArray(body.elevationProfile)
        ? body.elevationProfile.slice(0, 512)
        : [],
      createdAt: new Date().toISOString(),
      createdBy: String(body.createdBy ?? 'Club Member').slice(0, 60),
    };

    const target = resolveInside(ROUTES_DIR, `${id}.json`);
    if (!target) {
      res.status(400).json({error: 'Invalid route path'});
      return;
    }

    fs.writeFileSync(target, JSON.stringify(route, null, 2), 'utf8');
    res.status(201).json(route);
  });

  app.get('/api/events', (req, res) => {
    const q = String(req.query.q ?? '')
      .trim()
      .toLowerCase();
    const region = String(req.query.region ?? 'all');
    const hasVideo = String(req.query.hasVideo ?? 'all');

    let events = readAllEvents();

    if (q) {
      events = events.filter(
        (ev) =>
          ev.title.toLowerCase().includes(q) ||
          ev.routeName.toLowerCase().includes(q) ||
          ev.region.toLowerCase().includes(q) ||
          ev.notes.toLowerCase().includes(q) ||
          ev.date.includes(q) ||
          (ev.recordedBy ?? '').toLowerCase().includes(q)
      );
    }

    if (region !== 'all') {
      events = events.filter((ev) => ev.region === region);
    }

    if (hasVideo === 'with-video') {
      events = events.filter((ev) => Boolean(ev.youtubeUrl));
    } else if (hasVideo === 'needs-video') {
      events = events.filter((ev) => !ev.youtubeUrl);
    }

    res.json(events);
  });

  app.get('/api/events/:id', (req, res) => {
    const id = req.params.id;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Invalid event ID'});
      return;
    }
    const target = resolveInside(EVENTS_DIR, `${id}.json`);
    if (!target || !fs.existsSync(target)) {
      res.status(404).json({error: 'Event not found'});
      return;
    }
    const data = fs.readFileSync(target, 'utf8');
    if (req.query.download === '1') {
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${id}.json"`
      );
    }
    res.setHeader('Content-Type', 'application/json');
    res.send(data);
  });

  app.post('/api/events', (req, res) => {
    const body = req.body as Partial<RideEvent>;
    const title = String(body.title ?? '').trim().slice(0, 120);
    const date = String(body.date ?? new Date().toISOString().slice(0, 10)).slice(
      0,
      10
    );

    if (!title) {
      res.status(400).json({error: 'Event title is required.'});
      return;
    }

    const safeSlug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    const id = `${date}-${safeSlug || 'ride'}-${Date.now().toString().slice(-4)}`;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Invalid event identifier'});
      return;
    }

    const distanceMi = Number(body.distanceMi ?? 0);
    const elevationGainFt = Math.round(Number(body.elevationGainFt ?? 0));
    const durationMin = Math.max(1, Math.round(Number(body.durationMin ?? 150)));
    const avgSpeedMph =
      body.avgSpeedMph && body.avgSpeedMph > 0
        ? Number(body.avgSpeedMph.toFixed(1))
        : Number((distanceMi / (durationMin / 60)).toFixed(1));

    const youtubeUrl =
      body.youtubeUrl && isValidYouTubeUrl(body.youtubeUrl)
        ? body.youtubeUrl
        : undefined;

    const event: RideEvent = {
      id,
      title,
      date,
      startTime: String(body.startTime ?? '07:30 AM').slice(0, 20),
      region: (body.region ?? 'Marin') as BayAreaRegion,
      routeId: String(body.routeId ?? 'custom-gps-track').slice(0, 80),
      routeName: String(body.routeName ?? title).slice(0, 100),
      distanceMi,
      elevationGainFt,
      durationMin,
      avgSpeedMph,
      riderCount: Math.max(1, Math.round(Number(body.riderCount ?? 1))),
      attendeeIds: Array.isArray(body.attendeeIds)
        ? body.attendeeIds.slice(0, 150)
        : [],
      topClimbers: Array.isArray(body.topClimbers)
        ? body.topClimbers.slice(0, 10)
        : [],
      notes: String(body.notes ?? '').slice(0, 500),
      youtubeUrl,
      youtubeVideoId: youtubeUrl ? extractYouTubeId(youtubeUrl) : undefined,
      youtubeTitle: body.youtubeTitle
        ? String(body.youtubeTitle).slice(0, 120)
        : undefined,
      path: Array.isArray(body.path) ? body.path.slice(0, 3000) : [],
      elevationProfile: Array.isArray(body.elevationProfile)
        ? body.elevationProfile.slice(0, 512)
        : [],
      coverImage:
        body.coverImage ?? '/src/assets/images/bay_area_hero_ride_1797142446172.jpg',
      status: body.status ?? 'completed',
      recordedBy: String(body.recordedBy ?? 'Club Member').slice(0, 60),
    };

    const target = resolveInside(EVENTS_DIR, `${id}.json`);
    if (!target) {
      res.status(400).json({error: 'Invalid event path'});
      return;
    }

    fs.writeFileSync(target, JSON.stringify(event, null, 2), 'utf8');

    // Update rider leaderboard stats if attendees or recordedBy match
    if (event.status === 'completed') {
      const riders = readAllRiders();
      const attendeeSet = new Set(event.attendeeIds);
      let updated = false;
      for (const r of riders) {
        if (
          attendeeSet.has(r.id) ||
          (event.recordedBy && r.name === event.recordedBy)
        ) {
          r.totalDistanceMi = Number(
            (r.totalDistanceMi + event.distanceMi).toFixed(1)
          );
          r.totalElevationFt = Math.round(
            r.totalElevationFt + event.elevationGainFt
          );
          r.ridesAttended += 1;
          r.saturdayStreak += 1;
          if (event.avgSpeedMph > r.bestAvgMph) {
            r.bestAvgMph = event.avgSpeedMph;
          }
          updated = true;
        }
      }
      if (updated) {
        writeRiders(riders);
      }
    }

    res.status(201).json(event);
  });

  app.post('/api/events/import', (req, res) => {
    const raw = req.body as Partial<RideEvent>;
    if (!raw || !raw.title || !raw.date) {
      res.status(400).json({error: 'Imported JSON must include title and date.'});
      return;
    }
    const cleanId =
      raw.id && isSafeId(raw.id)
        ? raw.id
        : `${String(raw.date).slice(0, 10)}-imported-${Date.now().toString().slice(-4)}`;

    const target = resolveInside(EVENTS_DIR, `${cleanId}.json`);
    if (!target) {
      res.status(400).json({error: 'Invalid event ID in imported JSON.'});
      return;
    }

    const youtubeUrl =
      raw.youtubeUrl && isValidYouTubeUrl(raw.youtubeUrl)
        ? raw.youtubeUrl
        : undefined;

    const importedEvent: RideEvent = {
      id: cleanId,
      title: String(raw.title).slice(0, 120),
      date: String(raw.date).slice(0, 10),
      startTime: String(raw.startTime ?? '07:30 AM').slice(0, 20),
      region: (raw.region ?? 'Marin') as BayAreaRegion,
      routeId: String(raw.routeId ?? 'imported-route').slice(0, 80),
      routeName: String(raw.routeName ?? raw.title).slice(0, 100),
      distanceMi: Number(raw.distanceMi ?? 25),
      elevationGainFt: Math.round(Number(raw.elevationGainFt ?? 1500)),
      durationMin: Math.round(Number(raw.durationMin ?? 150)),
      avgSpeedMph: Number(raw.avgSpeedMph ?? 15.0),
      riderCount: Math.round(Number(raw.riderCount ?? 1)),
      attendeeIds: Array.isArray(raw.attendeeIds) ? raw.attendeeIds.slice(0, 150) : [],
      topClimbers: Array.isArray(raw.topClimbers) ? raw.topClimbers.slice(0, 10) : [],
      notes: String(raw.notes ?? '').slice(0, 500),
      youtubeUrl,
      youtubeVideoId: youtubeUrl ? extractYouTubeId(youtubeUrl) : undefined,
      youtubeTitle: raw.youtubeTitle ? String(raw.youtubeTitle).slice(0, 120) : undefined,
      path: Array.isArray(raw.path) ? raw.path.slice(0, 3000) : [],
      elevationProfile: Array.isArray(raw.elevationProfile) ? raw.elevationProfile.slice(0, 512) : [],
      coverImage: '/src/assets/images/bay_area_hero_ride_1797142446172.jpg',
      status: raw.status === 'upcoming' ? 'upcoming' : 'completed',
      recordedBy: String(raw.recordedBy ?? 'Imported Trip JSON').slice(0, 60),
    };

    fs.writeFileSync(target, JSON.stringify(importedEvent, null, 2), 'utf8');
    res.status(201).json(importedEvent);
  });

  app.patch('/api/events/:id/video', (req, res) => {
    const id = req.params.id;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Invalid event ID'});
      return;
    }
    const target = resolveInside(EVENTS_DIR, `${id}.json`);
    if (!target || !fs.existsSync(target)) {
      res.status(404).json({error: 'Event not found'});
      return;
    }

    const {youtubeUrl, youtubeTitle} = req.body as {
      youtubeUrl?: string;
      youtubeTitle?: string;
    };

    if (!youtubeUrl || !isValidYouTubeUrl(youtubeUrl)) {
      res.status(400).json({
        error: 'Please provide a valid https://www.youtube.com or https://youtu.be URL.',
      });
      return;
    }

    const existing = JSON.parse(fs.readFileSync(target, 'utf8')) as RideEvent;
    const updated: RideEvent = {
      ...existing,
      youtubeUrl,
      youtubeVideoId: extractYouTubeId(youtubeUrl),
      youtubeTitle: youtubeTitle ? String(youtubeTitle).slice(0, 120) : existing.title,
    };

    fs.writeFileSync(target, JSON.stringify(updated, null, 2), 'utf8');
    res.json(updated);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT ?? 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bay Peloton server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
