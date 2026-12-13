import {
  ArrowRight,
  MapPin,
  Mountain,
  Play,
  Share2,
} from 'lucide-react';
import {useState} from 'react';
import type {ClubSummary, CyclingRoute, RideEvent, RiderMember} from '../types/cycling';
import {formatDuration} from '../services/geoUtils';
import {PWAInstallButton} from './PWAInstallButton';

interface DashboardViewProps {
  summary: ClubSummary | null;
  routes: CyclingRoute[];
  events: RideEvent[];
  topRiders: RiderMember[];
  linkedTeammatesCount?: number;
  onStartRide: (routeId?: string) => void;
  onOpenEvent: (event: RideEvent) => void;
  onNavigateTab: (tab: 'dashboard' | 'live' | 'events' | 'leaderboard' | 'team') => void;
  onShareRoute: (route: CyclingRoute) => void;
}

export function DashboardView({
  summary,
  routes,
  events,
  onStartRide,
  onOpenEvent,
  onNavigateTab,
  onShareRoute,
}: DashboardViewProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const upcomingEvent = events.find((e) => e.status === 'upcoming') ?? events[0];
  const recentCompleted = events.filter((e) => e.status === 'completed').slice(0, 4);
  const weekly = summary?.recentWeeklyStats ?? [];
  const maxWeeklyElev = Math.max(...weekly.map((w) => w.elevationFt), 3000);

  return (
    <div className="space-y-8">
      {/* Focused Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-900">
        {!heroImgFailed ? (
          <img
            src="/src/assets/images/bay_area_hero_ride_1797142446172.jpg"
            alt="Bay Area Saturday cycling peloton riding coastal hills overlooking the Golden Gate"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="h-[300px] sm:h-[340px] w-full object-cover object-center"
          />
        ) : (
          <div className="h-[300px] sm:h-[340px] w-full bg-gradient-to-br from-slate-900 via-slate-800 to-amber-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/15" />

        <div className="absolute inset-0 flex flex-col justify-end p-5 sm:p-8 lg:p-10">
          <div className="max-w-2xl">
            <p className="text-xs sm:text-sm font-medium text-amber-400">
              San Francisco Bay Area · Every Saturday · 25–30 Miles
            </p>
            <h1 className="mt-1.5 text-2xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
              Saturday Morning Peloton &amp; Elevation Log
            </h1>
            <p className="mt-2 text-sm text-slate-200 max-w-xl">
              Live iPhone GPS &amp; elevation tracking, shared Bay Area routes, and YouTube ride recaps.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onStartRide(upcomingEvent?.routeId)}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-5 py-3 text-sm font-semibold text-white hover:bg-amber-500 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
              >
                <Play className="w-4 h-4 fill-current" />
                Start Saturday Ride
              </button>

              <PWAInstallButton />
            </div>
          </div>
        </div>
      </section>

      {/* Unified Club Totals Strip */}
      <section
        aria-label="Club totals summary"
        className="rounded-xl border border-slate-200 bg-white grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200"
      >
        <div className="p-5">
          <p className="text-xs text-slate-500">Total Distance</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {summary ? `${summary.totalClubDistanceMi.toLocaleString()} mi` : '—'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Avg {summary?.avgSaturdayDistanceMi ?? 27.2} mi / ride
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500">Total Elevation Gain</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-amber-700 font-mono tabular-nums">
            {summary ? `+${summary.totalClubElevationFt.toLocaleString()} ft` : '—'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Avg +{summary?.avgSaturdayElevationFt.toLocaleString() ?? '2,150'} ft / ride
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500">Club Roster</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {summary ? `${summary.totalRiders} Riders` : '100 Riders'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            <button
              type="button"
              onClick={() => onNavigateTab('leaderboard')}
              className="hover:underline text-slate-600"
            >
              View leaderboard →
            </button>
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500">Saturdays Logged</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {summary ? `${summary.totalCompletedEvents} Rides` : '—'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">2.5 – 3.0 hr loops</p>
        </div>
      </section>

      {/* Weekly Climbing + Next Saturday Ride */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Recent Saturday Climbing
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Elevation gain (ft) across last {weekly.length} rides
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('events')}
              className="text-xs font-semibold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1 whitespace-nowrap min-h-[36px]"
            >
              All events
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-6 grid grid-cols-4 sm:grid-cols-8 gap-3 items-end h-40 pt-2">
            {weekly.map((w) => {
              const heightPct = Math.max(
                18,
                Math.round((w.elevationFt / maxWeeklyElev) * 100)
              );
              return (
                <div key={w.date} className="flex flex-col items-center h-full justify-end">
                  <span className="text-[11px] font-mono text-slate-600 tabular-nums mb-1">
                    +{w.elevationFt}
                  </span>
                  <div className="w-full max-w-[36px] flex-1 flex items-end">
                    <div
                      className="w-full rounded-t-md bg-amber-600/85 hover:bg-amber-600 transition-colors"
                      style={{height: `${heightPct}%`}}
                      title={`${w.date}: ${w.distanceMi} mi · +${w.elevationFt} ft`}
                    />
                  </div>
                  <span className="mt-2 text-[11px] font-mono text-slate-500 tabular-nums">
                    {w.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {upcomingEvent && (
          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-semibold text-amber-700">
                  {upcomingEvent.status === 'upcoming' ? 'Next Saturday' : 'Latest Ride'}
                </span>
                <span className="font-mono tabular-nums">
                  {upcomingEvent.date} · {upcomingEvent.startTime}
                </span>
              </div>
              <h2 className="mt-2 text-lg font-semibold text-slate-900">
                {upcomingEvent.routeName}
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 line-clamp-2">
                {upcomingEvent.notes}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-700 font-mono tabular-nums">
                <span>{upcomingEvent.distanceMi} mi</span>
                <span aria-hidden="true">·</span>
                <span>+{upcomingEvent.elevationGainFt.toLocaleString()} ft</span>
                <span aria-hidden="true">·</span>
                <span>{formatDuration(upcomingEvent.durationMin)}</span>
                <span aria-hidden="true">·</span>
                <span>{upcomingEvent.riderCount} riders</span>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => onStartRide(upcomingEvent.routeId)}
                className="flex-1 min-h-[42px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Open Live Route
              </button>
              <button
                type="button"
                onClick={() => onOpenEvent(upcomingEvent)}
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                Details
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Featured Bay Area Routes (Top 3) */}
      <section>
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Featured Bay Area Routes
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab('live')}
            className="text-xs font-semibold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1 min-h-[36px]"
          >
            All {routes.length} routes
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {routes.slice(0, 3).map((route) => (
            <article
              key={route.id}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="h-36 w-full bg-slate-200 overflow-hidden">
                  {route.coverImage ? (
                    <img
                      src={route.coverImage}
                      alt={route.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full bg-slate-800 flex items-center justify-center">
                      <Mountain className="w-7 h-7 text-amber-400" />
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <p className="text-xs text-slate-500">
                    {route.region} · {route.meetupSpot}
                  </p>
                  <h3 className="mt-1 text-base font-semibold text-slate-900">
                    {route.name}
                  </h3>
                  <p className="mt-2 text-xs font-mono font-semibold text-slate-700 tabular-nums">
                    {route.distanceMi} mi · +{route.elevationGainFt.toLocaleString()} ft ·{' '}
                    {formatDuration(route.estimatedDurationMin)}
                  </p>
                </div>
              </div>

              <div className="px-4 pb-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onStartRide(route.id)}
                  className="flex-1 min-h-[38px] rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Ride
                </button>
                <button
                  type="button"
                  onClick={() => onShareRoute(route)}
                  className="min-h-[38px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center justify-center gap-1.5"
                  aria-label={`Share ${route.name}`}
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Share
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Recent Saturday Events & Videos (Compact Hairline List) */}
      <section>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-lg font-semibold text-slate-900">
            Recent Rides &amp; YouTube Recaps
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab('events')}
            className="text-xs font-semibold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1 min-h-[36px]"
          >
            Search history
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
          {recentCompleted.map((ev) => (
            <div
              key={ev.id}
              className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {ev.date} · {ev.region} · {ev.distanceMi} mi · +{ev.elevationGainFt.toLocaleString()} ft
                </p>
                <h3 className="mt-0.5 text-sm sm:text-base font-semibold text-slate-900 truncate">
                  {ev.routeName}
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {ev.youtubeUrl && (
                  <a
                    href={ev.youtubeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors min-h-[36px]"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    YouTube
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onOpenEvent(ev)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors min-h-[36px]"
                >
                  {ev.youtubeUrl ? 'Recap' : 'Create Video'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
