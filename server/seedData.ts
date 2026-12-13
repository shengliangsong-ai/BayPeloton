import type {
  BayAreaRegion,
  CyclingRoute,
  ElevationSample,
  PaceGroup,
  RideEvent,
  RiderMember,
} from '../src/types/cycling';

function interpolatePath(
  anchors: Array<{lat: number; lng: number; elevFt: number}>,
  totalDistanceMi: number,
  stepsPerSeg = 12
): {
  path: Array<{lat: number; lng: number}>;
  elevationProfile: ElevationSample[];
} {
  const path: Array<{lat: number; lng: number}> = [];
  const rawSamples: Array<{lat: number; lng: number; elevFt: number}> = [];

  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    for (let s = 0; s < stepsPerSeg; s++) {
      const t = s / stepsPerSeg;
      const lat = a.lat + (b.lat - a.lat) * t;
      const lng = a.lng + (b.lng - a.lng) * t;
      // Smooth sine interpolation for natural road elevation
      const ease = (1 - Math.cos(t * Math.PI)) / 2;
      const elevFt = Math.round(a.elevFt + (b.elevFt - a.elevFt) * ease);
      path.push({lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6))});
      rawSamples.push({lat, lng, elevFt});
    }
  }
  const last = anchors[anchors.length - 1];
  path.push({lat: Number(last.lat.toFixed(6)), lng: Number(last.lng.toFixed(6))});
  rawSamples.push(last);

  const totalPts = rawSamples.length;
  const elevationProfile: ElevationSample[] = rawSamples.map((pt, idx) => {
    const distanceMi = Number(
      ((idx / Math.max(1, totalPts - 1)) * totalDistanceMi).toFixed(2)
    );
    const prev = rawSamples[Math.max(0, idx - 1)];
    const segDistFt = Math.max(
      120,
      (totalDistanceMi / Math.max(1, totalPts - 1)) * 5280
    );
    const gradePct =
      idx === 0
        ? 0
        : Number((((pt.elevFt - prev.elevFt) / segDistFt) * 100).toFixed(1));
    return {
      distanceMi,
      elevationFt: pt.elevFt,
      lat: Number(pt.lat.toFixed(6)),
      lng: Number(pt.lng.toFixed(6)),
      gradePct,
    };
  });

  return {path, elevationProfile};
}

export function buildSeedRoutes(): CyclingRoute[] {
  const marinData = interpolatePath(
    [
      {lat: 37.8591, lng: -122.4853, elevFt: 18}, // Sausalito Ferry
      {lat: 37.8324, lng: -122.4801, elevFt: 245}, // Alexander Ave Climb
      {lat: 37.8266, lng: -122.4995, elevFt: 920}, // Hawk Hill Summit
      {lat: 37.8318, lng: -122.5364, elevFt: 45}, // Rodeo Beach
      {lat: 37.8476, lng: -122.5178, elevFt: 410}, // Bunker Rd / Tunnel
      {lat: 37.8781, lng: -122.5284, elevFt: 190}, // Tennessee Valley Jct
      {lat: 37.9061, lng: -122.5449, elevFt: 85}, // Mill Valley Coffee Stop
      {lat: 37.8591, lng: -122.4853, elevFt: 18}, // Return Sausalito
    ],
    27.4,
    14
  );

  const skylineData = interpolatePath(
    [
      {lat: 37.4299, lng: -122.2539, elevFt: 380}, // Woodside Town Center
      {lat: 37.4021, lng: -122.2654, elevFt: 810}, // Old La Honda Rd lower
      {lat: 37.3818, lng: -122.2869, elevFt: 1740}, // Skyline Blvd & OLH Top
      {lat: 37.4192, lng: -122.3092, elevFt: 1995}, // Skeggs Point Lookout
      {lat: 37.4414, lng: -122.3177, elevFt: 1620}, // Kings Mountain Summit
      {lat: 37.4418, lng: -122.2886, elevFt: 960}, // Huddart Park Descent
      {lat: 37.4299, lng: -122.2539, elevFt: 380}, // Woodside Return
    ],
    28.8,
    15
  );

  const crystalData = interpolatePath(
    [
      {lat: 37.5779, lng: -122.3481, elevFt: 35}, // Burlingame Caltrain
      {lat: 37.5542, lng: -122.3621, elevFt: 290}, // Hillsborough Crest
      {lat: 37.5295, lng: -122.3612, elevFt: 340}, // Crystal Springs Dam
      {lat: 37.5521, lng: -122.3887, elevFt: 465}, // Sawyer Camp Trail North
      {lat: 37.5906, lng: -122.4119, elevFt: 510}, // San Andreas Trail
      {lat: 37.5899, lng: -122.3712, elevFt: 195}, // Millbrae Ridge
      {lat: 37.5779, lng: -122.3481, elevFt: 35}, // Return Burlingame
    ],
    26.2,
    14
  );

  const eastBayData = interpolatePath(
    [
      {lat: 37.8444, lng: -122.2519, elevFt: 210}, // Rockridge BART
      {lat: 37.8551, lng: -122.2268, elevFt: 890}, // Tunnel Road Climb
      {lat: 37.8719, lng: -122.2225, elevFt: 1580}, // Grizzly Peak Overlook
      {lat: 37.8957, lng: -122.2448, elevFt: 1320}, // Tilden / Wildcat Canyon
      {lat: 37.8824, lng: -122.2647, elevFt: 590}, // Spruce St Descent
      {lat: 37.8444, lng: -122.2519, elevFt: 210}, // Rockridge Finish
    ],
    25.6,
    15
  );

  const tiburonData = interpolatePath(
    [
      {lat: 37.8045, lng: -122.4648, elevFt: 14}, // Crissy Field East Beach
      {lat: 37.8199, lng: -122.4783, elevFt: 220}, // Golden Gate Bridge Span
      {lat: 37.8591, lng: -122.4853, elevFt: 20}, // Sausalito Waterfront
      {lat: 37.8878, lng: -122.4799, elevFt: 95}, // Strawberry Point
      {lat: 37.8736, lng: -122.4567, elevFt: 35}, // Tiburon Main St
      {lat: 37.9089, lng: -122.4664, elevFt: 260}, // Paradise Drive Ridge
      {lat: 37.9261, lng: -122.5072, elevFt: 45}, // Corte Madera Creek
      {lat: 37.8591, lng: -122.4853, elevFt: 20}, // Return Sausalito
    ],
    29.4,
    13
  );

  const diabloFoothillsData = interpolatePath(
    [
      {lat: 37.9019, lng: -122.0618, elevFt: 145}, // Walnut Creek Civic Park
      {lat: 37.8682, lng: -122.0365, elevFt: 310}, // Alamo Iron Horse Trail
      {lat: 37.8216, lng: -121.9999, elevFt: 375}, // Danville Plaza
      {lat: 37.8469, lng: -121.9571, elevFt: 940}, // Diablo Gate Rd Base
      {lat: 37.8825, lng: -121.9781, elevFt: 620}, // North Gate Foothills
      {lat: 37.9019, lng: -122.0618, elevFt: 145}, // Return Walnut Creek
    ],
    26.9,
    14
  );

  return [
    {
      id: 'marin-headlands-hawk-hill',
      name: 'Marin Headlands & Hawk Hill Loop',
      region: 'Marin',
      meetupSpot: 'Sausalito Ferry Landing',
      distanceMi: 27.4,
      elevationGainFt: 2420,
      estimatedDurationMin: 162,
      difficulty: 'Climbing Loop',
      description:
        'Classic Saturday morning coastal climb up Conzelman Road to Hawk Hill with Golden Gate overlooks, dropping to Rodeo Beach and returning through Mill Valley.',
      coverImage: '/src/assets/images/route_marin_headlands_1797142446048.jpg',
      waypoints: [
        {label: 'Sausalito Ferry Start', lat: 37.8591, lng: -122.4853},
        {label: 'Hawk Hill Summit', lat: 37.8266, lng: -122.4995},
        {label: 'Rodeo Beach Turnaround', lat: 37.8318, lng: -122.5364},
        {label: 'Mill Valley Depot', lat: 37.9061, lng: -122.5449},
      ],
      path: marinData.path,
      elevationProfile: marinData.elevationProfile,
      createdAt: '2026-09-01T15:00:00Z',
      createdBy: 'Marcus Chen',
    },
    {
      id: 'skyline-kings-redwood-loop',
      name: 'Skyline & Kings Mountain Redwoods',
      region: 'Peninsula',
      meetupSpot: 'Woodside Town Bakery',
      distanceMi: 28.8,
      elevationGainFt: 2890,
      estimatedDurationMin: 174,
      difficulty: 'Climbing Loop',
      description:
        'Shaded redwood ascent up Old La Honda to Skyline Boulevard, rolling past Skeggs Point before a sweeping descent down Kings Mountain into Woodside.',
      coverImage: '/src/assets/images/route_skyline_redwoods_1797142448184.jpg',
      waypoints: [
        {label: 'Woodside Start', lat: 37.4299, lng: -122.2539},
        {label: 'OLH / Skyline Top', lat: 37.3818, lng: -122.2869},
        {label: 'Skeggs Point', lat: 37.4192, lng: -122.3092},
        {label: 'Kings Mountain Top', lat: 37.4414, lng: -122.3177},
      ],
      path: skylineData.path,
      elevationProfile: skylineData.elevationProfile,
      createdAt: '2026-09-08T15:00:00Z',
      createdBy: 'Elena Alvarez',
    },
    {
      id: 'crystal-springs-sawyer-camp',
      name: 'Crystal Springs & Sawyer Camp Trail',
      region: 'Peninsula',
      meetupSpot: 'Burlingame Caltrain Plaza',
      distanceMi: 26.2,
      elevationGainFt: 1480,
      estimatedDurationMin: 148,
      difficulty: 'Steady Tempo',
      description:
        'Fast Saturday peloton loop climbing Hillsborough into Crystal Springs Reservoir, gliding along the car-free Sawyer Camp and San Andreas paved trails.',
      coverImage: '/src/assets/images/bay_area_hero_ride_1797142446172.jpg',
      waypoints: [
        {label: 'Burlingame Plaza', lat: 37.5779, lng: -122.3481},
        {label: 'Crystal Springs Dam', lat: 37.5295, lng: -122.3612},
        {label: 'Sawyer Camp Trail', lat: 37.5521, lng: -122.3887},
        {label: 'San Andreas Overlook', lat: 37.5906, lng: -122.4119},
      ],
      path: crystalData.path,
      elevationProfile: crystalData.elevationProfile,
      createdAt: '2026-09-15T15:00:00Z',
      createdBy: 'Devon Brooks',
    },
    {
      id: 'east-bay-tunnel-grizzly',
      name: 'Tunnel Road & Grizzly Peak Ridge',
      region: 'East Bay',
      meetupSpot: 'Rockridge BART Station',
      distanceMi: 25.6,
      elevationGainFt: 2640,
      estimatedDurationMin: 165,
      difficulty: 'Climbing Loop',
      description:
        'Iconic East Bay ridge ride ascending Tunnel Road to Grizzly Peak Boulevard with panoramic views across the Bay and Golden Gate, looping via Wildcat Canyon.',
      coverImage: '/src/assets/images/route_marin_headlands_1797142446048.jpg',
      waypoints: [
        {label: 'Rockridge Start', lat: 37.8444, lng: -122.2519},
        {label: 'Tunnel Rd Climb', lat: 37.8551, lng: -122.2268},
        {label: 'Grizzly Peak Lookout', lat: 37.8719, lng: -122.2225},
        {label: 'Wildcat Canyon', lat: 37.8957, lng: -122.2448},
      ],
      path: eastBayData.path,
      elevationProfile: eastBayData.elevationProfile,
      createdAt: '2026-09-22T15:00:00Z',
      createdBy: 'Priya Patel',
    },
    {
      id: 'tiburon-paradise-bridge',
      name: 'Golden Gate & Tiburon Paradise Loop',
      region: 'San Francisco',
      meetupSpot: 'Crissy Field Warming Hut',
      distanceMi: 29.4,
      elevationGainFt: 1690,
      estimatedDurationMin: 158,
      difficulty: 'Coastal Roll',
      description:
        'Cross the Golden Gate Bridge at sunrise, spin along the Sausalito waterfront and rolling Paradise Drive shoreline with espresso in Tiburon.',
      coverImage: '/src/assets/images/bay_area_hero_ride_1797142446172.jpg',
      waypoints: [
        {label: 'Crissy Field Start', lat: 37.8045, lng: -122.4648},
        {label: 'Golden Gate Midspan', lat: 37.8199, lng: -122.4783},
        {label: 'Tiburon Main St', lat: 37.8736, lng: -122.4567},
        {label: 'Paradise Dr Crest', lat: 37.9089, lng: -122.4664},
      ],
      path: tiburonData.path,
      elevationProfile: tiburonData.elevationProfile,
      createdAt: '2026-10-01T15:00:00Z',
      createdBy: 'Liam OConnor',
    },
    {
      id: 'diablo-foothills-rolling',
      name: 'Diablo Foothills & North Gate Loop',
      region: 'East Bay',
      meetupSpot: 'Walnut Creek Civic Park',
      distanceMi: 26.9,
      elevationGainFt: 1910,
      estimatedDurationMin: 154,
      difficulty: 'Steady Tempo',
      description:
        'Sun-drenched Diablo Valley Saturday spin through Alamo and Danville before climbing the lower South Gate and North Gate foothills.',
      coverImage: '/src/assets/images/route_skyline_redwoods_1797142448184.jpg',
      waypoints: [
        {label: 'Walnut Creek Civic', lat: 37.9019, lng: -122.0618},
        {label: 'Danville Plaza', lat: 37.8216, lng: -121.9999},
        {label: 'Diablo South Gate', lat: 37.8469, lng: -121.9571},
        {label: 'North Gate Foothills', lat: 37.8825, lng: -121.9781},
      ],
      path: diabloFoothillsData.path,
      elevationProfile: diabloFoothillsData.elevationProfile,
      createdAt: '2026-10-08T15:00:00Z',
      createdBy: 'Hannah Kim',
    },
  ];
}

const FIRST_NAMES = [
  'Marcus', 'Elena', 'Devon', 'Priya', 'Liam', 'Hannah', 'Carlos', 'Maya', 'Noah', 'Chloe',
  'Ethan', 'Sofia', 'Lucas', 'Aria', 'Jordan', 'Nadia', 'Kenji', 'Claire', 'Mateo', 'Zoe',
  'Ryan', 'Isabella', 'Tyler', 'Sienna', 'Gabriel', 'Tessa', 'Owen', 'Camila', 'Dylan', 'Leah',
  'Victor', 'Rachel', 'Austin', 'Keiko', 'Caleb', 'Monica', 'Andre', 'Lauren', 'Julian', 'Mei',
  'Sam', 'Olivia', 'Evan', 'Naomi', 'Derek', 'Audrey', 'Trevor', 'Gemma', 'Grant', 'Ananya',
];

const LAST_NAMES = [
  'Chen', 'Alvarez', 'Brooks', 'Patel', 'OConnor', 'Kim', 'Mendoza', 'Lin', 'Foster', 'Nguyen',
  'Sato', 'Moreau', 'Rossi', 'Kowalski', 'Bennett', 'Takahashi', 'Vargas', 'Sullivan', 'Gupta', 'Park',
  'Miller', 'Torres', 'Yamamoto', 'Hayes', 'Rivera', 'Wallace', 'Cho', 'Diaz', 'Mercer', 'Shah',
  'Jensen', 'Cruz', 'Tanaka', 'Coleman', 'Reyes', 'Bauer', 'Ito', 'Gomez', 'Reed', 'Wu',
  'Castillo', 'Warren', 'Nakamura', 'Price', 'Morales', 'Hart', 'Kulkarni', 'Silva', 'Webb', 'Zhao',
];

const BAY_CITIES = [
  'San Francisco', 'Mill Valley', 'Palo Alto', 'Berkeley', 'Sausalito',
  'Burlingame', 'Walnut Creek', 'Oakland', 'Menlo Park', 'Redwood City',
  'San Mateo', 'Cupertino', 'Mountain View', 'Larkspur', 'Lafayette',
];

const BIKES = [
  'Specialized Tarmac SL8', 'Cervélo Caledonia-5', 'Trek Domane SLR', 'Canyon Ultimate CF',
  'Cannondale SuperSix EVO', 'Pinarello Dogma F', 'Giant Defy Advanced', 'BMC Roadmachine',
  'Santa Cruz Stigmata', 'Factor Ostro VAM',
];

const PACE_GROUPS: PaceGroup[] = [
  'A-Peloton (18+ mph)',
  'B-Tempo (15-17 mph)',
  'C-Social (12-14 mph)',
];

export function buildSeedRiders(): RiderMember[] {
  const riders: RiderMember[] = [];
  for (let i = 0; i < 100; i++) {
    const first = FIRST_NAMES[i % FIRST_NAMES.length];
    const last = LAST_NAMES[(i * 7 + Math.floor(i / 50) * 13) % LAST_NAMES.length];
    const name = `${first} ${last}`;
    const initials = `${first[0]}${last[0]}`;
    const tierIdx = i % 10 < 3 ? 0 : i % 10 < 7 ? 1 : 2;
    const paceGroup = PACE_GROUPS[tierIdx];

    // Deterministic varied season totals across 100 riders
    const ridesAttended = Math.max(4, 24 - Math.floor((i * 19) / 100) + ((i * 3) % 5));
    const avgMiPerRide = 26.1 + ((i * 7) % 36) / 10;
    const avgElevPerRide = 1650 + ((i * 173) % 1250);
    const totalDistanceMi = Number((ridesAttended * avgMiPerRide).toFixed(1));
    const totalElevationFt = Math.round(ridesAttended * avgElevPerRide);
    const bestAvgMph = Number(
      (tierIdx === 0 ? 18.2 + (i % 9) * 0.3 : tierIdx === 1 ? 15.4 + (i % 8) * 0.25 : 12.8 + (i % 7) * 0.2).toFixed(1)
    );
    const saturdayStreak = Math.max(1, (ridesAttended % 11) + 1);

    riders.push({
      id: `rider-${String(i + 1).padStart(3, '0')}`,
      name,
      initials,
      city: BAY_CITIES[i % BAY_CITIES.length],
      paceGroup,
      bike: BIKES[i % BIKES.length],
      totalDistanceMi,
      totalElevationFt,
      ridesAttended,
      bestAvgMph,
      saturdayStreak,
      joinedYear: 2022 + (i % 5),
    });
  }
  return riders;
}

export function buildSeedEvents(routes: CyclingRoute[], riders: RiderMember[]): RideEvent[] {
  const saturdays = [
    {date: '2026-12-19', status: 'upcoming' as const, routeIdx: 0, count: 64, notes: 'Upcoming Saturday peloton! Meet at 7:30 AM sharp by Sausalito Ferry Pier. Coffee stop in Mill Valley.'},
    {date: '2026-12-12', status: 'completed' as const, routeIdx: 1, count: 78, notes: 'Crisp winter redwood morning on Old La Honda. Zero fog on Skyline and fast paceline on Kings Mountain.'},
    {date: '2026-12-05', status: 'completed' as const, routeIdx: 0, count: 84, notes: 'Golden Gate morning inversion layer at Hawk Hill! 84 riders rolled out across A, B, and C pace groups.'},
    {date: '2026-11-28', status: 'completed' as const, routeIdx: 4, count: 91, notes: 'Post-Thanksgiving burn across Golden Gate Bridge and Paradise Drive. Espresso stop in Tiburon.'},
    {date: '2026-11-21', status: 'completed' as const, routeIdx: 3, count: 73, notes: 'Clear visibility across the entire Bay from Grizzly Peak Boulevard after Friday rain.'},
    {date: '2026-11-14', status: 'completed' as const, routeIdx: 2, count: 88, notes: 'Smooth tempo morning on Sawyer Camp and Crystal Springs Dam with strong B-group rotation.'},
    {date: '2026-11-07', status: 'completed' as const, routeIdx: 5, count: 69, notes: 'Warm East Bay morning spin through Alamo and Diablo North Gate foothills.'},
    {date: '2026-10-31', status: 'completed' as const, routeIdx: 0, count: 82, notes: 'Halloween coastal loop over Conzelman Road before dropping down to Rodeo Beach.'},
    {date: '2026-10-24', status: 'completed' as const, routeIdx: 1, count: 76, notes: 'Redwood canopy climb up Old La Honda and Skeggs Point overlook.'},
    {date: '2026-10-17', status: 'completed' as const, routeIdx: 4, count: 94, notes: 'Peak October turnout with 94 riders rolling through Crissy Field and Tiburon.'},
    {date: '2026-10-10', status: 'completed' as const, routeIdx: 3, count: 71, notes: 'Steep Tunnel Road intervals followed by Wildcat Canyon descent.'},
    {date: '2026-10-03', status: 'completed' as const, routeIdx: 2, count: 85, notes: 'Brisk morning roll past Crystal Springs Reservoir and Hillsborough.'},
  ];

  return saturdays.map((sat, idx) => {
    const route = routes[sat.routeIdx];
    const attendees = riders.slice(0, sat.count).map((r) => r.id);
    const topClimbers = riders.slice(idx % 5, (idx % 5) + 3).map((r, cIdx) => ({
      riderId: r.id,
      name: r.name,
      elevationFt: route.elevationGainFt + cIdx * 35,
      avgMph: Number((17.8 - cIdx * 0.6).toFixed(1)),
    }));

    const distJitter = idx === 0 ? 0 : ((idx % 3) - 1) * 0.3;
    const distanceMi = Number((route.distanceMi + distJitter).toFixed(1));
    const durationMin = route.estimatedDurationMin + (idx % 4) * 3 - 4;
    const avgSpeedMph = Number((distanceMi / (durationMin / 60)).toFixed(1));

    return {
      id: `${sat.date}-${route.id}`,
      title: `${route.name} — Saturday Ride`,
      date: sat.date,
      startTime: '07:30 AM',
      region: route.region as BayAreaRegion,
      routeId: route.id,
      routeName: route.name,
      distanceMi,
      elevationGainFt: route.elevationGainFt,
      durationMin,
      avgSpeedMph,
      riderCount: sat.count,
      attendeeIds: attendees,
      topClimbers,
      notes: sat.notes,
      path: route.path,
      elevationProfile: route.elevationProfile,
      coverImage: route.coverImage,
      status: sat.status,
      recordedBy: riders[idx % 8].name,
    };
  });
}
