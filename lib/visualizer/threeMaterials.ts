import * as THREE from "three";

export interface StoneTexturePair {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
}

const stoneTextureCache = new Map<string, StoneTexturePair>();
let woodTexturePair: StoneTexturePair | null = null;
let particleSpriteTex: THREE.CanvasTexture | null = null;
let activeTextureCacheUsers = 0;

export function retainStoneTextureCache(): void {
  activeTextureCacheUsers += 1;
}

export function pruneUnusedStoneTextures(
  activePairs: ReadonlySet<StoneTexturePair>,
  maxCached = 18,
): void {
  if (stoneTextureCache.size <= maxCached) {
    return;
  }

  for (const [key, pair] of stoneTextureCache.entries()) {
    if (stoneTextureCache.size <= maxCached) {
      break;
    }
    if (activePairs.has(pair)) {
      continue;
    }
    pair.map.dispose();
    pair.normalMap.dispose();
    stoneTextureCache.delete(key);
  }
}

export function releaseStoneTextureCache(): void {
  activeTextureCacheUsers = Math.max(0, activeTextureCacheUsers - 1);
  if (activeTextureCacheUsers > 0) {
    return;
  }

  for (const pair of stoneTextureCache.values()) {
    pair.map.dispose();
    pair.normalMap.dispose();
  }
  stoneTextureCache.clear();

  if (woodTexturePair) {
    woodTexturePair.map.dispose();
    woodTexturePair.normalMap.dispose();
    woodTexturePair = null;
  }

  if (particleSpriteTex) {
    particleSpriteTex.dispose();
    particleSpriteTex = null;
  }
}

/**
 * Generates a tangent-space normal map from an RGBA ImageData luminance buffer
 * via Sobel filtering so veins, pores, and tile grout seams catch 3D light.
 */
function buildSobelNormalDataTexture(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  strength: number,
  repeat: boolean,
): THREE.DataTexture {
  const normalData = new Uint8Array(width * height * 4);
  const lumaAt = (x: number, y: number): number => {
    const cx = ((x % width) + width) % width;
    const cy = ((y % height) + height) % height;
    const idx = (cy * width + cx) * 4;
    return (
      0.2126 * pixels[idx] +
      0.7152 * pixels[idx + 1] +
      0.0722 * pixels[idx + 2]
    ) / 255;
  };

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const tl = lumaAt(x - 1, y - 1);
      const t = lumaAt(x, y - 1);
      const tr = lumaAt(x + 1, y - 1);
      const l = lumaAt(x - 1, y);
      const r = lumaAt(x + 1, y);
      const bl = lumaAt(x - 1, y + 1);
      const b = lumaAt(x, y + 1);
      const br = lumaAt(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;

      const nx = -dx;
      const ny = dy;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;

      const outIdx = (y * width + x) * 4;
      normalData[outIdx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      normalData[outIdx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      normalData[outIdx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      normalData[outIdx + 3] = 255;
    }
  }

  const normalTex = new THREE.DataTexture(
    normalData,
    width,
    height,
    THREE.RGBAFormat,
  );
  normalTex.colorSpace = THREE.NoColorSpace;
  // Match CanvasTexture's flipY = true so diffuse and normal maps share identical UV orientation
  normalTex.flipY = true;
  normalTex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  normalTex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  normalTex.needsUpdate = true;
  return normalTex;
}

/**
 * Converts a preloaded WebP HTMLImageElement into a Three.js diffuse map +
 * Sobel normal map, optionally mirrored as a bookmatched slab or tiled with
 * subtle architectural floor grout lines.
 */
export function getOrCreateStoneTextures(
  url: string,
  img: HTMLImageElement,
  options: {
    bookmatch?: boolean;
    floorTiles?: boolean;
    normalStrength: number;
    repeatX: number;
    repeatY: number;
    anisotropy?: number;
  },
): StoneTexturePair {
  const key = `${url}|bm=${Boolean(options.bookmatch)}|ft=${Boolean(options.floorTiles)}|ns=${options.normalStrength}|rx=${options.repeatX}|ry=${options.repeatY}`;
  const cached = stoneTextureCache.get(key);
  if (cached) {
    return cached;
  }

  // Bookmatched slabs place two 1:1 mirrored panels side-by-side (2:1 canvas)
  // so diagonal veins meet continuously across the center seam without squishing.
  const slabHeight = 512;
  const width = options.bookmatch ? slabHeight * 2 : slabHeight;
  const height = slabHeight;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to allocate 2D canvas for Three.js stone texture.");
  }

  if (options.bookmatch) {
    const half = width / 2;
    ctx.drawImage(img, 0, 0, half, height);
    ctx.save();
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, half, height);
    ctx.restore();
  } else {
    ctx.drawImage(img, 0, 0, width, height);
  }

  if (options.floorTiles) {
    // Whisper-subtle 2x2 architectural slab joints without artificial dark grid lines
    const tileX = width / 2;
    const tileY = height / 2;
    ctx.fillStyle = "rgba(0, 0, 0, 0.014)";
    ctx.fillRect(0, tileY, tileX, tileY);
    ctx.fillStyle = "rgba(255, 255, 255, 0.014)";
    ctx.fillRect(tileX, 0, tileX, tileY);

    ctx.strokeStyle = "rgba(55, 50, 44, 0.14)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(tileX, 0);
    ctx.lineTo(tileX, height);
    ctx.moveTo(0, tileY);
    ctx.lineTo(width, tileY);
    ctx.stroke();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 0.8;
    ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
  }

  const anisotropy = Math.max(1, options.anisotropy ?? 4);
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
  normalMap.anisotropy = anisotropy;

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = shouldRepeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  map.wrapT = shouldRepeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  map.repeat.set(options.repeatX, options.repeatY);
  map.anisotropy = anisotropy;
  map.needsUpdate = true;

  const pair = { map, normalMap };
  stoneTextureCache.set(key, pair);
  return pair;
}

/**
 * Generates warm architectural walnut wood-grain diffuse + normal maps.
 */
export function getWalnutWoodTextures(): StoneTexturePair {
  if (woodTexturePair) return woodTexturePair;

  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to allocate canvas for wood texture.");
  }

  const imgData = ctx.createImageData(size, size);
  const d = imgData.data;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const wave =
        Math.sin(x * 0.28 + Math.sin(y * 0.045) * 3.2) * 0.5 + 0.5;
      const fine = Math.sin(x * 0.85 + y * 0.03) * 0.5 + 0.5;
      const plank = Math.floor(x / 64) % 2 === 0 ? 0.96 : 1.04;
      const seam = x % 64 < 2 ? 0.45 : 1.0;
      const t = wave * 0.65 + fine * 0.35;

      const idx = (y * size + x) * 4;
      d[idx] = Math.round((56 + t * 34) * plank * seam);
      d[idx + 1] = Math.round((39 + t * 24) * plank * seam);
      d[idx + 2] = Math.round((27 + t * 16) * plank * seam);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const normalMap = buildSobelNormalDataTexture(d, size, size, 1.4, true);
  normalMap.repeat.set(2, 2);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.needsUpdate = true;

  woodTexturePair = { map, normalMap };
  return woodTexturePair;
}

export function getParticleSpriteTexture(): THREE.CanvasTexture {
  if (particleSpriteTex) return particleSpriteTex;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to allocate particle sprite canvas.");
  }
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255, 245, 224, 1)");
  grad.addColorStop(0.35, "rgba(255, 232, 188, 0.55)");
  grad.addColorStop(1, "rgba(255, 220, 160, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  particleSpriteTex = new THREE.CanvasTexture(canvas);
  particleSpriteTex.needsUpdate = true;
  return particleSpriteTex;
}
