import * as THREE from "three";

export interface StoneTexturePair {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
}

const stoneTextureCache = new Map<string, StoneTexturePair>();
let woodTexturePair: StoneTexturePair | null = null;
let particleSpriteTex: THREE.CanvasTexture | null = null;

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
      const ny = -dy;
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
  },
): StoneTexturePair {
  const key = `${url}|bm=${Boolean(options.bookmatch)}|ft=${Boolean(options.floorTiles)}|rx=${options.repeatX}|ry=${options.repeatY}`;
  const cached = stoneTextureCache.get(key);
  if (cached) {
    return cached;
  }

  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to allocate 2D canvas for Three.js stone texture.");
  }

  if (options.bookmatch) {
    // Left half normal, right half mirrored for symmetrical architectural bookmatch
    const half = size / 2;
    ctx.drawImage(img, 0, 0, half, size);
    ctx.save();
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, half, size);
    ctx.restore();
  } else {
    ctx.drawImage(img, 0, 0, size, size);
  }

  if (options.floorTiles) {
    // Subtle 2x2 large-format architectural tile seams & tonal micro-variation
    const tile = size / 2;
    ctx.fillStyle = "rgba(0, 0, 0, 0.035)";
    ctx.fillRect(0, tile, tile, tile);
    ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
    ctx.fillRect(tile, 0, tile, tile);

    ctx.strokeStyle = "rgba(45, 40, 35, 0.34)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(tile, 0);
    ctx.lineTo(tile, size);
    ctx.moveTo(0, tile);
    ctx.lineTo(size, tile);
    ctx.stroke();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1;
    ctx.strokeRect(1, 1, size - 2, size - 2);
  }

  const imgData = ctx.getImageData(0, 0, size, size);
  const normalMap = buildSobelNormalDataTexture(
    imgData.data,
    size,
    size,
    options.normalStrength,
    true,
  );
  normalMap.repeat.set(options.repeatX, options.repeatY);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(options.repeatX, options.repeatY);
  map.anisotropy = 8;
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
