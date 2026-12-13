import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Link2,
  Lock,
  Mountain,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import {useMemo, useRef, useState} from 'react';
import type {
  ClubSummary,
  OwnerAuthStatus,
  OwnerProfile,
  PaceGroup,
  TeammateNode,
} from '../types/cycling';
import {OwnerAuthRequiredError, ownerFetch} from '../services/ownerSession';
import {OfflinePrepButton, PWAInstallButton} from './PWAInstallButton';

interface TeamHubViewProps {
  ownerProfile: OwnerProfile | null;
  summary: ClubSummary | null;
  teammates: TeammateNode[];
  ownerAuth: OwnerAuthStatus;
  onRequireOwnerAuth: () => void;
  onProfileUpdated: (profile: OwnerProfile) => void;
  onTeammatesChanged: (next: TeammateNode[]) => void;
}

export function TeamHubView({
  ownerProfile,
  summary,
  teammates,
  ownerAuth,
  onRequireOwnerAuth,
  onProfileUpdated,
  onTeammatesChanged,
}: TeamHubViewProps) {
  const [editingProfile, setEditingProfile] = useState(false);
  const [siteTitle, setSiteTitle] = useState(ownerProfile?.siteTitle ?? '');
  const [ownerName, setOwnerName] = useState(ownerProfile?.ownerName ?? '');
  const [city, setCity] = useState(ownerProfile?.city ?? 'San Francisco');
  const [paceGroup, setPaceGroup] = useState<PaceGroup>(
    ownerProfile?.paceGroup ?? 'B-Tempo (15-17 mph)'
  );
  const [bike, setBike] = useState(ownerProfile?.bike ?? '');
  const [groupName, setGroupName] = useState(
    ownerProfile?.groupName ?? 'Bay Area Saturday Peloton'
  );
  const [publicAppUrl, setPublicAppUrl] = useState(
    ownerProfile?.publicAppUrl ?? ''
  );
  const [bio, setBio] = useState(ownerProfile?.bio ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Add teammate form
  const [mateName, setMateName] = useState('');
  const [mateUrl, setMateUrl] = useState('');
  const [mateCity, setMateCity] = useState('San Francisco');
  const [matePace, setMatePace] = useState<PaceGroup>('B-Tempo (15-17 mph)');
  const [mateBike, setMateBike] = useState('Road Bike');
  const [mateNotes, setMateNotes] = useState('');
  const [addingMate, setAddingMate] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [copiedLink, setCopiedLink] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const importInputRef = useRef<HTMLInputElement | null>(null);

  const mySiteUrl =
    ownerProfile?.publicAppUrl ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  const myFeedUrl = mySiteUrl ? `${mySiteUrl.replace(/\/+$/, '')}/api/team/feed` : '/api/team/feed';

  const startEditProfile = () => {
    if (!ownerAuth.authenticated) {
      onRequireOwnerAuth();
      return;
    }
    setSiteTitle(ownerProfile?.siteTitle ?? 'Bay Peloton — Personal Rider Node');
    setOwnerName(ownerProfile?.ownerName ?? 'Bay Area Saturday Rider');
    setCity(ownerProfile?.city ?? 'San Francisco');
    setPaceGroup(ownerProfile?.paceGroup ?? 'B-Tempo (15-17 mph)');
    setBike(ownerProfile?.bike ?? 'Road / Endurance Bike');
    setGroupName(ownerProfile?.groupName ?? 'Bay Area Saturday Peloton');
    setPublicAppUrl(ownerProfile?.publicAppUrl || window.location.origin);
    setBio(ownerProfile?.bio ?? '');
    setEditingProfile(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setSavingProfile(true);
    try {
      const res = await ownerFetch('/api/owner/profile', {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          siteTitle,
          ownerName,
          city,
          paceGroup,
          bike,
          groupName,
          publicAppUrl,
          bio,
        }),
      });
      const data = (await res.json()) as OwnerProfile & {error?: string};
      if (!res.ok) {
        throw new Error(data.error ?? 'Failed to update profile.');
      }
      onProfileUpdated(data);
      setEditingProfile(false);
      setStatusMsg('Personal site profile saved.');
    } catch (err) {
      if (err instanceof OwnerAuthRequiredError) {
        onRequireOwnerAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to save profile.');
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddTeammate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerAuth.authenticated) {
      onRequireOwnerAuth();
      return;
    }
    setErrorMsg(null);
    setStatusMsg(null);
    setAddingMate(true);
    try {
      const res = await ownerFetch('/api/teammates', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          riderName: mateName.trim(),
          appUrl: mateUrl.trim(),
          city: mateCity.trim(),
          paceGroup: matePace,
          bike: mateBike.trim(),
          notes: mateNotes.trim() || undefined,
        }),
      });
      const data = (await res.json()) as TeammateNode & {error?: string};
      if (!res.ok) {
        throw new Error(data.error ?? 'Unable to add teammate website.');
      }
      onTeammatesChanged([data, ...teammates]);
      setMateName('');
      setMateUrl('');
      setMateNotes('');
      setStatusMsg(`Linked ${data.riderName}'s website to your team directory.`);
    } catch (err) {
      if (err instanceof OwnerAuthRequiredError) {
        onRequireOwnerAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Could not link teammate.');
      }
    } finally {
      setAddingMate(false);
    }
  };

  const handleSyncTeammate = async (id: string) => {
    if (!ownerAuth.authenticated) {
      onRequireOwnerAuth();
      return;
    }
    setSyncingId(id);
    setErrorMsg(null);
    try {
      const res = await ownerFetch(`/api/teammates/${encodeURIComponent(id)}/sync`, {
        method: 'POST',
      });
      if (!res.ok) {
        const body = (await res.json()) as {error?: string};
        throw new Error(body.error ?? 'Sync failed.');
      }
      const updated = (await res.json()) as TeammateNode;
      onTeammatesChanged(teammates.map((t) => (t.id === id ? updated : t)));
    } catch (err) {
      if (err instanceof OwnerAuthRequiredError) {
        onRequireOwnerAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to sync teammate.');
      }
    } finally {
      setSyncingId(null);
    }
  };

  const handleSyncAll = async () => {
    if (!ownerAuth.authenticated) {
      onRequireOwnerAuth();
      return;
    }
    if (teammates.length === 0) return;
    setSyncingAll(true);
    setErrorMsg(null);
    let current = [...teammates];
    for (const mate of teammates) {
      try {
        const res = await ownerFetch(`/api/teammates/${encodeURIComponent(mate.id)}/sync`, {
          method: 'POST',
        });
        if (res.ok) {
          const updated = (await res.json()) as TeammateNode;
          current = current.map((t) => (t.id === updated.id ? updated : t));
          onTeammatesChanged(current);
        }
      } catch (err) {
        if (err instanceof OwnerAuthRequiredError) {
          onRequireOwnerAuth();
          break;
        }
      }
    }
    setSyncingAll(false);
    setStatusMsg('Finished checking linked teammate app feeds.');
  };

  const handleRemoveTeammate = async (id: string) => {
    if (!ownerAuth.authenticated) {
      onRequireOwnerAuth();
      return;
    }
    setErrorMsg(null);
    try {
      const res = await ownerFetch(`/api/teammates/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error('Could not remove teammate link.');
      }
      onTeammatesChanged(teammates.filter((t) => t.id !== id));
    } catch (err) {
      if (err instanceof OwnerAuthRequiredError) {
        onRequireOwnerAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Remove failed.');
      }
    }
  };

  const handleExportTeamLinks = () => {
    const payload = {
      schema: 'bay-peloton-team-links-v1',
      groupName: ownerProfile?.groupName ?? 'Bay Area Saturday Peloton',
      exportedAt: new Date().toISOString(),
      teammates: [
        ...(mySiteUrl && ownerProfile
          ? [
              {
                riderName: ownerProfile.ownerName,
                siteTitle: ownerProfile.siteTitle,
                appUrl: mySiteUrl,
                city: ownerProfile.city,
                paceGroup: ownerProfile.paceGroup,
                bike: ownerProfile.bike,
              },
            ]
          : []),
        ...teammates.map((t) => ({
          riderName: t.riderName,
          siteTitle: t.siteTitle,
          appUrl: t.appUrl,
          city: t.city,
          paceGroup: t.paceGroup,
          bike: t.bike,
          notes: t.notes,
        })),
      ],
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bay-peloton-team-links.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportTeamLinks = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ownerAuth.authenticated) {
      onRequireOwnerAuth();
      return;
    }
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const parsed = JSON.parse(await file.text()) as {teammates?: unknown};
      const res = await ownerFetch('/api/teammates/import', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({teammates: parsed.teammates ?? parsed}),
      });
      const data = (await res.json()) as {
        addedCount?: number;
        teammates?: TeammateNode[];
        error?: string;
      };
      if (!res.ok || !data.teammates) {
        throw new Error(data.error ?? 'Failed to import team links.');
      }
      onTeammatesChanged(data.teammates);
      setStatusMsg(`Imported ${data.addedCount ?? 0} teammate website links.`);
    } catch (err) {
      if (err instanceof OwnerAuthRequiredError) {
        onRequireOwnerAuth();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Invalid team links JSON.');
      }
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const copyText = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedLink(label);
      window.setTimeout(() => setCopiedLink(null), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  const combinedStats = useMemo(() => {
    const syncedMates = teammates.filter((t) => t.stats);
    const teamDist =
      (summary?.totalClubDistanceMi ?? 0) +
      syncedMates.reduce((acc, m) => acc + (m.stats?.totalDistanceMi ?? 0), 0);
    const teamElev =
      (summary?.totalClubElevationFt ?? 0) +
      syncedMates.reduce((acc, m) => acc + (m.stats?.totalElevationFt ?? 0), 0);
    const teammateVideos = teammates.reduce(
      (acc, m) =>
        acc + (m.recentEvents?.filter((e) => Boolean(e.youtubeUrl)).length ?? 0),
      0
    );
    return {
      teamDist: Number(teamDist.toFixed(1)),
      teamElev: Math.round(teamElev),
      linkedApps: teammates.length + 1,
      teammateVideos,
    };
  }, [summary, teammates]);

  return (
    <div className="space-y-8">
      {/* Header & Owner Status */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Team Hub &amp; Linked Phone Apps
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Each rider runs their own website &amp; iPhone home screen app with their own YouTube account, linked together here as one team.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton />
          <OfflinePrepButton />
          <button
            type="button"
            onClick={handleExportTeamLinks}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export Team JSON
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportTeamLinks(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5 text-amber-600" />
            Import Team JSON
          </button>
        </div>
      </div>

      {/* Combined Network Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Linked Rider Web Apps</p>
          <p className="mt-1.5 text-2xl font-bold font-mono text-slate-900 tabular-nums">
            {combinedStats.linkedApps} Sites
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Your site + {teammates.length} teammates
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Network Combined Distance</p>
          <p className="mt-1.5 text-2xl font-bold font-mono text-slate-900 tabular-nums">
            {combinedStats.teamDist.toLocaleString()} mi
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Across local &amp; synced feeds
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Network Elevation Gain</p>
          <p className="mt-1.5 text-2xl font-bold font-mono text-amber-700 tabular-nums">
            +{combinedStats.teamElev.toLocaleString()} ft
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Bay Area Saturday climbs
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Synced Teammate Videos</p>
          <p className="mt-1.5 text-2xl font-bold font-mono text-slate-900 tabular-nums">
            {combinedStats.teammateVideos} Videos
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Uploaded to riders&apos; own YouTube
          </p>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Top Grid: My Personal Site Node + Link Teammate Website Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* My Personal Site & Owner Control */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                <UserCheck className="w-4 h-4" />
                My Personal Website Node
              </div>
              <h2 className="mt-1 text-lg font-bold text-slate-900">
                {ownerProfile?.siteTitle ?? 'Bay Peloton — Personal Rider Node'}
              </h2>
              <p className="text-xs text-slate-500">
                {ownerProfile?.ownerName} · {ownerProfile?.city} · {ownerProfile?.paceGroup}
              </p>
            </div>

            <button
              type="button"
              onClick={startEditProfile}
              className="min-h-[38px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 shrink-0"
            >
              {ownerAuth.authenticated ? 'Edit My Profile' : 'Unlock to Edit'}
            </button>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed">
            {ownerProfile?.bio}
          </p>

          {/* Owner Write-Lock Status */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs">
              <Lock className="w-4 h-4 text-slate-700 shrink-0" />
              <div>
                <p className="font-semibold text-slate-900">
                  {ownerAuth.authenticated
                    ? 'Owner Unlocked — You can update rides, routes & teammate links'
                    : ownerAuth.mode === 'unclaimed'
                      ? 'Owner Lock Unclaimed — Set your passcode so only you can edit'
                      : 'Read-Only Visitor View — Only the site owner can update data'}
                </p>
                <p className="text-[11px] text-slate-500">
                  Visitors can still browse routes, elevation profiles, and watch your YouTube videos.
                </p>
              </div>
            </div>

            {!ownerAuth.authenticated && (
              <button
                type="button"
                onClick={onRequireOwnerAuth}
                className="min-h-[36px] rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 shrink-0"
              >
                {ownerAuth.mode === 'unclaimed' ? 'Claim Owner Passcode' : 'Owner Unlock'}
              </button>
            )}
          </div>

          {/* Shareable Links for Teammates & iPhone */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-slate-700 block">
                  Your Website Link (Share with Team &amp; Open on iPhone)
                </span>
                <span className="font-mono text-slate-500 truncate block">
                  {mySiteUrl}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void copyText('site', mySiteUrl)}
                className="min-h-[34px] rounded-md border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 shrink-0"
              >
                {copiedLink === 'site' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-slate-700 block">
                  Public Team Feed Endpoint (Auto-synced by Teammates)
                </span>
                <span className="font-mono text-slate-500 truncate block">
                  {myFeedUrl}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void copyText('feed', myFeedUrl)}
                className="min-h-[34px] rounded-md border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 shrink-0"
              >
                {copiedLink === 'feed' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>

          {editingProfile && (
            <form
              onSubmit={(e) => void handleSaveProfile(e)}
              className="mt-4 pt-4 border-t border-slate-200 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Site Title
                  </label>
                  <input
                    type="text"
                    required
                    value={siteTitle}
                    onChange={(e) => setSiteTitle(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Rider Name
                  </label>
                  <input
                    type="text"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Bay Area City
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Pace Group
                  </label>
                  <select
                    value={paceGroup}
                    onChange={(e) => setPaceGroup(e.target.value as PaceGroup)}
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs bg-white"
                  >
                    <option value="A-Peloton (18+ mph)">A-Peloton (18+ mph)</option>
                    <option value="B-Tempo (15-17 mph)">B-Tempo (15-17 mph)</option>
                    <option value="C-Social (12-14 mph)">C-Social (12-14 mph)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Bike
                  </label>
                  <input
                    type="text"
                    value={bike}
                    onChange={(e) => setBike(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Group Name
                  </label>
                  <input
                    type="text"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 px-3 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Public App URL
                </label>
                <input
                  type="url"
                  value={publicAppUrl}
                  onChange={(e) => setPublicAppUrl(e.target.value)}
                  placeholder="https://your-personal-peloton.run.app"
                  className="w-full min-h-[38px] rounded-lg border border-slate-300 px-3 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Rider Bio
                </label>
                <textarea
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingProfile(false)}
                  className="min-h-[38px] rounded-lg border border-slate-300 px-3.5 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="min-h-[38px] rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {savingProfile ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Add Teammate Website Form */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
              <Link2 className="w-4 h-4" />
              Link Another Rider&apos;s App
            </div>
            <h2 className="mt-1 text-lg font-bold text-slate-900">
              Add Teammate Website URL
            </h2>
            <p className="text-xs text-slate-500">
              Paste a teammate&apos;s personal Bay Peloton web app link (or cycling blog) to connect your home apps into a single group hub.
            </p>
          </div>

          <form onSubmit={(e) => void handleAddTeammate(e)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Teammate Name
                </label>
                <input
                  type="text"
                  required
                  value={mateName}
                  onChange={(e) => setMateName(e.target.value)}
                  placeholder="Elena Morales"
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Bay Area City
                </label>
                <input
                  type="text"
                  value={mateCity}
                  onChange={(e) => setMateCity(e.target.value)}
                  placeholder="Mill Valley"
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Teammate Personal Website URL
              </label>
              <input
                type="url"
                required
                value={mateUrl}
                onChange={(e) => setMateUrl(e.target.value)}
                placeholder="https://elena-peloton.run.app"
                className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pace Group
                </label>
                <select
                  value={matePace}
                  onChange={(e) => setMatePace(e.target.value as PaceGroup)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 px-2.5 text-xs bg-white"
                >
                  <option value="A-Peloton (18+ mph)">A-Peloton (18+ mph)</option>
                  <option value="B-Tempo (15-17 mph)">B-Tempo (15-17 mph)</option>
                  <option value="C-Social (12-14 mph)">C-Social (12-14 mph)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Bike
                </label>
                <input
                  type="text"
                  value={mateBike}
                  onChange={(e) => setMateBike(e.target.value)}
                  placeholder="Cervelo Caledonia"
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Notes (Optional)
              </label>
              <input
                type="text"
                value={mateNotes}
                onChange={(e) => setMateNotes(e.target.value)}
                placeholder="Marin Headlands sweep captain · YouTube recaps"
                className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={addingMate}
              className="w-full min-h-[44px] rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              {addingMate ? 'Linking Website...' : 'Link Teammate Website'}
            </button>
          </form>
        </section>
      </div>

      {/* Linked Teammate Apps Directory */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-5 h-5 text-amber-600" />
              Linked Teammate Apps ({teammates.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Visit any rider&apos;s website or sync their public <code className="font-mono">/api/team/feed</code> to pull recent rides &amp; YouTube videos.
            </p>
          </div>

          {teammates.length > 0 && (
            <button
              type="button"
              disabled={syncingAll}
              onClick={() => void handleSyncAll()}
              className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-2"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
              {syncingAll ? 'Syncing Team...' : 'Sync All Teammate Feeds'}
            </button>
          )}
        </div>

        {teammates.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
            <Globe className="w-8 h-8 text-slate-400 mx-auto" />
            <h3 className="text-sm font-semibold text-slate-900">
              No teammate websites linked yet
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Have each rider in your Saturday group clone this repo using the AI Prompt in <code className="font-mono">README.md</code>, install it on their iPhone Home Screen, and add their website URL above.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {teammates.map((mate) => (
              <article
                key={mate.id}
                className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-900 truncate">
                        {mate.riderName}
                      </h3>
                      <p className="text-xs text-slate-500 truncate">
                        {mate.siteTitle} · {mate.city} · {mate.paceGroup.split(' ')[0]}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${
                        mate.syncStatus === 'synced'
                          ? 'bg-emerald-50 text-emerald-700'
                          : mate.syncStatus === 'unreachable'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {mate.syncStatus === 'synced'
                        ? 'Feed Synced'
                        : mate.syncStatus === 'unreachable'
                          ? 'Link Only'
                          : 'Not Synced'}
                    </span>
                  </div>

                  <p className="text-xs font-mono text-slate-600 truncate">
                    {mate.appUrl}
                  </p>
                  {mate.notes && (
                    <p className="text-xs text-slate-600">{mate.notes}</p>
                  )}

                  {mate.stats && (
                    <div className="grid grid-cols-3 gap-2 pt-2 text-center font-mono tabular-nums">
                      <div className="rounded-lg bg-slate-50 p-2">
                        <p className="text-[10px] text-slate-500">Distance</p>
                        <p className="text-xs font-bold text-slate-900">
                          {mate.stats.totalDistanceMi.toLocaleString()} mi
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2">
                        <p className="text-[10px] text-slate-500">Climbing</p>
                        <p className="text-xs font-bold text-amber-700">
                          +{mate.stats.totalElevationFt.toLocaleString()} ft
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2">
                        <p className="text-[10px] text-slate-500">Rides</p>
                        <p className="text-xs font-bold text-slate-900">
                          {mate.stats.totalCompletedEvents}
                        </p>
                      </div>
                    </div>
                  )}

                  {mate.recentEvents && mate.recentEvents.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-1.5">
                      <p className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                        <Mountain className="w-3.5 h-3.5 text-amber-600" />
                        Recent Rides &amp; YouTube Videos
                      </p>
                      {mate.recentEvents.slice(0, 3).map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="truncate text-slate-700">
                            {ev.date} · {ev.title}
                          </span>
                          {ev.youtubeUrl && (
                            <a
                              href={ev.youtubeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-red-600 hover:text-red-700 font-semibold shrink-0"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              YouTube
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {mate.syncStatus === 'unreachable' && mate.syncError && (
                    <p className="text-[11px] text-amber-700">
                      Feed sync note: {mate.syncError}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <a
                    href={mate.appUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 inline-flex items-center gap-1.5"
                  >
                    Open App
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={syncingId === mate.id}
                      onClick={() => void handleSyncTeammate(mate.id)}
                      className="min-h-[38px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          syncingId === mate.id ? 'animate-spin' : ''
                        }`}
                      />
                      Sync
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemoveTeammate(mate.id)}
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-500 hover:text-red-700 hover:border-red-200 inline-flex items-center justify-center"
                      aria-label={`Remove ${mate.riderName}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
