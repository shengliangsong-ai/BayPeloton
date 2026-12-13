import {
  ArrowRight,
  Calendar,
  MapPin,
  Mountain,
  Play,
  Share2,
  Trophy,
  Users,
} from 'lucide-react';
import {useState} from 'react';
import type {ClubSummary, CyclingRoute, RideEvent, RiderMember} from '../types/cycling';
import {formatDuration} from '../services/geoUtils';
import {OfflinePrepButton, PWAInstallButton} from './PWAInstallButton';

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
  topRiders,
  linkedTeammatesCount = 0,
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
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-900">
        {!heroImgFailed ? (
          <img
            src="/src/assets/images/bay_area_hero_ride_1797142446172.jpg"
            alt="Bay Area Saturday cycling peloton riding coastal hills overlooking the Golden Gate"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="h-[340px] sm:h-[380px] lg:h-[420px] w-full object-cover object-center"
          />
        ) : (
          <div className="h-[340px] sm:h-[380px] lg:h-[420px] w-full bg-gradient-to-br from-slate-900 via-slate-800 to-amber-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/15" />

        <div className="absolute inset-0 flex flex-col justify-end p-5 sm:p-8 lg:p-10">
          <div className="max-w-2xl">
            <p className="text-xs sm:text-sm font-medium text-amber-400 tracking-wide">
              San Francisco Bay Area · Every Saturday · 7:30 AM Rollout · 25–30 Miles
            </p>
            <h1 className="mt-2 text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white [text-wrap:balance]">
              Saturday Morning Peloton &amp; Elevation Log
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-200 max-w-xl leading-relaxed">
              Track live iPhone GPS &amp; Google Maps elevation profiles across Marin, Skyline, and East Bay climbs, share club routes, and publish Saturday ride recap videos to YouTube.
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

              <OfflinePrepButton variant="dark-hero" />

              <button
                type="button"
                onClick={() => onNavigateTab('team')}
                className="inline-flex items-center gap-2 rounded-lg border border-white/30 bg-white/10 backdrop-blur-sm px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <Users className="w-4 h-4 text-amber-400" />
                Team Apps ({linkedTeammatesCount + 1})
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column Club Totals KPI Strip */}
      <section aria-label="Club totals summary" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Club Distance</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {summary ? `${summary.totalClubDistanceMi.toLocaleString()} mi` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Avg {summary?.avgSaturdayDistanceMi ?? 27.2} mi / Saturday
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Elevation Gain</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {summary ? `+${summary.totalClubElevationFt.toLocaleString()} ft` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Avg +{summary?.avgSaturdayElevationFt.toLocaleString() ?? '2,150'} ft / ride
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Active Group Roster</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {summary ? `${summary.totalRiders} Riders` : '100 Riders'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            A · B · C Saturday pace groups
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Saturday Trips Logged</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {summary ? `${summary.totalCompletedEvents} Rides` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            2.5 – 3.0 hr Bay Area loops
          </p>
        </div>
      </section>

      {/* Two-Column Analytics + Next Saturday Meetup */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Weekly Distance & Elevation Gain Trend */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Recent Saturday Distance &amp; Climbing
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Last {weekly.length} completed club rides · Bar height shows elevation gain (ft)
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('events')}
                className="text-xs font-semibold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0 min-h-[40px]"
              >
                Search all events
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="mt-6 grid grid-cols-4 sm:grid-cols-8 gap-3 items-end h-44 pt-4">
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
                    <div className="w-full max-w-[38px] flex-1 flex items-end">
                      <div
                        className="w-full rounded-t-md bg-amber-600/85 hover:bg-amber-600 transition-colors"
                        style={{height: `${heightPct}%`}}
                        title={`${w.date}: ${w.distanceMi} mi · +${w.elevationFt} ft · ${w.riders} riders`}
                      />
                    </div>
                    <span className="mt-2 text-[11px] font-mono text-slate-500 tabular-nums">
                      {w.label}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                      {w.distanceMi}m
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Next Saturday Meetup + Top 3 Standings Preview */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          {upcomingEvent && (
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-semibold text-amber-700">
                  {upcomingEvent.status === 'upcoming' ? 'Next Saturday Meetup' : 'Featured Saturday Ride'}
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

              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 font-mono tabular-nums">
                <span>{upcomingEvent.distanceMi} mi</span>
                <span aria-hidden="true">·</span>
                <span>+{upcomingEvent.elevationGainFt.toLocaleString()} ft</span>
                <span aria-hidden="true">·</span>
                <span>{formatDuration(upcomingEvent.durationMin)}</span>
                <span aria-hidden="true">·</span>
                <span>{upcomingEvent.riderCount} RSVP</span>
              </div>

              <div className="mt-4 flex items-center gap-2">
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

          {/* Top 3 Leaderboard Snapshot */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-600" />
                Season Distance Leaders
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('leaderboard')}
                className="text-xs font-semibold text-amber-700 hover:text-amber-800 whitespace-nowrap"
              >
                All 100 Riders
              </button>
            </div>
            <div className="mt-3 divide-y divide-slate-100">
              {topRiders.slice(0, 3).map((rider, idx) => (
                <div
                  key={rider.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 text-xs font-mono font-semibold text-amber-700 tabular-nums">
                      0{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{rider.name}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {rider.city} · {rider.ridesAttended} rides
                      </p>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <p className="text-sm font-semibold text-slate-900">
                      {rider.totalDistanceMi.toLocaleString()} mi
                    </p>
                    <p className="text-xs text-slate-500">
                      +{rider.totalElevationFt.toLocaleString()} ft
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Shared Bay Area Routes Gallery */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              Bay Area Shared Saturday Routes
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              25–30 mile loops with pre-computed Google Maps elevation profiles · Tap to ride or share
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('live')}
            className="text-xs font-semibold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1 min-h-[40px]"
          >
            Create custom route
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {routes.slice(0, 6).map((route) => (
            <article
              key={route.id}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="relative h-40 w-full bg-slate-200 overflow-hidden">
                  {route.coverImage ? (
                    <img
                      src={route.coverImage}
                      alt={route.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full bg-gradient-to-br from-slate-800 to-slate-700 flex items-center justify-center">
                      <Mountain className="w-8 h-8 text-amber-400" />
                    </div>
                  )}
                </div>
                <div className="p-5">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>{route.region}</span>
                    <span aria-hidden="true">·</span>
                    <span>{route.difficulty}</span>
                    <span aria-hidden="true">·</span>
                    <span>{route.meetupSpot}</span>
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold text-slate-900">
                    {route.name}
                  </h3>
                  <p className="mt-1.5 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                    {route.description}
                  </p>
                  <div className="mt-3 flex items-center gap-3 text-xs font-mono font-semibold text-slate-800 tabular-nums">
                    <span>{route.distanceMi} mi</span>
                    <span aria-hidden="true">·</span>
                    <span>+{route.elevationGainFt.toLocaleString()} ft</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(route.estimatedDurationMin)}</span>
                  </div>
                </div>
              </div>

              <div className="px-5 pb-5 pt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onStartRide(route.id)}
                  className="flex-1 min-h-[40px] rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Track on Map
                </button>
                <button
                  type="button"
                  onClick={() => onShareRoute(route)}
                  className="min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center justify-center gap-1.5"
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

      {/* Recent Saturday Recaps */}
      <section>
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="text-xl font-semibold text-slate-900">
            Recent Saturday Events &amp; Videos
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab('events')}
            className="text-xs font-semibold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1 min-h-[40px]"
          >
            View full archive
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {recentCompleted.map((ev) => (
            <div
              key={ev.id}
              className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {ev.date} · {ev.region}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Users className="w-3.5 h-3.5 text-slate-400" />
                    {ev.riderCount} riders
                  </span>
                </div>
                <h3 className="mt-1.5 text-base font-semibold text-slate-900">
                  {ev.routeName}
                </h3>
                <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                  {ev.notes}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <div className="text-xs font-mono font-semibold text-slate-800 tabular-nums">
                  {ev.distanceMi} mi · +{ev.elevationGainFt.toLocaleString()} ft · {ev.avgSpeedMph} mph
                </div>

                <div className="flex items-center gap-2">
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
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
