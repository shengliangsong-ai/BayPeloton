import type {
  CyclingRoute,
  LatLngPoint,
  RideEvent,
  RiderMember,
} from '../types/cycling';

const DB_NAME = 'BayPelotonDB';
const DB_VERSION = 1;

export interface StoredRideVideo {
  eventId: string;
  blob: Blob;
  mimeType: string;
  createdAt: string;
  durationSec: number;
}

export interface DraftLiveTrack {
  id: 'active';
  routeId: string;
  routeName: string;
  startedAt: number;
  points: LatLngPoint[];
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('events')) {
        db.createObjectStore('events', {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains('routes')) {
        db.createObjectStore('routes', {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains('riders')) {
        db.createObjectStore('riders', {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains('draftTrack')) {
        db.createObjectStore('draftTrack', {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains('videos')) {
        db.createObjectStore('videos', {keyPath: 'eventId'});
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function putAll<T>(storeName: string, items: T[]): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const item of items) {
      store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getAll<T>(storeName: string): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

async function getOne<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function putOne<T>(storeName: string, item: T): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteOne(storeName: string, key: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export const idbCache = {
  saveEvents: (events: RideEvent[]) => putAll('events', events),
  saveEvent: (event: RideEvent) => putOne('events', event),
  getEvents: () => getAll<RideEvent>('events'),

  saveRoutes: (routes: CyclingRoute[]) => putAll('routes', routes),
  saveRoute: (route: CyclingRoute) => putOne('routes', route),
  getRoutes: () => getAll<CyclingRoute>('routes'),

  saveRiders: (riders: RiderMember[]) => putAll('riders', riders),
  getRiders: () => getAll<RiderMember>('riders'),

  saveDraftTrack: (track: DraftLiveTrack) => putOne('draftTrack', track),
  getDraftTrack: () => getOne<DraftLiveTrack>('draftTrack', 'active'),
  clearDraftTrack: () => deleteOne('draftTrack', 'active'),

  saveVideo: (video: StoredRideVideo) => putOne('videos', video),
  getVideo: (eventId: string) => getOne<StoredRideVideo>('videos', eventId),
};
