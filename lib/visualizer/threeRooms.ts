import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { RoomId, SurfaceId } from "./catalog";
import { getWalnutWoodTextures } from "./threeMaterials";

export const FLOOR_PLANE_WIDTH = 18;
export const FLOOR_PLANE_DEPTH = 16;

export interface BuiltThreeRoom {
  root: THREE.Group;
  surfaceMeshes: Record<SurfaceId, THREE.Mesh[]>;
  surfaceMaterials: Record<SurfaceId, THREE.MeshPhysicalMaterial>;
  floorReflector: Reflector;
  volumetricMeshes: THREE.Mesh[];
  shadowLights: THREE.DirectionalLight[];
  cameraPos: THREE.Vector3;
  cameraTarget: THREE.Vector3;
}

function createOliveTree(scale = 1): THREE.Group {
  const group = new THREE.Group();

  // Dark bronze cylindrical planter
  const potMat = new THREE.MeshStandardMaterial({
    color: 0x26221f,
    roughness: 0.72,
    metalness: 0.15,
  });
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24 * scale, 0.2 * scale, 0.56 * scale, 20),
    potMat,
  );
  pot.position.y = 0.28 * scale;
  pot.castShadow = true;
  pot.receiveShadow = true;
  group.add(pot);

  // Trunk & branches
  const barkMat = new THREE.MeshStandardMaterial({
    color: 0x47382b,
    roughness: 0.9,
  });
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032 * scale, 0.05 * scale, 0.95 * scale, 10),
    barkMat,
  );
  trunk.position.y = 0.95 * scale;
  trunk.rotation.z = 0.05;
  trunk.castShadow = true;
  group.add(trunk);

  // Olive leaf canopy clusters
  const leafColors = [0x4c5e42, 0x5d7050, 0x3e4d36, 0x6c7d5e];
  const leafGeo = new THREE.DodecahedronGeometry(0.16 * scale, 1);
  const offsets: [number, number, number, number][] = [
    [0, 1.55, 0, 1.3],
    [-0.26, 1.42, 0.12, 1.05],
    [0.28, 1.46, -0.08, 1.1],
    [-0.14, 1.72, -0.15, 0.95],
    [0.18, 1.68, 0.18, 0.92],
    [0.02, 1.34, 0.24, 0.85],
    [-0.32, 1.58, -0.12, 0.82],
    [0.32, 1.32, 0.14, 0.8],
  ];

  offsets.forEach(([ox, oy, oz, s], idx) => {
    const mat = new THREE.MeshStandardMaterial({
      color: leafColors[idx % leafColors.length],
      roughness: 0.82,
    });
    const puff = new THREE.Mesh(leafGeo, mat);
    puff.position.set(ox * scale, oy * scale, oz * scale);
    puff.scale.set(s, s * 0.78, s);
    puff.castShadow = true;
    group.add(puff);
  });

  return group;
}

function createDaylightWindow(
  width: number,
  height: number,
): THREE.Group {
  const win = new THREE.Group();

  // Exterior sunlit sky & tree backdrop plane behind glass
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ color: 0xdfe7ee }),
  );
  skyPlane.position.z = -0.15;
  win.add(skyPlane);

  const outdoorTree = createOliveTree(1.45);
  outdoorTree.position.set(0, -height / 2, -0.65);
  win.add(outdoorTree);

  // Reflective architectural glass pane
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshPhysicalMaterial({
      color: 0xeef5fc,
      transparent: true,
      opacity: 0.22,
      roughness: 0.06,
      metalness: 0.05,
      reflectivity: 0.95,
      clearcoat: 1.0,
    }),
  );
  win.add(glass);

  // Black steel perimeter & mullions
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1c1b1a,
    roughness: 0.45,
    metalness: 0.5,
  });
  const barThickness = 0.05;
  const vCenter = new THREE.Mesh(
    new THREE.BoxGeometry(barThickness, height, 0.08),
    frameMat,
  );
  win.add(vCenter);

  [-height * 0.25, 0, height * 0.25].forEach((hy) => {
    const hBar = new THREE.Mesh(
      new THREE.BoxGeometry(width, barThickness, 0.08),
      frameMat,
    );
    hBar.position.y = hy;
    win.add(hBar);
  });

  const leftFrame = new THREE.Mesh(
    new THREE.BoxGeometry(barThickness * 1.4, height, 0.1),
    frameMat,
  );
  leftFrame.position.x = -width / 2;
  win.add(leftFrame);

  const rightFrame = leftFrame.clone();
  rightFrame.position.x = width / 2;
  win.add(rightFrame);

  return win;
}

function createLoungeChair(): THREE.Group {
  const chair = new THREE.Group();
  const fabricMat = new THREE.MeshStandardMaterial({
    color: 0xd5ccc0,
    roughness: 0.92,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x261e18,
    roughness: 0.6,
  });

  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.44, 0.1, 24),
    baseMat,
  );
  plinth.position.y = 0.05;
  plinth.castShadow = true;
  chair.add(plinth);

  const seat = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.34, 0.8),
    fabricMat,
  );
  seat.position.y = 0.27;
  seat.castShadow = true;
  seat.receiveShadow = true;
  chair.add(seat);

  const back = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.45, 0.22),
    fabricMat,
  );
  back.position.set(0, 0.54, -0.29);
  back.castShadow = true;
  chair.add(back);

  return chair;
}

function createBaseStoneMaterial(roughness = 0.18): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness,
    metalness: 0.02,
    clearcoat: roughness < 0.25 ? 0.65 : 0.12,
    clearcoatRoughness: roughness,
    envMapIntensity: 1.1,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0,
  });
}

function registerSurfaceMesh(
  buckets: Record<SurfaceId, THREE.Mesh[]>,
  surfaceId: SurfaceId,
  mesh: THREE.Mesh,
): THREE.Mesh {
  mesh.userData.surfaceId = surfaceId;
  buckets[surfaceId].push(mesh);
  return mesh;
}

export function buildThreeRoom(roomId: RoomId): BuiltThreeRoom {
  const root = new THREE.Group();
  const surfaceMeshes: Record<SurfaceId, THREE.Mesh[]> = {
    banko: [],
    duvar: [],
    zemin: [],
  };

  const surfaceMaterials: Record<SurfaceId, THREE.MeshPhysicalMaterial> = {
    banko: createBaseStoneMaterial(0.14),
    duvar: createBaseStoneMaterial(0.14),
    zemin: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 0.72,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: 0.84,
      envMapIntensity: 1.15,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0,
    }),
  };

  const woodTex = getWalnutWoodTextures();
  const walnutMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    normalMap: woodTex.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.52,
    metalness: 0.04,
  });
  const limestoneMat = new THREE.MeshStandardMaterial({
    color: 0xd8cfc2,
    roughness: 0.78,
  });
  const ledStripMat = new THREE.MeshBasicMaterial({ color: 0xffd596 });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc29c56,
    roughness: 0.25,
    metalness: 0.85,
  });

  // 1. Planar Floor Reflector + Stone Floor Mesh (y = 0)
  const floorReflector = new Reflector(
    new THREE.PlaneGeometry(FLOOR_PLANE_WIDTH, FLOOR_PLANE_DEPTH),
    {
      clipBias: 0.003,
      textureWidth: 1024,
      textureHeight: 1024,
      color: 0x999590,
    },
  );
  floorReflector.rotation.x = -Math.PI / 2;
  floorReflector.position.set(0, 0, -1.5);
  root.add(floorReflector);

  const floorMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(FLOOR_PLANE_WIDTH, FLOOR_PLANE_DEPTH),
    surfaceMaterials.zemin,
  );
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0, 0.004, -1.5);
  floorMesh.receiveShadow = true;
  registerSurfaceMesh(surfaceMeshes, "zemin", floorMesh);
  root.add(floorMesh);

  // Common architectural ceiling & soft directional sunlight
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 16),
    limestoneMat,
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, 4.4, -1.5);
  root.add(ceiling);

  const shadowLights: THREE.DirectionalLight[] = [];
  const sunLight = new THREE.DirectionalLight(0xfff8ed, 1.85);
  sunLight.position.set(-6.5, 5.8, 3.2);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 20;
  sunLight.shadow.camera.left = -7;
  sunLight.shadow.camera.right = 7;
  sunLight.shadow.camera.top = 6;
  sunLight.shadow.camera.bottom = -4;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.radius = 4;
  root.add(sunLight);
  shadowLights.push(sunLight);

  const hemiLight = new THREE.HemisphereLight(0xf3f7ff, 0x9e8c76, 0.72);
  root.add(hemiLight);

  const volumetricMeshes: THREE.Mesh[] = [];
  const volGeo = new THREE.ConeGeometry(1.9, 5.8, 24, 1, true);
  const volMat = new THREE.MeshBasicMaterial({
    color: 0xfff0d4,
    transparent: true,
    opacity: 0.055,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ray1 = new THREE.Mesh(volGeo, volMat);
  ray1.position.set(-3.1, 2.3, -1.1);
  ray1.rotation.z = -0.58;
  root.add(ray1);
  volumetricMeshes.push(ray1);

  let cameraPos = new THREE.Vector3(0, 1.52, 4.45);
  let cameraTarget = new THREE.Vector3(0, 1.28, -1.8);

  if (roomId === "mutfak") {
    cameraPos = new THREE.Vector3(0, 1.48, 4.45);
    cameraTarget = new THREE.Vector3(0, 1.32, -1.8);

    // Tall left daylight window
    const leftWin = createDaylightWindow(3.8, 4.4);
    leftWin.rotation.y = Math.PI / 2;
    leftWin.position.set(-4.85, 2.2, -1.4);
    root.add(leftWin);

    // Right warm corridor & limestone wall
    const rightWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 4.5, 10),
      limestoneMat,
    );
    rightWall.position.set(5.1, 2.25, -1.5);
    rightWall.receiveShadow = true;
    root.add(rightWall);

    // Full-height walnut cabinetry wall framing recessed backsplash
    const cabUpper = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 1.45, 0.72),
      walnutMat,
    );
    cabUpper.position.set(0, 3.68, -3.75);
    cabUpper.castShadow = true;
    cabUpper.receiveShadow = true;
    root.add(cabUpper);

    [-3.3, 3.3].forEach((px) => {
      const pantry = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, 4.4, 0.76),
        walnutMat,
      );
      pantry.position.set(px, 2.2, -3.73);
      pantry.castShadow = true;
      pantry.receiveShadow = true;
      root.add(pantry);
    });

    // Lower back cabinet base
    const backLower = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.88, 0.75),
      walnutMat,
    );
    backLower.position.set(0, 0.44, -3.73);
    backLower.castShadow = true;
    backLower.receiveShadow = true;
    root.add(backLower);

    // Backsplash & Back Counter (duvar)
    const backsplash = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 2.02, 0.12),
      surfaceMaterials.duvar,
    );
    backsplash.position.set(0, 1.95, -4.02);
    backsplash.receiveShadow = true;
    registerSurfaceMesh(surfaceMeshes, "duvar", backsplash);
    root.add(backsplash);

    const backCounter = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.08, 0.78),
      surfaceMaterials.duvar,
    );
    backCounter.position.set(0, 0.92, -3.71);
    backCounter.castShadow = true;
    backCounter.receiveShadow = true;
    registerSurfaceMesh(surfaceMeshes, "duvar", backCounter);
    root.add(backCounter);

    // Under-cabinet warm LED strip & light
    const underLed = new THREE.Mesh(
      new THREE.BoxGeometry(4.56, 0.035, 0.06),
      ledStripMat,
    );
    underLed.position.set(0, 2.94, -3.96);
    root.add(underLed);

    const coveLight = new THREE.PointLight(0xffcb88, 2.2, 6.5);
    coveLight.position.set(0, 2.65, -3.4);
    root.add(coveLight);

    // Brass back-counter faucet
    const faucetStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.34, 12),
      brassMat,
    );
    faucetStem.position.set(0, 1.12, -3.78);
    root.add(faucetStem);

    // Monolithic Waterfall Kitchen Island (banko)
    const island = new THREE.Mesh(
      new THREE.BoxGeometry(4.7, 0.94, 1.38),
      surfaceMaterials.banko,
    );
    island.position.set(0, 0.54, -0.95);
    island.castShadow = true;
    island.receiveShadow = true;
    registerSurfaceMesh(surfaceMeshes, "banko", island);
    root.add(island);

    // Glowing recessed LED toe-kick under island
    const islandPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(4.5, 0.07, 1.22),
      new THREE.MeshBasicMaterial({ color: 0xffcf8f }),
    );
    islandPlinth.position.set(0, 0.035, -0.95);
    root.add(islandPlinth);

    const kickGlow = new THREE.PointLight(0xffbe72, 1.3, 4.0);
    kickGlow.position.set(0, 0.14, -0.15);
    root.add(kickGlow);

    // Potted olive tree on far right
    const plant = createOliveTree(0.95);
    plant.position.set(3.85, 0, -2.55);
    root.add(plant);
  } else if (roomId === "lobi") {
    cameraPos = new THREE.Vector3(0, 1.5, 4.6);
    cameraTarget = new THREE.Vector3(0, 1.35, -2.0);

    // Left & Right tall daylight windows
    const leftWin = createDaylightWindow(3.8, 4.4);
    leftWin.rotation.y = Math.PI / 2;
    leftWin.position.set(-4.95, 2.2, -1.4);
    root.add(leftWin);

    const rightWin = createDaylightWindow(3.8, 4.4);
    rightWin.rotation.y = -Math.PI / 2;
    rightWin.position.set(4.95, 2.2, -1.4);
    root.add(rightWin);

    // Limestone side corridors + walnut wood columns
    [-3.7, 3.7].forEach((lx) => {
      const col = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 4.4, 0.5),
        limestoneMat,
      );
      col.position.set(lx, 2.2, -3.9);
      col.receiveShadow = true;
      root.add(col);
    });

    [-2.42, 2.42].forEach((wx) => {
      const woodCol = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 4.4, 0.45),
        walnutMat,
      );
      woodCol.position.set(wx, 2.2, -3.85);
      woodCol.castShadow = true;
      woodCol.receiveShadow = true;
      root.add(woodCol);
    });

    // Vertical warm cove strips flanking Feature Wall
    [-1.92, 1.92].forEach((cx) => {
      const cove = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 4.35, 0.08),
        ledStripMat,
      );
      cove.position.set(cx, 2.2, -3.92);
      root.add(cove);
    });

    const wallGlow = new THREE.PointLight(0xffcb88, 2.1, 7.5);
    wallGlow.position.set(0, 2.3, -3.1);
    root.add(wallGlow);

    // Bookmatched Feature Wall (duvar)
    const featureWall = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 4.3, 0.16),
      surfaceMaterials.duvar,
    );
    featureWall.position.set(0, 2.2, -4.0);
    featureWall.receiveShadow = true;
    registerSurfaceMesh(surfaceMeshes, "duvar", featureWall);
    root.add(featureWall);

    // Monolithic Reception Desk (banko)
    const desk = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.98, 1.08),
      surfaceMaterials.banko,
    );
    desk.position.set(0, 0.53, -1.05);
    desk.castShadow = true;
    desk.receiveShadow = true;
    registerSurfaceMesh(surfaceMeshes, "banko", desk);
    root.add(desk);

    // Brass LED plinth under desk
    const deskPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(4.24, 0.05, 0.96),
      ledStripMat,
    );
    deskPlinth.position.set(0, 0.025, -1.05);
    root.add(deskPlinth);

    // Dual desk monitors & sculptural brass dome lamp
    const monitorMat = new THREE.MeshStandardMaterial({
      color: 0xbcb5a8,
      roughness: 0.4,
      metalness: 0.2,
    });
    [-0.78, 0.78].forEach((mx) => {
      const mon = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.28, 0.04),
        monitorMat,
      );
      mon.position.set(mx, 1.16, -1.12);
      mon.castShadow = true;
      root.add(mon);
    });

    const lampStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.04, 0.24, 12),
      brassMat,
    );
    lampStem.position.set(1.65, 1.14, -1.05);
    root.add(lampStem);

    const lampDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      brassMat,
    );
    lampDome.position.set(1.65, 1.24, -1.05);
    root.add(lampDome);

    // Olive trees & lounge chairs left & right
    const treeL = createOliveTree(1.0);
    treeL.position.set(-3.4, 0, -1.7);
    root.add(treeL);

    const treeR = createOliveTree(1.0);
    treeR.position.set(3.4, 0, -1.7);
    root.add(treeR);

    const chairL = createLoungeChair();
    chairL.position.set(-3.85, 0, 0.35);
    chairL.rotation.y = 0.55;
    root.add(chairL);

    const chairR = createLoungeChair();
    chairR.position.set(3.85, 0, 0.35);
    chairR.rotation.y = -0.55;
    root.add(chairR);
  } else {
    // Bathroom (banyo)
    cameraPos = new THREE.Vector3(0, 1.48, 4.3);
    cameraTarget = new THREE.Vector3(0, 1.32, -1.8);

    const leftWin = createDaylightWindow(3.8, 4.4);
    leftWin.rotation.y = Math.PI / 2;
    leftWin.position.set(-4.6, 2.2, -1.4);
    root.add(leftWin);

    [-3.6, 3.6].forEach((wx) => {
      const woodCol = new THREE.Mesh(
        new THREE.BoxGeometry(1.8, 4.4, 0.4),
        walnutMat,
      );
      woodCol.position.set(wx, 2.2, -3.85);
      woodCol.receiveShadow = true;
      root.add(woodCol);
    });

    // Vanity Feature Wall (duvar)
    const vanityWall = new THREE.Mesh(
      new THREE.BoxGeometry(5.4, 4.35, 0.16),
      surfaceMaterials.duvar,
    );
    vanityWall.position.set(0, 2.2, -3.95);
    vanityWall.receiveShadow = true;
    registerSurfaceMesh(surfaceMeshes, "duvar", vanityWall);
    root.add(vanityWall);

    // Circular backlit brass mirror
    const mirrorHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.04, 48),
      ledStripMat,
    );
    mirrorHalo.position.set(0, 2.35, -3.85);
    root.add(mirrorHalo);

    const mirrorRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.03, 16, 48),
      brassMat,
    );
    mirrorRim.position.set(0, 2.35, -3.81);
    root.add(mirrorRim);

    const mirrorGlass = new THREE.Mesh(
      new THREE.CircleGeometry(0.9, 48),
      new THREE.MeshPhysicalMaterial({
        color: 0xb8c0c8,
        roughness: 0.05,
        metalness: 0.88,
        clearcoat: 1.0,
      }),
    );
    mirrorGlass.position.set(0, 2.35, -3.82);
    root.add(mirrorGlass);

    const mirrorLight = new THREE.PointLight(0xffcf90, 2.4, 6.0);
    mirrorLight.position.set(0, 2.35, -3.15);
    root.add(mirrorLight);

    // Floating Stone Vanity (banko) mounted above the floor
    const vanity = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 0.62, 1.02),
      surfaceMaterials.banko,
    );
    vanity.position.set(0, 0.82, -2.55);
    vanity.castShadow = true;
    vanity.receiveShadow = true;
    registerSurfaceMesh(surfaceMeshes, "banko", vanity);
    root.add(vanity);

    // Under-vanity warm LED glow
    const vanityLed = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.03, 0.72),
      ledStripMat,
    );
    vanityLed.position.set(0, 0.5, -2.55);
    root.add(vanityLed);

    // Ceramic vessel sink & brass wall spout
    const basin = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.18, 0.58),
      new THREE.MeshStandardMaterial({ color: 0xf0ece5, roughness: 0.18 }),
    );
    basin.position.set(0, 1.22, -2.55);
    basin.castShadow = true;
    root.add(basin);

    const spout = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.05, 0.24),
      brassMat,
    );
    spout.position.set(0, 1.46, -2.92);
    root.add(spout);

    const plant = createOliveTree(0.88);
    plant.position.set(3.15, 0, -2.35);
    root.add(plant);
  }

  return {
    root,
    surfaceMeshes,
    surfaceMaterials,
    floorReflector,
    volumetricMeshes,
    shadowLights,
    cameraPos,
    cameraTarget,
  };
}
