# Natural Stone Visualizer

An interactive Next.js, TypeScript, Tailwind CSS, and HTML5 Canvas prototype for previewing natural stone slabs across architectural interior scenes (`Reception Lobby`, `Architectural Kitchen`, `Spa Bathroom`).

---

## Key Features

- **HTML5 Canvas Compositing (`lib/visualizer/engine.ts`)**: Composites base room geometry (`oda.webp`), clipped surface stone textures (`taslar/[stone_id].webp`) with fixture cutouts and directional shading, translucent onyx glow, and an illumination/backlighting overlay (`isik.webp`).
- **URL State Synchronization (`lib/visualizer/urlState.ts`)**: Deep-links active room and surface selections via `?oda=`, `?banko=`, and `?duvar=` search parameters (with `popstate` support).
- **Room-Category Pre-fetching (`lib/visualizer/assetCache.ts`)**: Pre-fetches compatible `.webp` stone textures for the active room during browser idle slices (`requestIdleCallback` with `setTimeout` fallback) to avoid visual pop-in when switching slabs.
- **Double-Buffered Comparison Mode (`components/StoneVisualizer.tsx`)**: Maintains separate offscreen base and composited buffers so dragging or toggling the split-screen compare view never re-composites stone textures.
- **Decoupled Accessibility (`aria-label`)**: Computes the `<canvas>` `aria-label` declaratively from React/URL state outside the canvas render loop.

---

## Project Structure

```text
app/
  globals.css                # Tailwind CSS v4 setup & custom scrollbar styles
  layout.tsx                 # Root layout & metadata
  page.tsx                   # Entry page rendering <StoneVisualizer />
components/
  StoneVisualizer.tsx        # Studio UI, URL sync, compare slider, diagnostics
lib/visualizer/
  assetCache.ts              # Image cache & room-scoped WebP pre-fetcher
  catalog.ts                 # Room specs, surface polygons/cutouts, stone catalog
  engine.ts                  # Offscreen double-buffered Canvas 2D compositor
  urlState.ts                # URLSearchParams parsing, serialization & aria-label
public/tasarla/
  lobi/oda.webp, isik.webp   # Reception Lobby base scene & lighting overlay
  mutfak/oda.webp, isik.webp # Architectural Kitchen base scene & lighting overlay
  banyo/oda.webp, isik.webp  # Spa Bathroom base scene & lighting overlay
  taslar/*.webp              # 8 natural stone textures (768x768 WebP)
```

---

## Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000` (or test a deep link such as `http://localhost:3000/?oda=banyo&banko=onyx-honey&duvar=verde-alpi`).

Production build & lint:

```bash
npm run lint
npm run build
npm run start
```

---

## Image Formats: What We Used vs. What Is Best

### 1. Which Image Format We Used
All visual layers in this prototype use **WebP (`.webp`)**:
- **Scene Base (`/tasarla/[room]/oda.webp`)**: `1280x720` opaque WebP images (~5.8 KB – 12.8 KB in this prototype) providing the architectural geometry and fixtures.
- **Effect / Illumination Layer (`/tasarla/[room]/isik.webp`)**: `1280x720` **RGBA WebP with alpha transparency** (~18.4 KB – 32.3 KB) composited via `screen` blending for backlighting and ambient light pools.
- **Stone Texture Maps (`/tasarla/taslar/[stone_id].webp`)**: `768x768` WebP slab textures (~16.5 KB – 31.5 KB each) tiled and clipped onto surface regions.

### 2. Which Image Format Is Best for This Workflow?
For an interactive 2D Canvas stone visualizer:

| Format | Alpha Support | File Size | Browser Decode Speed | Verdict |
| :--- | :--- | :--- | :--- | :--- |
| **WebP** | Yes (lossy + lossless alpha) | Small (25–35% smaller than PNG/JPEG) | Very fast across all modern browsers | **Best overall default** for Canvas compositing |
| **AVIF** | Yes | Smallest (often 20–40% smaller than WebP) | Slower CPU decode on large textures | **Best for static CDN bandwidth savings** if you use a WebP fallback and decode off-thread |
| **PNG** | Yes (lossless) | Very large (3–10x larger than WebP) | Fast | Too heavy for multi-stone pre-fetching |
| **JPEG** | **No** | Small | Fast | Cannot carry alpha for `isik` lighting/mask overlays |

**Recommendation:**
- **Keep `.webp` as the primary runtime format** (ideally lossy quality `82–90` for `oda.webp` and `taslar/*.webp`, and lossless or high-quality alpha WebP for `isik.webp` and any alpha masks). It supports transparency in one unified format, decodes quickly into `HTMLImageElement` / `ImageBitmap`, and keeps room-category pre-fetching lightweight.
- Optionally serve **`.avif` first with `.webp` fallback** if you move to photographic 2K/4K studio renders and want minimum network transfer, though WebP usually feels snappier during rapid stone swaps because of faster decode times.

---

## 2D Canvas Compositing vs. an Actual 3D Model (WebGL / Three.js / glTF)

Whether a real-time 3D model is "best" depends on your product goals:

### When 2D HTML5 Canvas + Pre-Rendered WebP Layers Is Better (Current Approach)
- **Instant Load & Universal Compatibility:** Requires only a few small `.webp` files (~100–300 KB total per scene) instead of multi-megabyte 3D meshes, HDRI environment maps, and normal/roughness PBR texture sets.
- **Photorealistic Architectural Lighting Out of the Box:** Pre-rendered studio scenes (from Blender, V-Ray, Corona, or photography) already have realistic global illumination, reflections, shadows, and ambient occlusion baked into `oda.webp` and `isik.webp`—matching that quality in real-time WebGL on mobile phones is difficult.
- **Zero GPU Battery Drain & High Accessibility:** Runs smoothly on low-end mobile devices and embedded webviews, and pairs cleanly with standard DOM UI and `aria-label` state.
- **Best for:** Landing pages, fast marketing configurators, fixed-camera interior presets (`lobi`, `mutfak`, `banyo`), and quick stone-slab comparisons.

### When an Actual 3D Model (Three.js / React Three Fiber + `.glb`/`.gltf`) Is Better
- **Free Camera Orbit & Zoom:** Customers need to rotate around a kitchen island, inspect edge profiles (beveled, mitered, waterfall), or zoom closely into bookmatched veining across corners.
- **Dynamic Lighting & Real-Time Reflections:** Users want to change time of day, toggle warm/cool LED temperatures, or switch between **Polished** (glossy mirror reflections) vs. **Honed/Matte** finishes dynamically using PBR roughness/normal/specular maps.
- **Custom Dimensions / CAD Layouts:** Users are configuring room dimensions, countertop shapes, or sink cutouts rather than previewing preset rooms.

### Practical Hybrid Recommendation
- For a **landing-page stone showcase** like this workflow, **keep the 2D Canvas + WebP layer pipeline** (and optionally add **perspective-warped texture mapping** or dedicated **surface alpha masks** per room if angled camera views are introduced).
- Only adopt **3D (`glTF` + PBR)** if clients specifically need **360° camera rotation, edge-profile inspection, or real-time finish/lighting controls**, or consider offering a 3D view strictly for an isolated slab/edge inspector while keeping fixed room scenes in fast 2D WebP.
