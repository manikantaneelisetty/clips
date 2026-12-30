import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { assetCache } from "./assetCache";
import {
  ROOMS,
  RoomId,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  STONE_BY_ID,
  StoneSpec,
  SurfaceId,
} from "./catalog";
import {
  getOrCreateStoneTextures,
  getParticleSpriteTexture,
  pruneUnusedStoneTextures,
  releaseStoneTextureCache,
  retainStoneTextureCache,
  StoneTexturePair,
} from "./threeMaterials";
import {
  buildThreeRoom,
  BuiltThreeRoom,
  FLOOR_PLANE_DEPTH,
  FLOOR_PLANE_WIDTH,
} from "./threeRooms";
import { VisualizerSelection } from "./urlState";

export interface WebGLFeatureFlags {
  planarReflection: boolean;
  normalMaps: boolean;
  softShadows: boolean;
  ambientOcclusion: boolean;
  pathTracing: boolean;
  environmentMap: boolean;
  volumetricLight: boolean;
  particles: boolean;
  colorGrading: boolean;
}

export const DEFAULT_WEBGL_FEATURES: WebGLFeatureFlags = {
  planarReflection: true,
  normalMaps: true,
  softShadows: true,
  ambientOcclusion: true,
  pathTracing: true,
  environmentMap: true,
  volumetricLight: true,
  particles: true,
  colorGrading: true,
};

export interface RenderTelemetry {
  renderMs: number;
  roomId: string;
  bankoId: string;
  duvarId: string;
  zeminId: string;
  backend: "Three.js WebGL2";
  timestamp: number;
}

export interface CompareViewState {
  enabled: boolean;
  splitRatio: number;
}

interface AppliedSurfaceData {
  stone: StoneSpec;
  textures: StoneTexturePair;
}

const PARTICLE_COUNT = 110;
const FLOOR_TILE_PAIR_METERS = 2.4; // 2x2 tiles per canvas -> 1.2m x 1.2m square slabs
const SURFACE_IDS: readonly SurfaceId[] = ["banko", "duvar", "zemin"];

/**
 * Three.js 3D Architectural Stone Visualizer Engine.
 * Supports 3D PBR stone materials, Sobel normal maps, real-time planar floor
 * reflections (Reflector), soft shadows, environment map, volumetric shafts,
 * floating particles, raycast in-scene surface hover/click blink, and Compare split.
 */
export class VisualizerEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly maxAnisotropy: number;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly envTexture: THREE.Texture;
  private readonly pmremGenerator: THREE.PMREMGenerator;

  private readonly particles: THREE.Points;
  private readonly particlePositions: Float32Array;
  private readonly particleBasePositions: Float32Array;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  private roomCache = new Map<RoomId, BuiltThreeRoom>();
  private activeRoomId: RoomId | null = null;
  private activeRoom: BuiltThreeRoom | null = null;

  private appliedSurfaces: Partial<Record<SurfaceId, AppliedSurfaceData>> = {};
  private features: WebGLFeatureFlags = { ...DEFAULT_WEBGL_FEATURES };
  private compareState: CompareViewState = { enabled: false, splitRatio: 0.5 };
  private holdBeforeActive = false;

  private activeSurface: SurfaceId = "zemin";
  private blinkSurface: SurfaceId | null = null;
  private blinkStartedAt = 0;

  private onSurfaceClick?: (surfaceId: SurfaceId) => void;

  private pointerDownPos: { x: number; y: number } | null = null;
  private renderSequence = 0;
  private disposed = false;
  private rafHandle: number | null = null;
  private startedAt = performance.now();

  constructor(
    canvas: HTMLCanvasElement,
    callbacks?: {
      onSurfaceClick?: (surfaceId: SurfaceId) => void;
    },
  ) {
    this.canvas = canvas;
    this.onSurfaceClick = callbacks?.onSurfaceClick;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(SCENE_WIDTH, SCENE_HEIGHT, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.maxAnisotropy = Math.max(
      1,
      this.renderer.capabilities.getMaxAnisotropy(),
    );
    retainStoneTextureCache();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b1714);
    this.scene.fog = new THREE.FogExp2(0x1e1a16, 0.028);

    this.camera = new THREE.PerspectiveCamera(
      42,
      SCENE_WIDTH / SCENE_HEIGHT,
      0.1,
      45,
    );
    this.camera.position.set(0, 1.5, 4.5);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 6.2;
    this.controls.minPolarAngle = Math.PI * 0.38;
    this.controls.maxPolarAngle = Math.PI * 0.51;
    this.controls.minAzimuthAngle = -0.38;
    this.controls.maxAzimuthAngle = 0.38;

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = this.pmremGenerator.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    this.scene.environment = this.envTexture;

    // Seeded floating dust particles catching sunlight
    this.particlePositions = new Float32Array(PARTICLE_COUNT * 3);
    this.particleBasePositions = new Float32Array(PARTICLE_COUNT * 3);
    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      const px = (((i * 73 + 19) % 997) / 997 - 0.5) * 7.5;
      const py = 0.35 + (((i * 137 + 53) % 991) / 991) * 3.4;
      const pz = -3.4 + (((i * 43 + 11) % 997) / 997) * 4.2;
      this.particleBasePositions[i * 3] = px;
      this.particleBasePositions[i * 3 + 1] = py;
      this.particleBasePositions[i * 3 + 2] = pz;
      this.particlePositions[i * 3] = px;
      this.particlePositions[i * 3 + 1] = py;
      this.particlePositions[i * 3 + 2] = pz;
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(this.particlePositions, 3),
    );
    const pMat = new THREE.PointsMaterial({
      size: 0.055,
      map: getParticleSpriteTexture(),
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      color: 0xffe6bd,
    });
    this.particles = new THREE.Points(pGeo, pMat);
    this.scene.add(this.particles);

    this.bindPointerEvents();
    this.startLoop();
  }

  public setActiveSurface(surfaceId: SurfaceId): void {
    this.activeSurface = surfaceId;
  }

  public setCompareState(next: CompareViewState): void {
    this.compareState = next;
  }

  public setHoldBefore(hold: boolean): void {
    this.holdBeforeActive = hold;
  }

  public setFeatures(next: WebGLFeatureFlags): void {
    this.features = { ...next };
    this.syncFeatureFlagsToScene();
  }

  public resetCamera(): void {
    if (!this.activeRoom) return;
    this.camera.position.copy(this.activeRoom.cameraPos);
    this.controls.target.copy(this.activeRoom.cameraTarget);
    this.controls.update();
  }

  public async render(
    selection: VisualizerSelection,
  ): Promise<RenderTelemetry | null> {
    const seq = ++this.renderSequence;
    const startedAt = performance.now();

    const roomSpec = ROOMS[selection.oda];
    const bankoStone = STONE_BY_ID[selection.banko];
    const duvarStone = STONE_BY_ID[selection.duvar];
    const zeminStone = STONE_BY_ID[selection.zemin];
    if (!roomSpec || !bankoStone || !duvarStone || !zeminStone) {
      return null;
    }

    assetCache.prefetchRoomCategory(roomSpec.id);

    const previous = this.appliedSurfaces;
    const needBanko = previous.banko?.stone.id !== bankoStone.id;
    const needDuvar = previous.duvar?.stone.id !== duvarStone.id;
    const needZemin = previous.zemin?.stone.id !== zeminStone.id;

    const [bankoImg, duvarImg, zeminImg] = await Promise.all([
      needBanko
        ? assetCache.loadImage(bankoStone.textureUrl)
        : Promise.resolve(null),
      needDuvar
        ? assetCache.loadImage(duvarStone.textureUrl)
        : Promise.resolve(null),
      needZemin
        ? assetCache.loadImage(zeminStone.textureUrl)
        : Promise.resolve(null),
    ]);

    if (this.disposed || seq !== this.renderSequence) {
      return null;
    }

    this.ensureRoomMounted(roomSpec.id);

    this.appliedSurfaces = {
      banko:
        !needBanko && previous.banko
          ? previous.banko
          : {
              stone: bankoStone,
              textures: getOrCreateStoneTextures(
                bankoStone.textureUrl,
                bankoImg as HTMLImageElement,
                {
                  bookmatch: true,
                  normalStrength: bankoStone.normalStrength,
                  repeatX: 1,
                  repeatY: 1,
                  anisotropy: this.maxAnisotropy,
                },
              ),
            },
      duvar:
        !needDuvar && previous.duvar
          ? previous.duvar
          : {
              stone: duvarStone,
              textures: getOrCreateStoneTextures(
                duvarStone.textureUrl,
                duvarImg as HTMLImageElement,
                {
                  bookmatch: true,
                  normalStrength: duvarStone.normalStrength,
                  repeatX: 1,
                  repeatY: 1,
                  anisotropy: this.maxAnisotropy,
                },
              ),
            },
      zemin:
        !needZemin && previous.zemin
          ? previous.zemin
          : {
              stone: zeminStone,
              textures: getOrCreateStoneTextures(
                zeminStone.textureUrl,
                zeminImg as HTMLImageElement,
                {
                  floorTiles: true,
                  normalStrength: zeminStone.normalStrength,
                  repeatX: FLOOR_PLANE_WIDTH / FLOOR_TILE_PAIR_METERS,
                  repeatY: FLOOR_PLANE_DEPTH / FLOOR_TILE_PAIR_METERS,
                  anisotropy: this.maxAnisotropy,
                },
              ),
            },
    };

    const inUsePairs = new Set<StoneTexturePair>();
    for (const id of SURFACE_IDS) {
      const entry = this.appliedSurfaces[id];
      if (entry) {
        inUsePairs.add(entry.textures);
      }
    }
    pruneUnusedStoneTextures(inUsePairs);

    this.applyMaterialsState(false);
    this.syncFeatureFlagsToScene();
    this.renderSingleFrame();

    return {
      renderMs: Math.round((performance.now() - startedAt) * 10) / 10,
      roomId: roomSpec.id,
      bankoId: bankoStone.id,
      duvarId: duvarStone.id,
      zeminId: zeminStone.id,
      backend: "Three.js WebGL2",
      timestamp: Date.now(),
    };
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafHandle !== null) {
      window.cancelAnimationFrame(this.rafHandle);
      this.rafHandle = null;
    }

    this.canvas.removeEventListener("pointermove", this.handlePointerMove);
    this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
    this.canvas.removeEventListener("pointerup", this.handlePointerUp);
    this.canvas.removeEventListener("pointerleave", this.handlePointerLeave);

    this.controls.dispose();
    this.pmremGenerator.dispose();
    this.envTexture.dispose();
    this.particles.geometry.dispose();
    (this.particles.material as THREE.Material).dispose();

    for (const room of this.roomCache.values()) {
      room.floorReflector.dispose();
      const surfaceMatSet = new Set<THREE.Material>(
        SURFACE_IDS.map((id) => room.surfaceMaterials[id]),
      );
      room.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material)
            ? obj.material
            : [obj.material];
          for (const mat of mats) {
            if (!surfaceMatSet.has(mat)) {
              mat.dispose();
            }
          }
        }
      });
      for (const id of SURFACE_IDS) {
        room.surfaceMaterials[id].dispose();
      }
    }
    this.roomCache.clear();
    this.appliedSurfaces = {};
    releaseStoneTextureCache();
    this.renderer.dispose();
  }

  private ensureRoomMounted(roomId: RoomId): void {
    if (this.activeRoomId === roomId && this.activeRoom) {
      return;
    }

    if (this.activeRoom) {
      this.scene.remove(this.activeRoom.root);
    }

    let built = this.roomCache.get(roomId);
    if (!built) {
      built = buildThreeRoom(roomId);
      this.roomCache.set(roomId, built);
    }

    this.activeRoomId = roomId;
    this.activeRoom = built;
    this.scene.add(built.root);
    this.camera.position.copy(built.cameraPos);
    this.controls.target.copy(built.cameraTarget);
    this.controls.update();
  }

  private syncFeatureFlagsToScene(): void {
    const room = this.activeRoom;
    if (!room) return;

    this.scene.environment = this.features.environmentMap ? this.envTexture : null;
    this.renderer.shadowMap.enabled = this.features.softShadows;
    this.renderer.toneMapping = this.features.colorGrading
      ? THREE.ACESFilmicToneMapping
      : THREE.NoToneMapping;
    this.renderer.toneMappingExposure = this.features.colorGrading ? 1.05 : 1.0;

    for (const light of room.shadowLights) {
      light.castShadow = this.features.softShadows;
    }

    for (const vol of room.volumetricMeshes) {
      vol.visible = this.features.volumetricLight;
    }

    this.particles.visible = this.features.particles;
  }

  private applyMaterialsState(forceBeforeNeutral: boolean): void {
    const room = this.activeRoom;
    if (!room) return;

    const showPlanar = !forceBeforeNeutral && this.features.planarReflection;
    room.floorReflector.visible = showPlanar;

    for (const surfaceId of SURFACE_IDS) {
      const mat = room.surfaceMaterials[surfaceId];
      const applied = this.appliedSurfaces[surfaceId];

      if (forceBeforeNeutral || !applied) {
        mat.map = null;
        mat.normalMap = null;
        mat.color.setHex(0xd6d0c6);
        mat.roughness = 0.85;
        mat.clearcoat = 0;
        mat.opacity = 1;
        mat.transparent = false;
        mat.needsUpdate = true;
        continue;
      }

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
        // Keep floor stone rich & crisp while letting planar Reflector shine through polished marble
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
    }
  }

  private updateSurfaceHighlights(nowMs: number): void {
    const room = this.activeRoom;
    if (!room) return;

    const showRaw = this.holdBeforeActive || this.compareState.enabled;
    for (const surfaceId of SURFACE_IDS) {
      const mat = room.surfaceMaterials[surfaceId];
      if (showRaw) {
        mat.emissiveIntensity = 0;
        continue;
      }

      let intensity = 0;
      if (this.blinkSurface === surfaceId) {
        const elapsed = nowMs - this.blinkStartedAt;
        if (elapsed < 620) {
          const t = elapsed / 620;
          const pulse = Math.sin(t * Math.PI * 2.5) * (1 - t);
          intensity = Math.max(0, pulse) * 0.42;
        } else {
          this.blinkSurface = null;
        }
      }

      mat.emissiveIntensity = intensity;
    }
  }

  private renderSingleFrame(): void {
    const room = this.activeRoom;
    if (!room) return;

    const now = performance.now();
    const elapsedSec = (now - this.startedAt) / 1000;

    // Drift dust motes gently inside light cones
    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      const bx = this.particleBasePositions[i * 3];
      const by = this.particleBasePositions[i * 3 + 1];
      const bz = this.particleBasePositions[i * 3 + 2];
      this.particlePositions[i * 3] = bx + Math.sin(elapsedSec * 0.45 + i) * 0.12;
      this.particlePositions[i * 3 + 1] = ((by + elapsedSec * 0.08) % 3.6) + 0.2;
      this.particlePositions[i * 3 + 2] = bz + Math.cos(elapsedSec * 0.35 + i) * 0.08;
    }
    this.particles.geometry.attributes.position.needsUpdate = true;

    this.controls.update();

    if (this.holdBeforeActive) {
      this.applyMaterialsState(true);
      this.updateSurfaceHighlights(now);
      this.renderer.setScissorTest(false);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.compareState.enabled) {
      const splitPx = Math.round(
        SCENE_WIDTH * Math.max(0.05, Math.min(0.95, this.compareState.splitRatio)),
      );
      this.renderer.setScissorTest(true);

      // Left half: Before (neutral matte clay base)
      this.applyMaterialsState(true);
      this.updateSurfaceHighlights(now);
      this.renderer.setScissor(0, 0, splitPx, SCENE_HEIGHT);
      this.renderer.render(this.scene, this.camera);

      // Right half: After (full 3D Three.js stone materials + reflections + shadows)
      this.applyMaterialsState(false);
      this.updateSurfaceHighlights(now);
      this.renderer.setScissor(splitPx, 0, SCENE_WIDTH - splitPx, SCENE_HEIGHT);
      this.renderer.render(this.scene, this.camera);

      this.renderer.setScissorTest(false);
      return;
    }

    this.applyMaterialsState(false);
    this.updateSurfaceHighlights(now);
    this.renderer.setScissorTest(false);
    this.renderer.render(this.scene, this.camera);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      if (this.activeRoom) {
        this.renderSingleFrame();
      }
      this.rafHandle = window.requestAnimationFrame(tick);
    };
    this.rafHandle = window.requestAnimationFrame(tick);
  }

  private raycastSurface(clientX: number, clientY: number): SurfaceId | null {
    const room = this.activeRoom;
    if (!room) return null;

    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const targets = [
      ...room.surfaceMeshes.banko,
      ...room.surfaceMeshes.duvar,
      ...room.surfaceMeshes.zemin,
    ];
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length === 0) return null;

    const surfaceId = hits[0].object.userData.surfaceId as SurfaceId | undefined;
    return surfaceId ?? null;
  }

  private bindPointerEvents(): void {
    this.canvas.addEventListener("pointermove", this.handlePointerMove);
    this.canvas.addEventListener("pointerdown", this.handlePointerDown);
    this.canvas.addEventListener("pointerup", this.handlePointerUp);
    this.canvas.addEventListener("pointerleave", this.handlePointerLeave);
  }

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.compareState.enabled || this.holdBeforeActive) {
      this.canvas.style.cursor = "default";
      return;
    }

    const hit = this.raycastSurface(e.clientX, e.clientY);
    this.canvas.style.cursor = hit ? "pointer" : "grab";
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.pointerDownPos) return;
    const dist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y,
    );
    this.pointerDownPos = null;

    // Ignore drag-to-orbit gestures
    if (dist > 6 || this.compareState.enabled || this.holdBeforeActive) {
      return;
    }

    const hit = this.raycastSurface(e.clientX, e.clientY);
    if (!hit) return;

    this.activeSurface = hit;
    this.blinkSurface = hit;
    this.blinkStartedAt = performance.now();
    this.onSurfaceClick?.(hit);
  };

  private handlePointerLeave = (): void => {
    this.pointerDownPos = null;
  };
}
