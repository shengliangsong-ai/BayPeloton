import {
  Download,
  ExternalLink,
  Film,
  Link2,
  Pencil,
  Play,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {useEffect, useState} from 'react';
import type {BayAreaRegion, RideEvent} from '../types/cycling';
import {downloadEventGpx, downloadEventJson, formatDuration} from '../services/geoUtils';
import {idbCache} from '../services/indexedDb';
import {generateEventRecapVideo} from '../services/videoGenerator';
import {isLikelyOfflineError} from '../services/offlineSync';
import {OwnerAuthRequiredError, ownerFetch} from '../services/ownerSession';
import {
  getYouTubeAccessToken,
  getYouTubeUserInfo,
  signInForYouTube,
  signOutYouTube,
  uploadVideoToYouTube,
} from '../services/youtubeAuth';
import {BayAreaMap} from './BayAreaMap';
import {ElevationProfileChart} from './ElevationProfileChart';

interface EventDetailModalProps {
  event: RideEvent;
  isOwner?: boolean;
  onClose: () => void;
  onEventUpdated: (updated: RideEvent) => void;
  onEventDeleted?: (eventId: string) => void;
  onRequireOwnerAuth: () => void;
  onOutboxChanged?: () => void;
}

export function EventDetailModal({
  event,
  isOwner = false,
  onClose,
  onEventUpdated,
  onEventDeleted,
  onRequireOwnerAuth,
  onOutboxChanged,
}: EventDetailModalProps) {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [videoMime, setVideoMime] = useState<string>('video/webm');
  const [genProgress, setGenProgress] = useState<number>(0);
  const [isGenerating, setIsGenerating] = useState(false);

  const [ytPrivacy, setYtPrivacy] = useState<'unlisted' | 'public' | 'private'>('unlisted');
  const [ytTitle, setYtTitle] = useState(event.title);
  const [isUploadingYt, setIsUploadingYt] = useState(false);
  const [ytUploadProgress, setYtUploadProgress] = useState(0);
  const [manualUrlInput, setManualUrlInput] = useState(event.youtubeUrl ?? '');
  const [pendingOverwriteUrl, setPendingOverwriteUrl] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [editingEvent, setEditingEvent] = useState(false);
  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState(false);
  const [savingEventEdit, setSavingEventEdit] = useState(false);
  const [editTitle, setEditTitle] = useState(event.title);
  const [editRouteName, setEditRouteName] = useState(event.routeName);
  const [editDate, setEditDate] = useState(event.date);
  const [editStartTime, setEditStartTime] = useState(event.startTime);
  const [editRegion, setEditRegion] = useState<BayAreaRegion>(event.region);
  const [editRiderCount, setEditRiderCount] = useState(event.riderCount);
  const [editNotes, setEditNotes] = useState(event.notes);

  // Load cached generated video blob from IndexedDB if available
  useEffect(() => {
    let createdObjectUrl: string | null = null;
    void idbCache.getVideo(event.id).then((cached) => {
      if (cached) {
        setVideoBlob(cached.blob);
        setVideoMime(cached.mimeType);
        createdObjectUrl = URL.createObjectURL(cached.blob);
        setVideoUrl(createdObjectUrl);
      }
    });
    return () => {
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [event.id]);

  const handleGenerateVideo = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsGenerating(true);
    setGenProgress(0);
    try {
      const result = await generateEventRecapVideo(event, setGenProgress);
      await idbCache.saveVideo({
        eventId: event.id,
        blob: result.blob,
        mimeType: result.mimeType,
        createdAt: new Date().toISOString(),
        durationSec: result.durationSec,
      });
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      const nextUrl = URL.createObjectURL(result.blob);
      setVideoBlob(result.blob);
      setVideoMime(result.mimeType);
      setVideoUrl(nextUrl);
      setStatusMessage('Recap video generated and cached in IndexedDB.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to generate recap video.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadVideo = () => {
    if (!videoUrl) return;
    const ext = videoMime.includes('mp4') ? 'mp4' : 'webm';
    const a = document.createElement('a');
    a.href = videoUrl;
    a.download = `${event.id}-recap.${ext}`;
    a.click();
  };

  const handleUploadToYouTube = async () => {
    if (!videoBlob) {
      setErrorMessage('Generate the ride recap video first before uploading to YouTube.');
      return;
    }
    setErrorMessage(null);
    setStatusMessage(null);
    setIsUploadingYt(true);
    setYtUploadProgress(2);

    try {
      let token = getYouTubeAccessToken();
      if (!token) {
        const authResult = await signInForYouTube();
        token = authResult.accessToken;
      }

      const description = [
        `${event.routeName} (${event.date})`,
        `Distance: ${event.distanceMi} miles | Elevation Gain: +${event.elevationGainFt.toLocaleString()} ft`,
        `Duration: ${formatDuration(event.durationMin)} | Avg Speed: ${event.avgSpeedMph} mph`,
        `Group Turnout: ${event.riderCount} Bay Area riders`,
        event.notes,
      ]
        .filter(Boolean)
        .join('\n');

      const uploaded = await uploadVideoToYouTube({
        accessToken: token,
        videoBlob,
        title: ytTitle.trim() || event.title,
        description,
        privacyStatus: ytPrivacy,
        onProgress: setYtUploadProgress,
      });

      try {
        await persistYouTubeUrl(uploaded.youtubeUrl, uploaded.title);
        setStatusMessage(`Uploaded to YouTube: ${uploaded.youtubeUrl}`);
      } catch (persistErr) {
        if (persistErr instanceof OwnerAuthRequiredError) {
          setManualUrlInput(uploaded.youtubeUrl);
          setStatusMessage(
            `Uploaded to your YouTube (${uploaded.youtubeUrl}). Unlock Owner Access to save this link onto this website.`
          );
          onRequireOwnerAuth();
        } else {
          throw persistErr;
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'YouTube upload failed.'
      );
    } finally {
      setIsUploadingYt(false);
    }
  };

  const persistYouTubeUrl = async (url: string, title?: string) => {
    try {
      const res = await ownerFetch(`/api/events/${encodeURIComponent(event.id)}/video`, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          youtubeUrl: url,
          youtubeTitle: title ?? event.title,
        }),
      });
      if (!res.ok) {
        const body = (await res.json()) as {error?: string};
        throw new Error(body.error ?? 'Failed to save YouTube link to event JSON.');
      }
      const updated = (await res.json()) as RideEvent;
      await idbCache.saveEvent(updated);
      setManualUrlInput(updated.youtubeUrl ?? '');
      onEventUpdated(updated);
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        const updated: RideEvent = {
          ...event,
          youtubeUrl: url,
          youtubeTitle: title ?? event.title,
        };
        await idbCache.saveEvent(updated);
        await idbCache.enqueueOutbox({
          id: `outbox-video-${Date.now()}`,
          kind: 'attach-video',
          label: `YouTube link for ${event.routeName}`,
          payload: {
            eventId: event.id,
            youtubeUrl: url,
            youtubeTitle: title ?? event.title,
          },
          createdAt: new Date().toISOString(),
        });
        setManualUrlInput(url);
        onEventUpdated(updated);
        onOutboxChanged?.();
        setStatusMessage('Offline: Saved YouTube link locally and queued sync.');
        return;
      }
      throw err;
    }
  };

  const handleSaveManualUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const trimmed = manualUrlInput.trim();
    if (!trimmed) return;
    if (event.youtubeUrl && event.youtubeUrl !== trimmed) {
      // Explicit confirmation before overwriting an existing YouTube link
      setPendingOverwriteUrl(trimmed);
      return;
    }
    try {
      await persistYouTubeUrl(trimmed);
      setStatusMessage('YouTube link saved to trip JSON.');
    } catch (err) {
      if (err instanceof OwnerAuthRequiredError) {
        onRequireOwnerAuth();
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'Invalid YouTube URL.');
      }
    }
  };

  const confirmOverwriteUrl = async () => {
    if (!pendingOverwriteUrl) return;
    try {
      await persistYouTubeUrl(pendingOverwriteUrl);
      setPendingOverwriteUrl(null);
      setStatusMessage('YouTube video link updated.');
    } catch (err) {
      if (err instanceof OwnerAuthRequiredError) {
        onRequireOwnerAuth();
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to update YouTube link.');
      }
    }
  };

  const openEventEditor = () => {
    setEditTitle(event.title);
    setEditRouteName(event.routeName);
    setEditDate(event.date);
    setEditStartTime(event.startTime);
    setEditRegion(event.region);
    setEditRiderCount(event.riderCount);
    setEditNotes(event.notes);
    setConfirmDeleteEvent(false);
    setEditingEvent(true);
  };

  const handleSaveEventEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEventEdit(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await ownerFetch(`/api/events/${encodeURIComponent(event.id)}`, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          title: editTitle.trim(),
          routeName: editRouteName.trim(),
          date: editDate,
          startTime: editStartTime.trim(),
          region: editRegion,
          riderCount: editRiderCount,
          notes: editNotes.trim(),
        }),
      });
      const data = (await res.json()) as RideEvent & {error?: string};
      if (!res.ok) {
        throw new Error(data.error ?? 'Failed to update event.');
      }
      await idbCache.saveEvent(data);
      onEventUpdated(data);
      setEditingEvent(false);
      setStatusMessage('Saturday event details updated.');
    } catch (err) {
      if (err instanceof OwnerAuthRequiredError) {
        onRequireOwnerAuth();
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'Could not update event.');
      }
    } finally {
      setSavingEventEdit(false);
    }
  };

  const handleDeleteEvent = async () => {
    setSavingEventEdit(true);
    setErrorMessage(null);
    try {
      const res = await ownerFetch(`/api/events/${encodeURIComponent(event.id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const body = (await res.json()) as {error?: string};
        throw new Error(body.error ?? 'Failed to delete event.');
      }
      await idbCache.deleteEvent(event.id);
      onEventDeleted?.(event.id);
      onClose();
    } catch (err) {
      if (err instanceof OwnerAuthRequiredError) {
        onRequireOwnerAuth();
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'Delete failed.');
      }
    } finally {
      setSavingEventEdit(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-modal-title"
    >
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Modal Sticky Header */}
        <div className="sticky top-0 z-20 flex items-start justify-between gap-4 border-b border-slate-200 bg-white/95 px-6 py-4 backdrop-blur-md">
          <div>
            <p className="text-xs font-mono text-amber-700 font-semibold">
              {event.date} · {event.region} · {event.riderCount} Riders
            </p>
            <h2
              id="event-modal-title"
              className="mt-0.5 text-lg sm:text-xl font-bold text-slate-900"
            >
              {event.routeName}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => downloadEventGpx(event)}
              className="min-h-[40px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
              title="Download GPX track file"
            >
              <Download className="w-3.5 h-3.5" />
              GPX
            </button>
            <button
              type="button"
              onClick={() => downloadEventJson(event)}
              className="min-h-[40px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
              title="Download structured trip JSON file"
            >
              <Download className="w-3.5 h-3.5" />
              JSON
            </button>
            {isOwner && (
              <>
                <button
                  type="button"
                  onClick={openEventEditor}
                  className="min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center"
                  title="Edit event details"
                  aria-label="Edit event"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingEvent(false);
                    setConfirmDeleteEvent((v) => !v);
                  }}
                  className="min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-red-700 hover:border-red-200 inline-flex items-center justify-center"
                  title="Delete event"
                  aria-label="Delete event"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {confirmDeleteEvent && isOwner && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-red-900">
              <span className="font-semibold">
                Permanently remove &ldquo;{event.title}&rdquo; from this archive?
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteEvent(false)}
                  className="min-h-[36px] rounded-lg border border-red-200 bg-white px-3 font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingEventEdit}
                  onClick={() => void handleDeleteEvent()}
                  className="min-h-[36px] rounded-lg bg-red-600 px-3.5 font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {savingEventEdit ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          )}

          {editingEvent && isOwner && (
            <form
              onSubmit={(e) => void handleSaveEventEdit(e)}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
            >
              <h3 className="text-sm font-bold text-slate-900">Edit Event Details</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Event Title
                  </label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Route Name
                  </label>
                  <input
                    type="text"
                    required
                    value={editRouteName}
                    onChange={(e) => setEditRouteName(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      required
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Start Time
                    </label>
                    <input
                      type="text"
                      value={editStartTime}
                      onChange={(e) => setEditStartTime(e.target.value)}
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Region
                    </label>
                    <select
                      value={editRegion}
                      onChange={(e) => setEditRegion(e.target.value as BayAreaRegion)}
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                    >
                      <option value="Marin">Marin</option>
                      <option value="Peninsula">Peninsula</option>
                      <option value="East Bay">East Bay</option>
                      <option value="San Francisco">San Francisco</option>
                      <option value="South Bay">South Bay</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Riders
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={150}
                      value={editRiderCount}
                      onChange={(e) => setEditRiderCount(Number(e.target.value))}
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono"
                    />
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingEvent(false)}
                  className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEventEdit}
                  className="min-h-[36px] rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {savingEventEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          )}

          {/* Stats Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-[11px] text-slate-500">Distance</p>
              <p className="text-lg font-bold font-mono text-slate-900 tabular-nums">
                {event.distanceMi} mi
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-[11px] text-slate-500">Elevation Gain</p>
              <p className="text-lg font-bold font-mono text-amber-700 tabular-nums">
                +{event.elevationGainFt.toLocaleString()} ft
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-[11px] text-slate-500">Duration</p>
              <p className="text-lg font-bold font-mono text-slate-900 tabular-nums">
                {formatDuration(event.durationMin)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-[11px] text-slate-500">Avg Pace</p>
              <p className="text-lg font-bold font-mono text-slate-900 tabular-nums">
                {event.avgSpeedMph} mph
              </p>
            </div>
          </div>

          {/* Map & Elevation Profile */}
          <div className="space-y-4">
            <BayAreaMap
              routePath={event.path}
              heightClassName="h-[260px] sm:h-[320px]"
            />
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-xs font-semibold text-slate-700 mb-2">
                Route Elevation Profile
              </h3>
              <ElevationProfileChart samples={event.elevationProfile} height={145} />
            </div>
          </div>

          {/* Event Notes & Top Climbers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="text-xs font-semibold text-slate-700">Saturday Notes</h3>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                {event.notes}
              </p>
              {event.recordedBy && (
                <p className="mt-2 text-xs text-slate-500">
                  Logged by {event.recordedBy}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="text-xs font-semibold text-slate-700">
                Top Climbers on This Ride
              </h3>
              <div className="mt-2 divide-y divide-slate-100">
                {event.topClimbers.length > 0 ? (
                  event.topClimbers.map((c, idx) => (
                    <div
                      key={c.riderId}
                      className="py-1.5 flex items-center justify-between text-xs"
                    >
                      <span className="font-medium text-slate-800">
                        {idx + 1}. {c.name}
                      </span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        +{c.elevationFt.toLocaleString()} ft · {c.avgMph} mph
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-500 mt-1">
                    Open group ride · {event.riderCount} participants
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Video Recap & YouTube Upload Studio */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Film className="w-4 h-4 text-amber-600" />
                  Event Recap Video &amp; YouTube Link
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Generate an animated GPS &amp; elevation recap video in-browser and upload it straight to YouTube.
                </p>
              </div>

              {event.youtubeUrl && (
                <a
                  href={event.youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 transition-colors min-h-[40px]"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Watch on YouTube
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            {/* Embedded YouTube Player when linked */}
            {event.youtubeVideoId && (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-black aspect-video">
                <iframe
                  title={event.youtubeTitle ?? event.title}
                  src={`https://www.youtube.com/embed/${event.youtubeVideoId}`}
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            )}

            {/* Step 1: Generate Recap Video */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => void handleGenerateVideo()}
                className="min-h-[42px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-2"
              >
                <Film className="w-4 h-4" />
                {isGenerating
                  ? `Rendering Video (${genProgress}%)...`
                  : videoUrl
                    ? 'Regenerate Recap Video'
                    : 'Generate Recap Video'}
              </button>

              {videoUrl && (
                <button
                  type="button"
                  onClick={handleDownloadVideo}
                  className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 inline-flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  Download Video
                </button>
              )}
            </div>

            {videoUrl && (
              <div className="space-y-3">
                <video
                  src={videoUrl}
                  controls
                  playsInline
                  className="w-full rounded-xl border border-slate-200 bg-slate-950 aspect-video"
                />

                {/* Step 2: Direct YouTube Upload */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        YouTube Video Title
                      </label>
                      <input
                        type="text"
                        value={ytTitle}
                        onChange={(e) => setYtTitle(e.target.value)}
                        className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Visibility
                      </label>
                      <select
                        value={ytPrivacy}
                        onChange={(e) =>
                          setYtPrivacy(e.target.value as 'unlisted' | 'public' | 'private')
                        }
                        className="w-full min-h-[40px] rounded-lg border border-slate-300 px-2.5 text-xs bg-white"
                      >
                        <option value="unlisted">Unlisted (Club Link)</option>
                        <option value="public">Public</option>
                        <option value="private">Private</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {!getYouTubeAccessToken() ? (
                      <button
                        type="button"
                        disabled={isUploadingYt}
                        onClick={() => void handleUploadToYouTube()}
                        className="gsi-material-button"
                      >
                        <div className="gsi-material-button-content-wrapper">
                          <div className="gsi-material-button-icon">
                            <svg
                              version="1.1"
                              xmlns="http://www.w3.org/2000/svg"
                              viewBox="0 0 48 48"
                              style={{display: 'block'}}
                            >
                              <path
                                fill="#EA4335"
                                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                              />
                              <path
                                fill="#4285F4"
                                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                              />
                              <path
                                fill="#FBBC05"
                                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                              />
                              <path
                                fill="#34A853"
                                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                              />
                            </svg>
                          </div>
                          <span>Sign in with Your YouTube Account &amp; Upload</span>
                        </div>
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          disabled={isUploadingYt}
                          onClick={() => void handleUploadToYouTube()}
                          className="min-h-[40px] rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 inline-flex items-center gap-2"
                        >
                          <Upload className="w-4 h-4" />
                          {isUploadingYt
                            ? `Uploading (${ytUploadProgress}%)...`
                            : 'Upload Video to My YouTube'}
                        </button>
                        <span className="text-[11px] text-slate-600">
                          Account: <strong>{getYouTubeUserInfo()?.email ?? 'Connected'}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            void signOutYouTube().then(() => {
                              setStatusMessage('Disconnected YouTube account. Sign in to use another account.');
                            });
                          }}
                          className="text-[11px] font-semibold text-slate-600 underline hover:text-slate-900"
                        >
                          Switch YouTube Account
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Manual YouTube Link Attach / Update */}
            <form
              onSubmit={(e) => void handleSaveManualUrl(e)}
              className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200"
            >
              <div className="relative flex-1 min-w-[220px]">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  value={manualUrlInput}
                  onChange={(e) => setManualUrlInput(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs"
                />
              </div>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                Save YouTube Link
              </button>
            </form>

            {pendingOverwriteUrl && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                <span>
                  Replace the existing YouTube link ({event.youtubeUrl}) with {pendingOverwriteUrl}?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingOverwriteUrl(null)}
                    className="rounded-md border border-amber-300 bg-white px-3 py-1 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void confirmOverwriteUrl()}
                    className="rounded-md bg-amber-700 px-3 py-1 font-semibold text-white"
                  >
                    Confirm Replace
                  </button>
                </div>
              </div>
            )}

            {statusMessage && (
              <p className="text-xs font-medium text-emerald-700">{statusMessage}</p>
            )}
            {errorMessage && (
              <p className="text-xs font-medium text-red-700">{errorMessage}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
