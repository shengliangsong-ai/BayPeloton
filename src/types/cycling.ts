export type BayAreaRegion =
  | 'Marin'
  | 'Peninsula'
  | 'East Bay'
  | 'San Francisco'
  | 'South Bay';

export type PaceGroup =
  | 'A-Peloton (18+ mph)'
  | 'B-Tempo (15-17 mph)'
  | 'C-Social (12-14 mph)';

export interface LatLngPoint {
  lat: number;
  lng: number;
  elevationM?: number;
  timestamp?: number;
  speedMps?: number;
  accuracyM?: number;
}

export interface ElevationSample {
  distanceMi: number;
  elevationFt: number;
  lat: number;
  lng: number;
  gradePct?: number;
}

export interface RouteWaypoint {
  label: string;
  lat: number;
  lng: number;
}

export interface CyclingRoute {
  id: string;
  name: string;
  region: BayAreaRegion;
  meetupSpot: string;
  distanceMi: number;
  elevationGainFt: number;
  estimatedDurationMin: number;
  difficulty: 'Steady Tempo' | 'Climbing Loop' | 'Coastal Roll';
  description: string;
  coverImage?: string;
  waypoints: RouteWaypoint[];
  path: Array<{lat: number; lng: number}>;
  elevationProfile: ElevationSample[];
  createdAt: string;
  createdBy: string;
}

export interface EventTopClimber {
  riderId: string;
  name: string;
  elevationFt: number;
  avgMph: number;
}

export interface RideEvent {
  id: string;
  title: string;
  date: string;
  startTime: string;
  region: BayAreaRegion;
  routeId: string;
  routeName: string;
  distanceMi: number;
  elevationGainFt: number;
  durationMin: number;
  avgSpeedMph: number;
  riderCount: number;
  attendeeIds: string[];
  topClimbers: EventTopClimber[];
  notes: string;
  youtubeUrl?: string;
  youtubeVideoId?: string;
  youtubeTitle?: string;
  path: Array<{lat: number; lng: number}>;
  elevationProfile: ElevationSample[];
  coverImage?: string;
  status: 'upcoming' | 'completed';
  recordedBy?: string;
}

export interface RiderMember {
  id: string;
  name: string;
  initials: string;
  city: string;
  paceGroup: PaceGroup;
  bike: string;
  totalDistanceMi: number;
  totalElevationFt: number;
  ridesAttended: number;
  bestAvgMph: number;
  saturdayStreak: number;
  joinedYear: number;
}

export interface ClubSummary {
  totalClubDistanceMi: number;
  totalClubElevationFt: number;
  totalCompletedEvents: number;
  totalRiders: number;
  avgSaturdayDistanceMi: number;
  avgSaturdayElevationFt: number;
  recentWeeklyStats: Array<{
    date: string;
    label: string;
    distanceMi: number;
    elevationFt: number;
    riders: number;
  }>;
}
