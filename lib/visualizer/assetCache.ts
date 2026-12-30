import { ROOMS, RoomId, STONE_BY_ID } from "./catalog";

export interface PrefetchSnapshot {
  roomId: RoomId;
  totalStones: number;
  cachedStones: number;
  cachedUrls: string[];
}

type CacheListener = (snapshot: PrefetchSnapshot) => void;

/**
 * In-memory image cache with deduplicated loads and room-scoped background
 * pre-fetching to eliminate pop-in when switching stones within a room.
 */
class VisualizerAssetCache {
  private readonly loaded = new Map<string, HTMLImageElement>();
  private readonly inflight = new Map<string, Promise<HTMLImageElement>>();
  private readonly listeners = new Set<CacheListener>();
  private activePrefetchRoom: RoomId = "lobi";
  private cancelIdleTask: (() => void) | null = null;

  public getCached(url: string): HTMLImageElement | undefined {
    return this.loaded.get(url);
  }

  public isCached(url: string): boolean {
    return this.loaded.has(url);
  }

  public loadImage(url: string): Promise<HTMLImageElement> {
    const existing = this.loaded.get(url);
    if (existing) {
      return Promise.resolve(existing);
    }

    const pending = this.inflight.get(url);
    if (pending) {
      return pending;
    }

    const promise = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        this.loaded.set(url, img);
        this.inflight.delete(url);
        this.emit();
        resolve(img);
      };
      img.onerror = () => {
        this.inflight.delete(url);
        reject(new Error(`Failed to load visualizer asset: ${url}`));
      };
      img.src = url;
    });

    this.inflight.set(url, promise);
    return promise;
  }

  /**
   * Pre-fetches the room's base/effect layers plus all compatible stone
   * textures for the active room category during idle slices.
   */
  public prefetchRoomCategory(roomId: RoomId): void {
    this.activePrefetchRoom = roomId;
    if (this.cancelIdleTask) {
      this.cancelIdleTask();
      this.cancelIdleTask = null;
    }

    const room = ROOMS[roomId];
    const queue = [
      room.baseImageUrl,
      room.effectImageUrl,
      ...room.compatibleStoneIds
        .map((id) => STONE_BY_ID[id]?.textureUrl)
        .filter((url): url is string => Boolean(url)),
    ].filter((url) => !this.loaded.has(url));

    if (queue.length === 0) {
      this.emit();
      return;
    }

    let cancelled = false;
    let index = 0;

    const pumpNext = () => {
      if (cancelled || index >= queue.length) {
        return;
      }
      // Load 2 textures per idle tick so UI interactions stay responsive
      const batch = queue.slice(index, index + 2);
      index += batch.length;

      Promise.allSettled(batch.map((url) => this.loadImage(url))).then(() => {
        if (!cancelled && index < queue.length) {
          scheduleNext();
        }
      });
    };

    const scheduleNext = () => {
      if (typeof window === "undefined") return;
      if (typeof window.requestIdleCallback === "function") {
        const handle = window.requestIdleCallback(() => pumpNext(), {
          timeout: 450,
        });
        this.cancelIdleTask = () => {
          cancelled = true;
          window.cancelIdleCallback(handle);
        };
      } else {
        const timer = globalThis.setTimeout(pumpNext, 32);
        this.cancelIdleTask = () => {
          cancelled = true;
          globalThis.clearTimeout(timer);
        };
      }
    };

    scheduleNext();
  }

  public getPrefetchSnapshot(roomId: RoomId = this.activePrefetchRoom): PrefetchSnapshot {
    const room = ROOMS[roomId];
    const stoneUrls = room.compatibleStoneIds
      .map((id) => STONE_BY_ID[id]?.textureUrl)
      .filter((url): url is string => Boolean(url));
    const cachedUrls = stoneUrls.filter((url) => this.loaded.has(url));

    return {
      roomId,
      totalStones: stoneUrls.length,
      cachedStones: cachedUrls.length,
      cachedUrls,
    };
  }

  public subscribe(listener: CacheListener): () => void {
    this.listeners.add(listener);
    listener(this.getPrefetchSnapshot(this.activePrefetchRoom));
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = this.getPrefetchSnapshot(this.activePrefetchRoom);
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

export const assetCache = new VisualizerAssetCache();
