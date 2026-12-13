import {Search, Trophy, UserPlus, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import {OwnerAuthRequiredError, ownerFetch} from '../services/ownerSession';
import type {PaceGroup, RiderMember} from '../types/cycling';

interface LeaderboardViewProps {
  riders: RiderMember[];
  onRiderAdded: (rider: RiderMember) => void;
  onRequireOwnerAuth: () => void;
}

type SortKey = 'distance' | 'elevation' | 'rides' | 'speed';

export function LeaderboardView({
  riders,
  onRiderAdded,
  onRequireOwnerAuth,
}: LeaderboardViewProps) {
  const [query, setQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'all' | 'A-Peloton' | 'B-Tempo' | 'C-Social'>('all');
  const [sortBy, setSortBy] = useState<SortKey>('distance');
  const [showAddModal, setShowAddModal] = useState(false);

  const [newName, setNewName] = useState('');
  const [newCity, setNewCity] = useState('San Francisco');
  const [newBike, setNewBike] = useState('Road Bike');
  const [newPace, setNewPace] = useState<PaceGroup>('B-Tempo (15-17 mph)');
  const [submitting, setSubmitting] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const sortedRiders = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = riders.filter((r) => {
      if (groupFilter !== 'all' && !r.paceGroup.startsWith(groupFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.city.toLowerCase().includes(q) ||
        r.bike.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'elevation') return b.totalElevationFt - a.totalElevationFt;
      if (sortBy === 'rides') return b.ridesAttended - a.ridesAttended;
      if (sortBy === 'speed') return b.bestAvgMph - a.bestAvgMph;
      return b.totalDistanceMi - a.totalDistanceMi;
    });
  }, [riders, query, groupFilter, sortBy]);

  const handleAddRider = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    setSubmitting(true);
    try {
      const res = await ownerFetch('/api/riders', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          name: newName.trim(),
          city: newCity.trim(),
          bike: newBike.trim(),
          paceGroup: newPace,
        }),
      });
      if (!res.ok) {
        const body = (await res.json()) as {error?: string};
        throw new Error(body.error ?? 'Could not add rider');
      }
      const created = (await res.json()) as RiderMember;
      onRiderAdded(created);
      setNewName('');
      setShowAddModal(false);
    } catch (err) {
      if (err instanceof OwnerAuthRequiredError) {
        setShowAddModal(false);
        onRequireOwnerAuth();
      } else {
        setAddError(err instanceof Error ? err.message : 'Unable to add rider.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Group Roster &amp; Leaderboards
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {riders.length} active Bay Area cyclists · Ranked across Saturday distance, climbing, and attendance
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="min-h-[40px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
        >
          <UserPlus className="w-4 h-4" />
          Join Club Roster
        </button>
      </div>

      {/* Top 3 Podium Cards */}
      {sortedRiders.length >= 3 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {sortedRiders.slice(0, 3).map((r, idx) => (
            <div
              key={r.id}
              className="rounded-xl border border-slate-200 bg-white p-5 flex items-start justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-mono font-semibold text-amber-700">
                  <Trophy className="w-3.5 h-3.5" />
                  <span>Rank #{idx + 1}</span>
                </div>
                <h2 className="mt-1.5 text-base font-bold text-slate-900 truncate">
                  {r.name}
                </h2>
                <p className="text-xs text-slate-500 truncate">
                  {r.city} · {r.paceGroup.split(' ')[0]}
                </p>
                <div className="mt-3 text-xs font-mono font-semibold text-slate-800 tabular-nums">
                  {r.totalDistanceMi.toLocaleString()} mi · +{r.totalElevationFt.toLocaleString()} ft
                </div>
              </div>
              <div className="w-10 h-10 rounded-full bg-slate-900 text-amber-400 font-display font-bold text-sm flex items-center justify-center shrink-0">
                {r.initials}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Search, Pace Filter & Sort Controls */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find rider by name, Bay Area city, or bike..."
              className="w-full min-h-[42px] rounded-lg border border-slate-300 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                {key: 'distance', label: 'Distance'},
                {key: 'elevation', label: 'Elevation'},
                {key: 'rides', label: 'Saturdays'},
                {key: 'speed', label: 'Top Pace'},
              ] as const
            ).map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setSortBy(s.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                  sortBy === s.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              {id: 'all', label: `All Riders (${riders.length})`},
              {id: 'A-Peloton', label: 'A-Peloton (18+ mph)'},
              {id: 'B-Tempo', label: 'B-Tempo (15-17 mph)'},
              {id: 'C-Social', label: 'C-Social (12-14 mph)'},
            ] as const
          ).map((grp) => (
            <button
              key={grp.id}
              type="button"
              onClick={() => setGroupFilter(grp.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                groupFilter === grp.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {grp.label}
            </button>
          ))}
        </div>
      </div>

      {/* High-Density Leaderboard Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4 w-14">Rank</th>
                <th className="py-3 px-4">Rider</th>
                <th className="py-3 px-4 hidden sm:table-cell">Pace Group</th>
                <th className="py-3 px-4 text-right">Distance</th>
                <th className="py-3 px-4 text-right">Elevation Gain</th>
                <th className="py-3 px-4 text-right hidden md:table-cell">Rides</th>
                <th className="py-3 px-4 text-right hidden lg:table-cell">Best Avg</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {sortedRiders.map((rider, idx) => (
                <tr
                  key={rider.id}
                  className="hover:bg-slate-50/80 transition-colors"
                >
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-500 tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 font-semibold text-xs flex items-center justify-center shrink-0">
                        {rider.initials}
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">
                          {rider.name}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {rider.city} · {rider.bike}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 hidden sm:table-cell whitespace-nowrap">
                    {rider.paceGroup}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    {rider.totalDistanceMi.toLocaleString()} mi
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold text-amber-700 tabular-nums whitespace-nowrap">
                    +{rider.totalElevationFt.toLocaleString()} ft
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums hidden md:table-cell">
                    {rider.ridesAttended}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-600 tabular-nums hidden lg:table-cell">
                    {rider.bestAvgMph.toFixed(1)} mph
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Rider Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleAddRider(e)}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                Join Bay Peloton Roster
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Jordan Taylor"
                className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Bay Area City
                </label>
                <input
                  type="text"
                  required
                  value={newCity}
                  onChange={(e) => setNewCity(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pace Group
                </label>
                <select
                  value={newPace}
                  onChange={(e) => setNewPace(e.target.value as PaceGroup)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2 text-xs bg-white"
                >
                  <option value="A-Peloton (18+ mph)">A-Peloton (18+ mph)</option>
                  <option value="B-Tempo (15-17 mph)">B-Tempo (15-17 mph)</option>
                  <option value="C-Social (12-14 mph)">C-Social (12-14 mph)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bike Model
              </label>
              <input
                type="text"
                value={newBike}
                onChange={(e) => setNewBike(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            {addError && <p className="text-xs text-red-700">{addError}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="min-h-[40px] rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[40px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {submitting ? 'Adding...' : 'Add Rider'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
