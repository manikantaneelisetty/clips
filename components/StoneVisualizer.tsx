"use client";

import {
  Check,
  Columns2,
  Copy,
  MousePointerClick,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { assetCache, PrefetchSnapshot } from "@/lib/visualizer/assetCache";
import {
  ROOM_LIST,
  ROOMS,
  RoomId,
  STONE_BY_ID,
  STONE_COLOR_FILTERS,
  StoneColorGroup,
  SurfaceId,
} from "@/lib/visualizer/catalog";
import {
  DEFAULT_WEBGL_FEATURES,
  RenderTelemetry,
  VisualizerEngine,
  WebGLFeatureFlags,
} from "@/lib/visualizer/engine";
import {
  buildVisualizerSearchParams,
  formatVisualizerAriaLabel,
  getDefaultSelection,
  parseVisualizerSearchParams,
  VisualizerSelection,
} from "@/lib/visualizer/urlState";

const WEBGL_PASS_LABELS: readonly {
  key: keyof WebGLFeatureFlags;
  label: string;
}[] = [
  { key: "planarReflection", label: "Planar Reflection" },
  { key: "normalMaps", label: "Normal Maps" },
  { key: "softShadows", label: "Soft Shadows" },
  { key: "ambientOcclusion", label: "Ambient Occlusion" },
  { key: "pathTracing", label: "Path Tracing GI" },
  { key: "environmentMap", label: "Environment Map" },
  { key: "volumetricLight", label: "Volumetric Light" },
  { key: "particles", label: "Particles" },
  { key: "colorGrading", label: "ACES Color Grade" },
];

export function StoneVisualizer() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<VisualizerEngine | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [selection, setSelection] = useState<VisualizerSelection>(() =>
    getDefaultSelection("mutfak"),
  );
  const [hasHydratedUrl, setHasHydratedUrl] = useState(false);
  const [activeSurface, setActiveSurface] = useState<SurfaceId>("zemin");

  const [searchQuery, setSearchQuery] = useState("");
  const [colorFilter, setColorFilter] = useState<"All" | StoneColorGroup>(
    "All",
  );

  const [compareEnabled, setCompareEnabled] = useState(false);
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [holdBeforeActive, setHoldBeforeActive] = useState(false);

  const [isRendering, setIsRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<RenderTelemetry | null>(null);
  const [prefetch, setPrefetch] = useState<PrefetchSnapshot>(() =>
    assetCache.getPrefetchSnapshot("mutfak"),
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [webglFeatures, setWebglFeatures] = useState<WebGLFeatureFlags>(() => ({
    ...DEFAULT_WEBGL_FEATURES,
  }));

  const activeRoom = ROOMS[selection.oda];

  const filteredStones = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeRoom.compatibleStoneIds
      .map((id) => STONE_BY_ID[id])
      .filter((stone) => {
        if (!stone) return false;
        if (
          colorFilter !== "All" &&
          !stone.colorGroups.includes(colorFilter)
        ) {
          return false;
        }
        if (
          q &&
          !stone.name.toLowerCase().includes(q) &&
          !stone.category.toLowerCase().includes(q) &&
          !stone.origin.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
  }, [activeRoom, colorFilter, searchQuery]);

  // Decoupled accessibility string: derived from state outside the 3D render loop.
  const canvasAriaLabel = useMemo(
    () => formatVisualizerAriaLabel(selection),
    [selection],
  );

  const queryString = useMemo(
    () => `?${buildVisualizerSearchParams(selection).toString()}`,
    [selection],
  );

  // Hydrate initial selection from window.location.search and listen to popstate.
  useEffect(() => {
    const syncFromUrl = () => {
      const parsed = parseVisualizerSearchParams(window.location.search);
      setSelection(parsed);
      setHasHydratedUrl(true);
    };

    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  // Push validated selection back to URL without reloading.
  useEffect(() => {
    if (!hasHydratedUrl) return;
    const nextSearch = `?${buildVisualizerSearchParams(selection).toString()}`;
    if (window.location.search !== nextSearch) {
      const nextUrl = `${window.location.pathname}${nextSearch}`;
      window.history.replaceState(null, "", nextUrl);
    }
  }, [selection, hasHydratedUrl]);

  // Subscribe to background room-category WebP pre-fetching progress.
  useEffect(() => {
    return assetCache.subscribe((snapshot) => {
      setPrefetch(snapshot);
    });
  }, []);

  // Initialize Three.js VisualizerEngine once the canvas mounts.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let engine: VisualizerEngine | null = null;
    try {
      engine = new VisualizerEngine(canvas, {
        onSurfaceClick: (surfaceId) => setActiveSurface(surfaceId),
      });
      engine.setActiveSurface("zemin");
      engineRef.current = engine;
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to initialize Three.js WebGL2 engine.";
      queueMicrotask(() => setRenderError(msg));
    }
    return () => {
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setActiveSurface(activeSurface);
  }, [activeSurface]);

  useEffect(() => {
    engineRef.current?.setFeatures(webglFeatures);
  }, [webglFeatures]);

  // Trigger Three.js scene & material update whenever selection changes.
  useEffect(() => {
    if (!hasHydratedUrl) return;
    const engine = engineRef.current;
    if (!engine) return;

    let active = true;
    setIsRendering(true);
    setRenderError(null);

    engine
      .render(selection)
      .then((metrics) => {
        if (!active) return;
        if (metrics) {
          setTelemetry(metrics);
        }
        setIsRendering(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setRenderError(
          err instanceof Error ? err.message : "Failed to render 3D scene.",
        );
        setIsRendering(false);
      });

    return () => {
      active = false;
    };
  }, [selection, hasHydratedUrl, retryCount]);

  useEffect(() => {
    engineRef.current?.setHoldBefore(holdBeforeActive);
  }, [holdBeforeActive]);

  useEffect(() => {
    engineRef.current?.setCompareState({
      enabled: compareEnabled,
      splitRatio,
    });
  }, [compareEnabled, splitRatio]);

  const handleRoomChange = useCallback((roomId: RoomId) => {
    setSelection(getDefaultSelection(roomId));
  }, []);

  const handleStoneSelect = useCallback(
    (stoneId: string) => {
      setSelection((prev) => ({
        ...prev,
        [activeSurface]: stoneId,
      }));
    },
    [activeSurface],
  );

  const handleReset = useCallback(() => {
    setSelection(getDefaultSelection(selection.oda));
    setCompareEnabled(false);
    setSplitRatio(0.5);
    setWebglFeatures({ ...DEFAULT_WEBGL_FEATURES });
    engineRef.current?.resetCamera();
  }, [selection.oda]);

  const toggleWebglFeature = useCallback((key: keyof WebGLFeatureFlags) => {
    setWebglFeatures((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  }, []);

  const handleCopyDeepLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Clipboard API may be unavailable in non-secure contexts
    }
  }, []);

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0) return;
    const next = Math.max(
      0.05,
      Math.min(0.95, (clientX - rect.left) / rect.width),
    );
    setSplitRatio(next);
  }, []);

  useEffect(() => {
    if (!isDraggingSplit) return;
    const handleMove = (e: PointerEvent) => updateSplitFromClientX(e.clientX);
    const handleUp = () => setIsDraggingSplit(false);

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [isDraggingSplit, updateSplitFromClientX]);

  const currentSurfaceStoneId = selection[activeSurface];
  const activeSurfaceConfig = activeRoom.surfaces[activeSurface];
  const surfaceList: readonly SurfaceId[] = ["banko", "duvar", "zemin"];

  return (
    <div className="mx-auto flex min-h-screen max-w-[1400px] flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      {/* Editorial Top Bar */}
      <header className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
        <div>
          <h1 className="font-editorial text-3xl font-normal tracking-tight text-[#221e1a] sm:text-4xl">
            Preview natural stone{" "}
            <span className="italic text-[#7c623d]">in the space.</span>
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-[#6f685f] sm:text-sm">
            Click any surface in the 3D scene to design your space.
          </p>
          <button
            type="button"
            onClick={handleCopyDeepLink}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#d6cec1] bg-white/75 px-3.5 py-1.5 text-xs font-medium text-[#3b352e] transition hover:border-[#7c623d] hover:bg-white"
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-700" />
                <span>Link copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#7c623d]" />
                <span>Share link</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Horizontal Room Thumbnail Selector */}
      <nav
        role="tablist"
        aria-label="Interior 3D Scenes"
        className="flex flex-wrap items-start gap-3"
      >
        {ROOM_LIST.map((room) => {
          const selected = room.id === selection.oda;
          return (
            <button
              key={room.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => handleRoomChange(room.id)}
              className="group flex w-36 flex-col items-start text-left sm:w-44"
            >
              <div
                className={`aspect-[16/10] w-full overflow-hidden rounded-xl border-2 bg-[#e8e1d5] transition ${
                  selected
                    ? "border-[#7c623d] shadow-sm"
                    : "border-[#ddd5c8] group-hover:border-[#b3a591]"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={room.baseImageUrl}
                  alt={room.name}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              </div>
              <span
                className={`mt-1.5 text-xs transition ${
                  selected
                    ? "font-semibold text-[#221e1a]"
                    : "font-normal text-[#6f685f] group-hover:text-[#221e1a]"
                }`}
              >
                {room.name}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Main 2-Column Studio Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Three.js 3D Viewport */}
        <section className="flex flex-col gap-2.5 lg:col-span-8">
          <div
            ref={stageRef}
            className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-[#ddd5c8] bg-[#1b1714] shadow-md"
          >
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={canvasAriaLabel}
              className="block h-full w-full object-cover"
            />

            {/* Active Surface Hint Pill */}
            {!compareEnabled && !holdBeforeActive && (
              <div className="pointer-events-none absolute top-3.5 right-3.5 z-10 inline-flex items-center gap-1.5 rounded-full bg-[#1e1b18]/75 px-3 py-1 text-[11px] text-[#f5f1ea] backdrop-blur-md">
                <MousePointerClick className="h-3.5 w-3.5 text-[#d6b372]" />
                <span>
                  Editing: {activeSurfaceConfig.label} • Drag to orbit
                </span>
              </div>
            )}

            {/* Before / After Press-and-Hold Pill */}
            {!compareEnabled && (
              <button
                type="button"
                onPointerDown={() => setHoldBeforeActive(true)}
                onPointerUp={() => setHoldBeforeActive(false)}
                onPointerLeave={() => setHoldBeforeActive(false)}
                onPointerCancel={() => setHoldBeforeActive(false)}
                onKeyDown={(e) => {
                  if (e.key === " " || e.key === "Enter") {
                    e.preventDefault();
                    setHoldBeforeActive(true);
                  }
                }}
                onKeyUp={() => setHoldBeforeActive(false)}
                className={`absolute right-3.5 bottom-3.5 z-20 inline-flex select-none items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] backdrop-blur-md transition ${
                  holdBeforeActive
                    ? "bg-[#7c623d] text-white"
                    : "bg-[#1e1b18]/80 text-[#f5f1ea] hover:bg-[#1e1b18]"
                }`}
              >
                <strong className="font-semibold">Before / after</strong>
                <span className="opacity-80">press and hold</span>
              </button>
            )}

            {/* Compare Split Handle & Labels */}
            {compareEnabled && (
              <>
                <div className="pointer-events-none absolute top-4 left-4 z-20 rounded-full bg-[#1e1b18]/80 px-3 py-1 text-[11px] font-medium text-[#f5f1ea] backdrop-blur-md">
                  Before (Base 3D Model)
                </div>
                <div className="pointer-events-none absolute top-4 right-4 z-20 rounded-full bg-[#7c623d]/90 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-md">
                  After (3D Stone + Reflections)
                </div>

                <div
                  style={{ left: `${splitRatio * 100}%` }}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setIsDraggingSplit(true);
                  }}
                  role="slider"
                  tabIndex={0}
                  aria-label="Comparison split position"
                  aria-valuemin={5}
                  aria-valuemax={95}
                  aria-valuenow={Math.round(splitRatio * 100)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowLeft") {
                      setSplitRatio((r) => Math.max(0.05, r - 0.05));
                    } else if (e.key === "ArrowRight") {
                      setSplitRatio((r) => Math.min(0.95, r + 0.05));
                    }
                  }}
                  className="absolute inset-y-0 z-20 -ml-4 flex w-8 cursor-ew-resize items-center justify-center focus:outline-none"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#7c623d] bg-[#f4efe6] text-[#221e1a] shadow-lg">
                    <Columns2 className="h-4 w-4" />
                  </div>
                </div>
              </>
            )}

            {isRendering && (
              <div className="pointer-events-none absolute top-3.5 left-3.5 z-20 rounded-full bg-[#1e1b18]/75 px-3 py-1 text-[11px] text-[#f5f1ea] backdrop-blur-md">
                Applying 3D material...
              </div>
            )}

            {renderError && (
              <div className="absolute inset-x-4 bottom-4 z-20 flex items-center justify-between gap-3 rounded-xl border border-red-400/50 bg-red-950/90 px-4 py-3 text-xs text-red-100 backdrop-blur-md">
                <span>{renderError}</span>
                <button
                  type="button"
                  onClick={() => setRetryCount((n) => n + 1)}
                  className="shrink-0 rounded-lg border border-red-300/40 bg-red-900/70 px-2.5 py-1 font-medium text-white hover:bg-red-800"
                >
                  Retry
                </button>
              </div>
            )}
          </div>

          {/* Caption & Compact 3D Tools Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs text-[#6f685f]">
            <p>
              The visualization is illustrative; every natural stone slab is one
              of a kind. Click directly on any 3D surface to customize it.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-pressed={compareEnabled}
                onClick={() => setCompareEnabled((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  compareEnabled
                    ? "border-[#7c623d] bg-[#7c623d] text-white"
                    : "border-[#d4ccc0] bg-white/70 text-[#3b352e] hover:border-[#7c623d]"
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span>{compareEnabled ? "Exit Compare" : "Compare"}</span>
              </button>

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#d4ccc0] bg-white/70 px-3 py-1 text-xs font-medium text-[#3b352e] transition hover:border-[#7c623d]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>

              <button
                type="button"
                onClick={() => setShowDiagnostics((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#d4ccc0] bg-white/70 px-3 py-1 text-xs font-medium text-[#3b352e] transition hover:border-[#7c623d]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>3D Engine</span>
              </button>
            </div>
          </div>

          {/* Collapsible Three.js WebGL2 Diagnostics & Pass Toggles */}
          {showDiagnostics && (
            <div className="space-y-3 rounded-2xl border border-[#ddd5c8] bg-white/65 p-4 text-xs text-[#3b352e]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-wider text-[#6f685f] uppercase">
                  Three.js 3D Rendering Passes
                </span>
                <span className="font-mono text-[11px] text-[#6f685f]">
                  {telemetry ? `${telemetry.backend} • ${telemetry.renderMs} ms` : "Three.js WebGL2"} •{" "}
                  {prefetch.cachedStones}/{prefetch.totalStones} cached
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {WEBGL_PASS_LABELS.map(({ key, label }) => {
                  const active = webglFeatures[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleWebglFeature(key)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        active
                          ? "border-[#7c623d] bg-[#7c623d] text-white"
                          : "border-[#d4ccc0] bg-white text-[#6f685f] hover:border-[#7c623d]"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                <div className="rounded-xl border border-[#e3dcd0] bg-[#f8f5ef] p-2.5">
                  <div className="text-[10px] font-semibold tracking-wider text-[#7a7165] uppercase">
                    URL State Sync
                  </div>
                  <div className="mt-1 font-mono text-[11px] break-all text-[#6b5332]">
                    {queryString}
                  </div>
                </div>
                <div className="rounded-xl border border-[#e3dcd0] bg-[#f8f5ef] p-2.5">
                  <div className="text-[10px] font-semibold tracking-wider text-[#7a7165] uppercase">
                    Decoupled Canvas aria-label
                  </div>
                  <div className="mt-1 text-[11px] text-[#3b352e]">
                    &ldquo;{canvasAriaLabel}&rdquo;
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Right Column: SURFACES + CHOOSE A STONE FOR <SURFACE> */}
        <aside className="flex flex-col gap-5 lg:col-span-4">
          {/* SURFACES */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-[11px] font-semibold tracking-[0.16em] text-[#7a7165] uppercase">
                Surfaces
              </h2>
              <span className="text-[11px] text-[#7a7165]">
                Click in 3D view to select
              </span>
            </div>

            <div className="flex flex-col gap-2">
              {surfaceList.map((surfaceId) => {
                const cfg = activeRoom.surfaces[surfaceId];
                const stone = STONE_BY_ID[selection[surfaceId]];
                const isSelected = activeSurface === surfaceId;
                return (
                  <div
                    key={surfaceId}
                    data-surface-card={surfaceId}
                    className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 transition ${
                      isSelected
                        ? "border-[#7c623d] bg-[#ede6da]/80 shadow-xs"
                        : "border-[#ddd5c8] bg-white/55"
                    }`}
                  >
                    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-[#d6cec1] bg-[#e8e1d5]">
                      {stone && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={stone.textureUrl}
                          alt={stone.name}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-semibold tracking-[0.12em] text-[#7a7165] uppercase">
                        {cfg.label}
                      </div>
                      <div className="font-editorial truncate text-base text-[#221e1a]">
                        {stone?.name}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* CHOOSE A STONE FOR <ACTIVE SURFACE> */}
          <div className="flex flex-col gap-3">
            <h2 className="text-[11px] font-semibold tracking-[0.16em] text-[#7a7165] uppercase">
              Choose a stone for{" "}
              <span className="text-[#221e1a]">{activeSurfaceConfig.label}</span>
            </h2>

            {/* Search Input */}
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8c8377]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search stones"
                aria-label="Search stones"
                className="w-full rounded-full border border-[#d4ccc0] bg-white/75 py-2 pr-4 pl-9 text-xs text-[#221e1a] placeholder:text-[#8c8377] focus:border-[#7c623d] focus:outline-none"
              />
            </div>

            {/* Color Filter Pills */}
            <div className="flex flex-wrap gap-1.5">
              {STONE_COLOR_FILTERS.map((group) => {
                const active = colorFilter === group;
                return (
                  <button
                    key={group}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setColorFilter(group)}
                    className={`rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                      active
                        ? "border-[#1f1c18] bg-[#1f1c18] text-white"
                        : "border-[#d4ccc0] bg-transparent text-[#4e473e] hover:border-[#7c623d] hover:bg-white/60"
                    }`}
                  >
                    {group}
                  </button>
                );
              })}
            </div>

            {/* 3-Column Stone Swatch Grid */}
            <div className="stone-scroll grid max-h-[390px] grid-cols-3 gap-2.5 overflow-y-auto pr-1">
              {filteredStones.map((stone) => {
                const isApplied = currentSurfaceStoneId === stone.id;
                return (
                  <button
                    key={stone.id}
                    type="button"
                    onClick={() => handleStoneSelect(stone.id)}
                    className="group flex flex-col items-start text-left"
                  >
                    <div
                      className={`aspect-square w-full overflow-hidden rounded-lg border-2 bg-[#e8e1d5] transition ${
                        isApplied
                          ? "border-[#7c623d] ring-1 ring-[#7c623d]"
                          : "border-[#ddd5c8] group-hover:border-[#9e8766]"
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={stone.textureUrl}
                        alt={stone.name}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    </div>
                    <span
                      className={`mt-1 line-clamp-1 text-[11px] ${
                        isApplied
                          ? "font-semibold text-[#221e1a]"
                          : "font-normal text-[#4e473e] group-hover:text-[#221e1a]"
                      }`}
                    >
                      {stone.name}
                    </span>
                  </button>
                );
              })}
              {filteredStones.length === 0 && (
                <div className="col-span-3 py-6 text-center text-xs text-[#7a7165]">
                  No stones match your filter.
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
