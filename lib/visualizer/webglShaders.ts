export const FULLSCREEN_QUAD_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_pos;
out vec2 v_uv;

void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

/**
 * Pass 1: PBR Stone Compositing + Sobel Normal Maps + Environment Map + Soft Shadows.
 * Note: WebGL texture(sampler, uv) has uv.y = 0 at bottom-left, whereas HTML/Canvas
 * images are uploaded with UNPACK_FLIP_Y_WEBGL = true so v_uv.y = 1 is top of room.
 */
export const SCENE_PBR_FRAG = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_baseMap;
uniform sampler2D u_effectMap;
uniform sampler2D u_maskMap;   // R: banko, G: duvar, B: countertop (with R) or zemin floor (without R/G)
uniform sampler2D u_bankoTex;
uniform sampler2D u_duvarTex;
uniform sampler2D u_zeminTex;

uniform vec2 u_resolution;
uniform vec2 u_bankoScale;
uniform vec2 u_duvarScale;
uniform vec2 u_zeminScale;
uniform float u_bankoRoughness;
uniform float u_duvarRoughness;
uniform float u_zeminRoughness;
uniform float u_bankoNormalStr;
uniform float u_duvarNormalStr;
uniform float u_zeminNormalStr;
uniform float u_bankoTranslucent;
uniform float u_duvarTranslucent;
uniform float u_zeminTranslucent;

uniform vec2 u_light0;
uniform vec2 u_light1;
uniform vec2 u_light2;
uniform float u_floorY;
uniform float u_counterY;

uniform float u_enableNormalMap;
uniform float u_enableEnvMap;
uniform float u_enableSoftShadows;
uniform float u_enableAO;

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float tileHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

// Bookmatched architectural slab UV (mirrors left & right halves symmetrically across x=0.5)
vec2 bookmatchUv(vec2 uv, vec2 scale, bool quadMatch) {
  float bx = abs(uv.x - 0.5) * scale.x;
  float by = quadMatch ? abs(uv.y - 0.68) * scale.y : uv.y * scale.y;
  return vec2(bx, by);
}

// Procedural architectural studio environment map evaluated in reflection space
vec3 sampleEnvironmentMap(vec3 R, float roughness) {
  float skyT = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 floorDark = vec3(0.055, 0.05, 0.045);
  vec3 midWarm = vec3(0.20, 0.17, 0.14);
  vec3 studioCeil = vec3(0.55, 0.49, 0.40);
  vec3 baseEnv = mix(floorDark, midWarm, smoothstep(0.12, 0.55, skyT));
  baseEnv = mix(baseEnv, studioCeil, smoothstep(0.55, 0.96, skyT));

  // Architectural softbox strips in upper studio hemisphere
  float strip1 = exp(-pow((R.x + 0.42) * 5.0, 2.0)) * smoothstep(0.25, 0.85, R.y);
  float strip2 = exp(-pow((R.x - 0.42) * 5.0, 2.0)) * smoothstep(0.25, 0.85, R.y);
  float horizonGlow = exp(-pow(R.y * 4.5, 2.0)) * 0.25;

  vec3 softbox = vec3(1.15, 0.98, 0.76) * (strip1 + strip2) * mix(1.25, 0.28, roughness);
  return baseEnv + softbox + vec3(0.32, 0.26, 0.18) * horizonGlow;
}

// Compute tangent-space normal map from WebP stone luminance via Sobel filter
vec3 computeSobelNormal(sampler2D tex, vec2 uv, float strength) {
  vec2 texel = vec2(1.0 / 768.0);
  float tl = luma(texture(tex, uv + vec2(-texel.x,  texel.y)).rgb);
  float t  = luma(texture(tex, uv + vec2(0.0,       texel.y)).rgb);
  float tr = luma(texture(tex, uv + vec2( texel.x,  texel.y)).rgb);
  float l  = luma(texture(tex, uv + vec2(-texel.x,  0.0)).rgb);
  float r  = luma(texture(tex, uv + vec2( texel.x,  0.0)).rgb);
  float bl = luma(texture(tex, uv + vec2(-texel.x, -texel.y)).rgb);
  float b  = luma(texture(tex, uv + vec2(0.0,      -texel.y)).rgb);
  float br = luma(texture(tex, uv + vec2( texel.x, -texel.y)).rgb);

  float dx = (tr + 2.0 * r + br) - (tl + 2.0 * l + bl);
  float dy = (bl + 2.0 * b + br) - (tl + 2.0 * t + tr);
  return normalize(vec3(-dx * strength, -dy * strength, 1.0));
}

// Dedicated Ambient Occlusion pass: darkens wall corners, floor contacts & ceiling soffits
float computeAmbientOcclusion(vec2 uv, vec4 maskSample, float zeminMask, float isCountertop) {
  float ao = 1.0;

  // 1. Floor-to-wall & floor-to-furniture corner ambient occlusion
  if (zeminMask > 0.05) {
    float wallProx = 0.0;
    vec2 stepUv = vec2(0.012, 0.016);
    wallProx += texture(u_maskMap, clamp(uv + vec2(0.0, stepUv.y), 0.0, 1.0)).b;
    wallProx += texture(u_maskMap, clamp(uv + vec2(0.0, stepUv.y * 2.0), 0.0, 1.0)).b;
    wallProx += texture(u_maskMap, clamp(uv + vec2( stepUv.x, 0.0), 0.0, 1.0)).b;
    wallProx += texture(u_maskMap, clamp(uv + vec2(-stepUv.x, 0.0), 0.0, 1.0)).b;
    float cornerAO = smoothstep(2.1, 4.0, wallProx);
    ao *= mix(0.68, 1.0, cornerAO);
  }

  // 2. Wall-to-wood/soffit recessed corner AO
  if (maskSample.g > 0.15) {
    float wallEdge = 0.0;
    vec2 stepUv = vec2(0.008, 0.012);
    wallEdge += texture(u_maskMap, clamp(uv + vec2( stepUv.x, 0.0), 0.0, 1.0)).g;
    wallEdge += texture(u_maskMap, clamp(uv + vec2(-stepUv.x, 0.0), 0.0, 1.0)).g;
    wallEdge += texture(u_maskMap, clamp(uv + vec2(0.0,  stepUv.y), 0.0, 1.0)).g;
    wallEdge += texture(u_maskMap, clamp(uv + vec2(0.0, -stepUv.y), 0.0, 1.0)).g;
    ao *= mix(0.72, 1.0, smoothstep(2.2, 4.0, wallEdge));
  }

  // 3. Monolith overhang lip crevice AO
  if (maskSample.r > 0.2 && isCountertop < 0.2) {
    float lipOcc = 0.0;
    for (int i = 1; i <= 4; i++) {
      float dy = float(i) * 0.0035;
      vec4 s = texture(u_maskMap, clamp(uv + vec2(0.0, dy), 0.0, 1.0));
      lipOcc += s.r * s.b;
    }
    ao *= (1.0 - clamp(lipOcc * 0.15, 0.0, 0.36));
  }

  return ao;
}

// Screen-space directional soft shadows (sunlight from left/right windows)
float computeSoftShadow(vec2 uv, vec4 maskSample, float zeminMask, float isCountertop) {
  float shadow = 1.0;

  // 1. Directional sun-cast soft shadow from desk/vanity/planters onto floor
  if (zeminMask > 0.05) {
    float occluderAcc = 0.0;
    const int TAPS = 10;
    for (int i = 0; i < TAPS; i++) {
      float fi = float(i) / float(TAPS - 1);
      // Slight diagonal sun direction + soft penumbra fan
      vec2 sunDir = vec2(-0.022 + (fi - 0.5) * 0.055, 0.010 + fi * 0.062);
      vec4 hit = texture(u_maskMap, clamp(uv + sunDir, 0.0, 1.0));
      // Desk/monolith or furniture cutouts cast soft shadows on floor
      float solid = max(hit.r, 1.0 - hit.b);
      occluderAcc += solid * (1.0 - fi * 0.45);
    }
    float penumbra = clamp(occluderAcc / float(TAPS) * 1.15, 0.0, 0.62);
    shadow *= (1.0 - penumbra * zeminMask);
  }

  // 2. Soft upper soffit directional shadow onto feature wall
  if (maskSample.g > 0.2) {
    float topShadow = smoothstep(0.98, 0.84, uv.y);
    shadow *= mix(0.84, 1.0, topShadow);
  }

  return shadow;
}

vec3 shadeStone(
  vec3 albedo,
  vec3 N,
  vec3 V,
  float roughness,
  float translucent,
  vec2 uv
) {
  vec3 F0 = vec3(0.045);
  float NdotV = max(dot(N, V), 0.05);
  vec3 fresnel = F0 + (1.0 - F0) * pow(1.0 - NdotV, 5.0);

  // Specular highlights from scene emitters
  vec3 specTotal = vec3(0.0);
  vec3 diffTotal = vec3(0.28, 0.26, 0.24); // ambient base fill

  vec2 emitters[3] = vec2[3](u_light0, u_light1, u_light2);
  for (int i = 0; i < 3; i++) {
    // Convert top-down catalog emitter Y to WebGL bottom-up UV
    vec2 eUv = vec2(emitters[i].x, 1.0 - emitters[i].y);
    vec3 L = normalize(vec3((eUv - uv) * vec2(1.777, 1.0), 0.52));
    float dist = length(eUv - uv);
    float atten = 1.0 / (1.0 + dist * dist * 3.2);

    float NdotL = max(dot(N, L), 0.0);
    diffTotal += vec3(1.05, 0.94, 0.78) * NdotL * atten * 0.42;

    vec3 H = normalize(L + V);
    float NdotH = max(dot(N, H), 0.0);
    float shininess = mix(140.0, 18.0, roughness);
    float spec = pow(NdotH, shininess) * mix(0.75, 0.14, roughness);
    specTotal += vec3(1.15, 1.0, 0.80) * spec * atten;
  }

  // Environment reflection
  vec3 R = reflect(-V, N);
  vec3 env = u_enableEnvMap > 0.5
    ? sampleEnvironmentMap(R, roughness)
    : vec3(0.0);

  // Translucent onyx warm internal subsurface scattering
  vec3 sss = vec3(0.0);
  if (translucent > 0.5) {
    float centerGlow = exp(-pow(length((uv - vec2(0.5, 0.38)) * vec2(1.5, 2.2)), 2.0) * 1.4);
    sss = albedo * vec3(1.35, 0.88, 0.38) * (0.22 + 0.38 * centerGlow);
  }

  vec3 lit = albedo * diffTotal + specTotal + env * fresnel * mix(0.85, 0.18, roughness) + sss;
  return lit;
}

void main() {
  vec3 baseCol = texture(u_baseMap, v_uv).rgb;
  vec4 effectCol = texture(u_effectMap, v_uv);
  vec4 mask = texture(u_maskMap, v_uv);

  float bankoMask = mask.r;
  float duvarMask = mask.g;
  float isCountertop = mask.r * mask.b;
  float zeminMask = (1.0 - mask.r) * (1.0 - mask.g) * mask.b;
  float isHoriz = max(isCountertop, zeminMask);

  // View vector tilted slightly upward/forward for horizontal surfaces
  vec3 V = normalize(vec3((0.5 - v_uv.x) * 0.35, isHoriz > 0.5 ? 0.55 : (0.5 - v_uv.y) * 0.25, 1.0));

  vec3 sceneCol = baseCol;

  // Floor (zemin) with perspective UV, architectural tile grid + grout normal bevels
  if (zeminMask > 0.01) {
    float glFloorHorizon = 1.0 - u_floorY + 0.08;
    float depth = 1.0 / max(0.04, glFloorHorizon - v_uv.y + 0.16);
    vec2 tileSpace = vec2((v_uv.x - 0.5) * depth * 0.65, depth * 0.42);
    vec2 tileId = floor(tileSpace * 2.2);
    vec2 tileLocal = fract(tileSpace * 2.2);
    // Subtle per-tile offset & tonal variation so tiled marble looks naturally laid
    vec2 tileJitter = vec2(tileHash(tileId), tileHash(tileId + 19.3)) * 0.35;
    vec2 perspUv = (tileSpace + tileJitter) * u_zeminScale * 0.65;

    vec3 albedo = texture(u_zeminTex, perspUv).rgb;
    float tileTone = mix(0.94, 1.04, tileHash(tileId + 7.1));
    albedo *= tileTone;

    // Crisp perspective tile grout lines
    float edgeX = min(tileLocal.x, 1.0 - tileLocal.x);
    float edgeY = min(tileLocal.y, 1.0 - tileLocal.y);
    float grout = smoothstep(0.0, 0.016, min(edgeX, edgeY));
    albedo = mix(albedo * 0.52, albedo, grout);

    vec3 N = u_enableNormalMap > 0.5
      ? computeSobelNormal(u_zeminTex, perspUv, u_zeminNormalStr)
      : vec3(0.0, 0.0, 1.0);
    // Add subtle grout-bevel normal perturbation
    N = normalize(vec3(N.x * 0.65 + (1.0 - grout) * 0.2, N.y * 0.35 + 0.72, N.z * 0.68));

    float floorShade = mix(0.72, 1.02, smoothstep(0.0, 0.32, v_uv.y));
    vec3 shaded = shadeStone(albedo * floorShade, N, V, u_zeminRoughness, u_zeminTranslucent, v_uv);
    sceneCol = mix(sceneCol, shaded, zeminMask);
  }

  // Feature Wall (duvar) with quad-bookmatched architectural slab symmetry
  if (duvarMask > 0.01) {
    vec2 tiledUv = bookmatchUv(v_uv, u_duvarScale * 0.65, true);
    vec3 albedo = texture(u_duvarTex, tiledUv).rgb;
    vec3 N = u_enableNormalMap > 0.5
      ? computeSobelNormal(u_duvarTex, tiledUv, u_duvarNormalStr)
      : vec3(0.0, 0.0, 1.0);
    float baseShade = mix(0.84, 1.12, luma(baseCol));
    vec3 shaded = shadeStone(albedo * baseShade, N, V, u_duvarRoughness, u_duvarTranslucent, v_uv);
    sceneCol = mix(sceneCol, shaded, duvarMask);
  }

  // Reception Desk / Kitchen Island / Vanity (banko) with bookmatched slab symmetry
  if (bankoMask > 0.01) {
    vec2 scale = isCountertop > 0.5 ? u_bankoScale * vec2(0.85, 0.55) : u_bankoScale * 0.68;
    vec2 tiledUv = bookmatchUv(v_uv, scale, false);
    vec3 albedo = texture(u_bankoTex, tiledUv).rgb;
    vec3 N = u_enableNormalMap > 0.5
      ? computeSobelNormal(u_bankoTex, tiledUv, u_bankoNormalStr)
      : vec3(0.0, 0.0, 1.0);
    if (isCountertop > 0.5) {
      // Tilt horizontal slab normal upward toward camera/ceiling
      N = normalize(vec3(N.x, N.y * 0.4 + 0.65, N.z * 0.72));
    }
    float baseShade = mix(0.84, 1.14, luma(baseCol));
    vec3 shaded = shadeStone(albedo * baseShade, N, V, u_bankoRoughness, u_bankoTranslucent, v_uv);
    sceneCol = mix(sceneCol, shaded, bankoMask);
  }

  // Apply Dedicated Ambient Occlusion
  if (u_enableAO > 0.5) {
    sceneCol *= computeAmbientOcclusion(v_uv, mask, zeminMask, isCountertop);
  }

  // Apply Directional Soft Shadows
  if (u_enableSoftShadows > 0.5) {
    sceneCol *= computeSoftShadow(v_uv, mask, zeminMask, isCountertop);
  }

  // Composite room effect / backlighting map (isik.webp) via HDR screen blend
  vec3 glow = effectCol.rgb * effectCol.a * 0.88;
  sceneCol = sceneCol + glow * (1.0 - clamp(sceneCol * 0.45, 0.0, 0.75));

  outColor = vec4(max(sceneCol, 0.0), 1.0);
}
`;

/**
 * Pass 2: Real-Time Planar Reflections on the architectural floor and horizontal
 * stone countertop slab, sampling Pass 1 sceneFBO flipped vertically across the plane.
 */
export const PLANAR_REFLECTION_FRAG = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_sceneTex;
uniform sampler2D u_maskMap;
uniform sampler2D u_bankoTex;
uniform sampler2D u_zeminTex;
uniform vec2 u_bankoScale;
uniform vec2 u_zeminScale;
uniform float u_floorY;        // top-down normalized [0..1]
uniform float u_counterY;      // top-down normalized [0..1]
uniform float u_bankoRoughness;
uniform float u_zeminRoughness;
uniform float u_enablePlanarReflection;
uniform float u_enableNormalMap;

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 sampleBlurredReflection(vec2 reflUv, float blurRadius) {
  vec3 acc = vec3(0.0);
  acc += texture(u_sceneTex, clamp(reflUv, 0.002, 0.998)).rgb * 0.34;
  acc += texture(u_sceneTex, clamp(reflUv + vec2(-blurRadius, 0.0), 0.002, 0.998)).rgb * 0.165;
  acc += texture(u_sceneTex, clamp(reflUv + vec2( blurRadius, 0.0), 0.002, 0.998)).rgb * 0.165;
  acc += texture(u_sceneTex, clamp(reflUv + vec2(0.0,  blurRadius * 1.4), 0.002, 0.998)).rgb * 0.165;
  acc += texture(u_sceneTex, clamp(reflUv + vec2(0.0, -blurRadius * 1.4), 0.002, 0.998)).rgb * 0.165;
  return acc;
}

void main() {
  vec3 col = texture(u_sceneTex, v_uv).rgb;
  if (u_enablePlanarReflection < 0.5) {
    outColor = vec4(col, 1.0);
    return;
  }

  vec4 mask = texture(u_maskMap, v_uv);
  float isCountertop = mask.r * mask.b;
  float zeminMask = (1.0 - mask.r) * (1.0 - mask.g) * mask.b;

  // Convert top-down plane lines to WebGL bottom-up UV coordinates
  float glFloorY = 1.0 - u_floorY;
  float glCounterY = 1.0 - u_counterY;

  // 1. Stone floor planar reflection modulated by floor stone roughness & normal relief
  if (zeminMask > 0.05 && v_uv.y < glFloorY) {
    float distFromPlane = glFloorY - v_uv.y;
    vec2 reflUv = vec2(v_uv.x, glFloorY + distFromPlane * 1.04);

    if (u_enableNormalMap > 0.5) {
      vec2 tUv = v_uv * u_zeminScale;
      float n1 = luma(texture(u_zeminTex, tUv).rgb);
      float n2 = luma(texture(u_zeminTex, tUv + vec2(0.004, 0.004)).rgb);
      reflUv += vec2(n1 - n2) * 0.018;
    }

    float blur = 0.002 + distFromPlane * (0.016 + u_zeminRoughness * 0.032);
    vec3 refl = sampleBlurredReflection(reflUv, blur);
    float gloss = mix(0.32, 0.08, u_zeminRoughness);
    float fresnel = mix(gloss, 0.04, smoothstep(0.0, 0.24, distFromPlane));
    col = mix(col, refl, fresnel * zeminMask);
  }

  // 2. Horizontal countertop planar reflection (top slab of banko)
  if (isCountertop > 0.05) {
    float dist = max(0.0, glCounterY - v_uv.y);
    vec2 reflUv = vec2(v_uv.x, clamp(glCounterY + dist * 1.4 + 0.025, 0.02, 0.98));

    // Perturb countertop reflection with stone normal variation
    if (u_enableNormalMap > 0.5) {
      vec2 tUv = v_uv * u_bankoScale * vec2(1.15, 0.68);
      float n1 = luma(texture(u_bankoTex, tUv).rgb);
      float n2 = luma(texture(u_bankoTex, tUv + vec2(0.004, 0.004)).rgb);
      reflUv += vec2(n1 - n2) * 0.03;
    }

    float blur = 0.002 + u_bankoRoughness * 0.018;
    vec3 refl = sampleBlurredReflection(reflUv, blur);
    float gloss = mix(0.26, 0.05, u_bankoRoughness);
    col = mix(col, refl, gloss * isCountertop);
  }

  outColor = vec4(col, 1.0);
}
`;

/**
 * Pass 3: Progressive Screen-Space Monte Carlo Path-Traced Global Illumination.
 * Accumulates cosine-weighted indirect bounce rays across frames into a ping-pong FBO.
 */
export const PATH_TRACE_GI_FRAG = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_litSceneTex;
uniform sampler2D u_prevGiTex;
uniform sampler2D u_maskMap;
uniform float u_sampleIndex;   // 1, 2, 3, ... up to max samples
uniform float u_enablePathTrace;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

void main() {
  if (u_enablePathTrace < 0.5) {
    outColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec3 centerCol = texture(u_litSceneTex, v_uv).rgb;
  vec4 mask = texture(u_maskMap, v_uv);

  // Trace 6 stratified rays in screen space for indirect bounce & ambient occlusion
  vec3 bounceAccum = vec3(0.0);
  float visibilityAccum = 0.0;
  const int RAYS = 6;
  float seed = u_sampleIndex * 17.31;

  for (int i = 0; i < RAYS; i++) {
    vec2 rnd = hash22(v_uv * 1024.0 + vec2(float(i) * 41.7, seed));
    float angle = (float(i) + rnd.x) * (6.2831853 / float(RAYS));
    float radius = 0.02 + rnd.y * 0.16;
    vec2 dir = vec2(cos(angle), sin(angle)) * vec2(1.0, 1.777);

    // 2-step ray march along indirect bounce vector
    vec2 hitUv = clamp(v_uv + dir * radius, 0.002, 0.998);
    vec3 hitCol = texture(u_litSceneTex, hitUv).rgb;
    vec4 hitMask = texture(u_maskMap, hitUv);

    // Surfaces receive bounced color from bright backlit walls/desks
    float emitterBoost = 1.0 + 0.85 * (hitMask.r + hitMask.g);
    float falloff = 1.0 / (1.0 + radius * 14.0);
    bounceAccum += hitCol * emitterBoost * falloff;

    // Height/mask discontinuity estimates local crevice occlusion
    float samePlane = 1.0 - abs((mask.r + mask.g) - (hitMask.r + hitMask.g)) * 0.35;
    visibilityAccum += samePlane;
  }

  vec3 indirectBounce = (bounceAccum / float(RAYS)) * 0.42;
  float ao = clamp(visibilityAccum / float(RAYS), 0.72, 1.0);
  vec3 currentGi = vec3(indirectBounce * ao);

  // Temporal accumulation (exponential moving average across samples)
  vec3 prevGi = texture(u_prevGiTex, v_uv).rgb;
  float weight = 1.0 / max(1.0, u_sampleIndex);
  vec3 accumulated = mix(prevGi, currentGi, weight);

  // Keep slight local albedo-weighted energy conservation
  outColor = vec4(accumulated * (0.65 + 0.35 * clamp(centerCol + 0.25, 0.0, 1.2)), 1.0);
}
`;

/**
 * Pass 4: Volumetric God-Ray Scattering + Particles Composite + ACES Color Grading + Compare Split.
 */
export const POST_GRADE_FRAG = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_baseMap;
uniform sampler2D u_reflectedTex;
uniform sampler2D u_giTex;
uniform sampler2D u_effectMap;
uniform sampler2D u_particleTex;

uniform vec2 u_light0;
uniform vec2 u_light1;
uniform vec2 u_light2;
uniform float u_time;

uniform float u_enablePathTrace;
uniform float u_enableVolumetric;
uniform float u_enableParticles;
uniform float u_enableColorGrade;

uniform float u_compareEnabled;
uniform float u_compareSplit;

// ACES Filmic Tone Mapping curve (Narkowicz approximation)
vec3 acesFilm(vec3 x) {
  float a = 2.51;
  float b = 0.03;
  float c = 2.43;
  float d = 0.59;
  float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 computeVolumetricRays(vec2 uv) {
  vec2 emitters[3] = vec2[3](u_light0, u_light1, u_light2);
  vec3 shafts = vec3(0.0);

  for (int eIdx = 0; eIdx < 3; eIdx++) {
    vec2 eUv = vec2(emitters[eIdx].x, 1.0 - emitters[eIdx].y);
    vec2 delta = (uv - eUv) * (1.0 / 12.0);
    vec2 sampleUv = uv;
    float illuminationDecay = 1.0;
    vec3 rayAcc = vec3(0.0);

    for (int s = 0; s < 12; s++) {
      sampleUv -= delta;
      vec4 fx = texture(u_effectMap, clamp(sampleUv, 0.0, 1.0));
      rayAcc += fx.rgb * fx.a * illuminationDecay;
      illuminationDecay *= 0.86;
    }

    float distAtten = exp(-length((uv - eUv) * vec2(1.4, 1.0)) * 2.1);
    shafts += (rayAcc / 12.0) * distAtten * 0.62;
  }

  // Gentle air-turbulence shimmer in shafts
  float shimmer = 0.92 + 0.08 * sin(uv.x * 16.0 + u_time * 0.7) * cos(uv.y * 12.0 - u_time * 0.5);
  return shafts * shimmer;
}

vec3 applyColorGrading(vec3 hdr) {
  // Subtle exposure & architectural contrast
  vec3 x = hdr * 1.08;
  vec3 mapped = acesFilm(x);

  // Split-toning: warm amber highlights, rich obsidian/espresso shadows
  float lum = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  vec3 shadowTint = vec3(0.96, 0.94, 0.98);
  vec3 highlightTint = vec3(1.04, 1.00, 0.93);
  mapped *= mix(shadowTint, highlightTint, smoothstep(0.18, 0.85, lum));

  // Subtle saturation lift
  vec3 gray = vec3(lum);
  mapped = mix(gray, mapped, 1.10);

  // Subtle architectural edge vignette
  vec2 vigUv = (v_uv - 0.5) * vec2(1.18, 1.05);
  float vignette = 1.0 - dot(vigUv, vigUv) * 0.28;
  return clamp(mapped * vignette, 0.0, 1.0);
}

void main() {
  // Left side of compare split shows raw base room (oda.webp)
  if (u_compareEnabled > 0.5 && v_uv.x < u_compareSplit) {
    vec3 rawBase = texture(u_baseMap, v_uv).rgb;
    if (u_compareSplit > 0.01 && u_compareSplit < 0.99 && abs(v_uv.x - u_compareSplit) < 0.0016) {
      outColor = vec4(0.96, 0.94, 0.90, 1.0);
    } else {
      outColor = vec4(rawBase, 1.0);
    }
    return;
  }

  vec3 col = texture(u_reflectedTex, v_uv).rgb;

  if (u_enablePathTrace > 0.5) {
    vec3 gi = texture(u_giTex, v_uv).rgb;
    col += gi * 0.48;
  }

  if (u_enableVolumetric > 0.5) {
    col += computeVolumetricRays(v_uv);
  }

  if (u_enableParticles > 0.5) {
    vec4 pt = texture(u_particleTex, v_uv);
    col += pt.rgb * pt.a;
  }

  if (u_enableColorGrade > 0.5) {
    col = applyColorGrading(col);
  } else {
    col = clamp(col, 0.0, 1.0);
  }

  if (u_compareEnabled > 0.5 && abs(v_uv.x - u_compareSplit) < 0.0016) {
    col = vec3(0.96, 0.94, 0.90);
  }

  outColor = vec4(col, 1.0);
}
`;

export const PARTICLE_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec4 a_seed; // xy: base pos [0..1], z: speed, w: size

uniform float u_time;
uniform vec2 u_light0;
uniform vec2 u_light1;

out float v_alpha;
out vec3 v_color;

void main() {
  // Gentle upward & lateral drift inside architectural light cones
  float x = fract(a_seed.x + sin(u_time * 0.22 * a_seed.z + a_seed.y * 12.0) * 0.028);
  float y = fract(a_seed.y + u_time * 0.014 * a_seed.z);

  vec2 uv = vec2(x, y);
  vec2 l0 = vec2(u_light0.x, 1.0 - u_light0.y);
  vec2 l1 = vec2(u_light1.x, 1.0 - u_light1.y);

  float d0 = length((uv - l0) * vec2(1.4, 1.0));
  float d1 = length((uv - l1) * vec2(1.4, 1.0));
  float lightProximity = exp(-min(d0, d1) * 3.2);

  float twinkle = 0.55 + 0.45 * sin(u_time * 1.6 * a_seed.z + a_seed.x * 40.0);
  v_alpha = (0.14 + 0.65 * lightProximity) * twinkle;
  v_color = mix(vec3(0.92, 0.86, 0.74), vec3(1.0, 0.85, 0.54), lightProximity);

  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = a_seed.w * (0.7 + 0.7 * lightProximity);
}
`;

export const PARTICLE_FRAG = `#version 300 es
precision highp float;

in float v_alpha;
in vec3 v_color;
out vec4 outColor;

void main() {
  vec2 d = gl_PointCoord - 0.5;
  float distSq = dot(d, d);
  if (distSq > 0.25) discard;

  float soft = exp(-distSq * 16.0);
  outColor = vec4(v_color, v_alpha * soft * 0.78);
}
`;
