# Natural Stone Visualizer

An interactive Next.js, TypeScript, Tailwind CSS, and **Three.js (WebGL2)** 3D studio for previewing natural stone slabs across architectural interior rooms (`Kitchen`, `Hotel lobby`, `Bathroom`).

---

## Key Features

- **Three.js 3D Architectural Rooms (`lib/visualizer/threeRooms.ts`, `lib/visualizer/engine.ts`)**:
  - Builds interactive 3D rooms (`mutfak`, `lobi`, `banyo`) using procedural Three.js geometry, walnut cabinetry/paneling, black-mullion glass windows, 3D olive trees, warm LED coves, `PCFSoftShadowMap` directional sunlight, `RoomEnvironment` PMREM reflections, floating dust `THREE.Points` particles, volumetric light cones, and `ACESFilmicToneMapping`.
  - Uses a live Three.js `Reflector` underneath a semi-transparent `MeshPhysicalMaterial` floor (`zemin`) so the selected floor stone renders with real-time planar reflections and soft shadows.
- **Direct 3D Raycast Surface Selection (`THREE.Raycaster`)**: Clicking directly on the island/desk/vanity (`banko`), feature wall/backsplash (`duvar`), or floor (`zemin`) inside the 3D viewport triggers a subtle click blink and targets that surface for stone customization, with constrained `OrbitControls` drag-to-orbit.
- **Bookmatched & Tiled `.webp` Textures + Sobel Normal Maps (`lib/visualizer/threeMaterials.ts`)**: Converts pre-fetched `.webp` stone textures into Three.js `CanvasTexture` diffuse maps (bookmatched on `banko`/`duvar`, tiled with subtle grout seams on `zemin`) and tangent-space Sobel `DataTexture` normal maps.
- **URL State Synchronization (`lib/visualizer/urlState.ts`)**: Deep-links room and surface selections via `?oda=`, `?banko=`, `?duvar=`, and `?zemin=` search parameters.
- **Room-Category Pre-fetching (`lib/visualizer/assetCache.ts`)**: Pre-fetches `.webp` stone textures for the active room during browser idle slices (`requestIdleCallback` with `setTimeout` fallback).
- **Before / After & Compare Modes (`components/StoneVisualizer.tsx`)**: Supports both a **Before / after (press and hold)** overlay and a scissor-rendered **Compare** split slider, plus stone search and color-group filtering.
- **Decoupled Accessibility (`aria-label`)**: Computes the `<canvas>` `aria-label` declaratively from React/URL state outside the Three.js `requestAnimationFrame` loop.

---

## Project Structure

```text
app/
  globals.css                # Tailwind CSS v4 setup & warm linen theme styles
  layout.tsx                 # Root layout & metadata
  page.tsx                   # Entry page rendering <StoneVisualizer />
components/
  StoneVisualizer.tsx        # Warm-cream editorial UI, URL sync, filters, 3D diagnostics
lib/visualizer/
  assetCache.ts              # Image cache & room-scoped WebP pre-fetcher
  catalog.ts                 # Room specs, surface metadata, 12-stone catalog & color groups
  engine.ts                  # Three.js WebGLRenderer, OrbitControls, Raycaster & render loop
  threeMaterials.ts          # Bookmatched/tiled CanvasTexture & Sobel DataTexture normal maps
  threeRooms.ts              # Procedural 3D room meshes, Reflector floor & lighting setup
  urlState.ts                # URLSearchParams parsing, serialization & aria-label
public/tasarla/
  lobi/oda.webp, isik.webp   # Hotel lobby thumbnail & illumination assets
  mutfak/oda.webp, isik.webp # Kitchen thumbnail & illumination assets
  banyo/oda.webp, isik.webp  # Bathroom thumbnail & illumination assets
  taslar/*.webp              # 12 natural stone textures (1024x1024 WebP)
```

---

## Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000` (or test a deep link such as `http://localhost:3000/?oda=mutfak&banko=ancient-wood&duvar=ancient-wood&zemin=arabescato-corchia`).

Production lint, webpack build (`"build": "next build --webpack"`), and server start:

```bash
npm run lint
npm run build
npm run start
```

---

## Three.js Model Loading & Texture Application (and Console Diagnostics)

### Does This Project Load a `.glb` File?
**No.** This project does **not** use `GLTFLoader` or external `.glb`/`.gltf` files. Instead, all three architectural rooms (`mutfak`, `lobi`, `banyo`) are built procedurally in Three.js by `buildThreeRoom(roomId)` in `lib/visualizer/threeRooms.ts`, and stone textures are loaded as `.webp` images and applied directly to each surface's `THREE.MeshPhysicalMaterial`.

### 1. How Room Geometry & Surfaces Are Constructed (`lib/visualizer/threeRooms.ts`)
Each interactive mesh is registered with `userData.surfaceId` (`"banko" | "duvar" | "zemin"`) and bound to a dedicated `THREE.MeshPhysicalMaterial`:

```ts
// Floor Reflector + Stone Floor Mesh (y = 0)
const floorReflector = new Reflector(new THREE.PlaneGeometry(18, 16), {
  clipBias: 0.003,
  textureWidth: 1024,
  textureHeight: 1024,
  color: 0x999590,
});
floorReflector.rotation.x = -Math.PI / 2;
floorReflector.position.set(0, 0, -1.5);
root.add(floorReflector);

const floorMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(18, 16),
  surfaceMaterials.zemin,
);
floorMesh.rotation.x = -Math.PI / 2;
floorMesh.position.set(0, 0.004, -1.5);
floorMesh.receiveShadow = true;
registerSurfaceMesh(surfaceMeshes, "zemin", floorMesh);
root.add(floorMesh);
```

### 2. How `.webp` Stone Textures & Normal Maps Are Built (`lib/visualizer/threeMaterials.ts`)
Preloaded `HTMLImageElement`s from `assetCache.loadImage(...)` are drawn onto an offscreen canvas (`1024x512` with two 1:1 mirrored panels for bookmatched slabs, or `512x512` tiled with grout seams for floors), converted into a Sobel tangent-space `DataTexture` normal map (`THREE.NoColorSpace`), and wrapped into a `THREE.CanvasTexture`:

```ts
const shouldRepeat = options.repeatX !== 1 || options.repeatY !== 1;
const imgData = ctx.getImageData(0, 0, width, height);
const normalMap = buildSobelNormalDataTexture(
  imgData.data,
  width,
  height,
  options.normalStrength,
  shouldRepeat,
);
normalMap.repeat.set(options.repeatX, options.repeatY);

const map = new THREE.CanvasTexture(canvas);
map.colorSpace = THREE.SRGBColorSpace;
map.wrapS = shouldRepeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
map.wrapT = shouldRepeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
map.repeat.set(options.repeatX, options.repeatY);
map.anisotropy = 8;
map.needsUpdate = true;
```

### 3. How Textures Are Applied to Surfaces (`lib/visualizer/engine.ts`)
When a room or stone selection changes, `VisualizerEngine.render()` fetches the three `.webp` textures via `assetCache.loadImage(...)`, creates/fetches their cached Three.js texture pairs, and updates each surface's `MeshPhysicalMaterial` inside `applyMaterialsState()`:

```ts
// From VisualizerEngine.render()
const [bankoImg, duvarImg, zeminImg] = await Promise.all([
  assetCache.loadImage(bankoStone.textureUrl),
  assetCache.loadImage(duvarStone.textureUrl),
  assetCache.loadImage(zeminStone.textureUrl),
]);

this.ensureRoomMounted(roomSpec.id);

this.appliedSurfaces = {
  banko: {
    stone: bankoStone,
    textures: getOrCreateStoneTextures(bankoStone.textureUrl, bankoImg, {
      bookmatch: true,
      normalStrength: bankoStone.normalStrength,
      repeatX: 1,
      repeatY: 1,
    }),
  },
  duvar: {
    stone: duvarStone,
    textures: getOrCreateStoneTextures(duvarStone.textureUrl, duvarImg, {
      bookmatch: true,
      normalStrength: duvarStone.normalStrength,
      repeatX: 1,
      repeatY: 1,
    }),
  },
  zemin: {
    stone: zeminStone,
    textures: getOrCreateStoneTextures(zeminStone.textureUrl, zeminImg, {
      floorTiles: true,
      normalStrength: zeminStone.normalStrength,
      repeatX: FLOOR_PLANE_WIDTH / FLOOR_TILE_PAIR_METERS,
      repeatY: FLOOR_PLANE_DEPTH / FLOOR_TILE_PAIR_METERS,
    }),
  },
};
```

```ts
// From VisualizerEngine.applyMaterialsState()
const { stone, textures } = applied;
mat.map = textures.map;
mat.normalMap = this.features.normalMaps ? textures.normalMap : null;
mat.normalScale.set(
  stone.normalStrength * 0.35,
  stone.normalStrength * 0.35,
);
mat.color.setHex(stone.translucent ? 0xfff0d4 : 0xffffff);
mat.roughness = stone.roughness;
mat.clearcoat = stone.roughness < 0.25 ? 0.72 : 0.14;
mat.clearcoatRoughness = stone.roughness;
mat.envMapIntensity = this.features.environmentMap ? 1.15 : 0.15;

if (surfaceId === "zemin") {
  const floorOpacity = showPlanar
    ? Math.min(0.92, Math.max(0.76, 0.76 + stone.roughness * 0.42))
    : 1.0;
  mat.transparent = showPlanar;
  mat.opacity = floorOpacity;
} else {
  mat.transparent = false;
  mat.opacity = 1;
}
mat.needsUpdate = true;
```

### Browser Console Error Status
- Verified on the local production server (`http://localhost:3000`) built with `next build --webpack` across `Kitchen` (`mutfak`), `Hotel lobby` (`lobi`), and `Bathroom` (`banyo`): **0 browser console errors**, **0 WebGL/Three.js shader errors**, and **0 failed network requests**.
- **If you later integrate external `.glb` files via `GLTFLoader` and see browser console errors**, capture:
  1. The exact DevTools **Console** error stack (e.g., `404` on `.glb`/Draco decoder paths, `THREE.GLTFLoader` parse errors, or WebGL context loss),
  2. The **Network** status of the `.glb` and `/tasarla/taslar/*.webp` requests, and
  3. Your `loader.load(...)` traversal callback (ensuring `mesh.isMesh`, `material.map.colorSpace = THREE.SRGBColorSpace`, `material.needsUpdate = true`, and valid UV coordinates on the `.glb` meshes).

---

## Image Formats: What We Used vs. What Is Best

### 1. Which Image Format We Used
All static image assets use **WebP (`.webp`)**:
- **Room Thumbnails (`/tasarla/[room]/oda.webp`)** & **Effect Layers (`/tasarla/[room]/isik.webp`)**: `1280x720` WebP assets.
- **Stone Texture Maps (`/tasarla/taslar/[stone_id].webp`)**: `1024x1024` WebP slab textures applied as Three.js diffuse + generated Sobel normal maps.

### 2. Which Image Format Is Best for This Workflow?

| Format | Alpha Support | File Size | Browser Decode Speed | Verdict |
| :--- | :--- | :--- | :--- | :--- |
| **WebP** | Yes (lossy + lossless alpha) | Small (25–35% smaller than PNG/JPEG) | Very fast across all modern browsers | **Best overall default** for Three.js / Canvas textures |
| **AVIF** | Yes | Smallest (often 20–40% smaller than WebP) | Slower CPU decode on large textures | Good for CDN bandwidth savings with a WebP fallback |
| **PNG** | Yes (lossless) | Very large (3–10x larger than WebP) | Fast | Too heavy for multi-stone pre-fetching |
| **JPEG** | **No** | Small | Fast | No alpha channel for transparent overlays |

---

## 2D Canvas Compositing vs. Real-Time Three.js 3D

- **2D Canvas + Pre-Rendered WebP Layers**: Ideal when you want ultra-lightweight (~100–300 KB) marketing landing pages with pre-baked Blender/V-Ray/Corona photorealism and fixed camera angles.
- **Three.js 3D (Current Architecture)**: Better when users need **camera orbit**, **real-time `Reflector` planar floor reflections**, **dynamic `PCFSoftShadowMap` shadows**, **Sobel normal-map light response**, and **material swaps across 3D geometry** (`banko`, `duvar`, `zemin`).
