export type RoomId = "lobi" | "mutfak" | "banyo";
export type SurfaceId = "banko" | "duvar" | "zemin";

export type StoneColorGroup =
  | "White"
  | "Beige & Cream"
  | "Black"
  | "Blue & Purple"
  | "Green"
  | "Warm Tones";

export const STONE_COLOR_FILTERS: readonly ("All" | StoneColorGroup)[] = [
  "All",
  "White",
  "Beige & Cream",
  "Black",
  "Blue & Purple",
  "Green",
  "Warm Tones",
] as const;

export interface StoneSpec {
  id: string;
  name: string;
  origin: string;
  finish: "Polished" | "Honed" | "Backlit Translucent";
  category: "Onyx" | "Marble" | "Quartzite" | "Travertine";
  colorGroups: readonly StoneColorGroup[];
  swatchColor: string;
  translucent?: boolean;
  roughness: number;
  normalStrength: number;
  textureUrl: string;
}

export type Point2D = readonly [number, number];

export type CutoutShape =
  | { kind: "rect"; x: number; y: number; width: number; height: number }
  | { kind: "circle"; cx: number; cy: number; r: number }
  | { kind: "polygon"; points: readonly Point2D[] };

export interface SurfaceRegion {
  points: readonly Point2D[];
  textureScale: number;
  shadeAlpha: number;
  isHorizontalPlane?: boolean;
  cutouts?: readonly CutoutShape[];
}

export interface SurfaceConfig {
  id: SurfaceId;
  label: string;
  ariaPrefix: string;
  defaultStoneId: string;
  regions: readonly SurfaceRegion[];
}

export interface RoomSpec {
  id: RoomId;
  name: string;
  subtitle: string;
  baseImageUrl: string;
  effectImageUrl: string;
  surfaces: Record<SurfaceId, SurfaceConfig>;
  compatibleStoneIds: readonly string[];
}

export const SCENE_WIDTH = 1280;
export const SCENE_HEIGHT = 720;

export const STONES: readonly StoneSpec[] = [
  {
    id: "arabescato-corchia",
    name: "Arabescato Corchia",
    origin: "Apuan Alps, Italy",
    finish: "Polished",
    category: "Marble",
    colorGroups: ["White"],
    swatchColor: "#e6e5e2",
    roughness: 0.1,
    normalStrength: 1.9,
    textureUrl: "/tasarla/taslar/arabescato-corchia.webp",
  },
  {
    id: "ancient-wood",
    name: "Ancient Wood",
    origin: "Dolomites, Italy",
    finish: "Polished",
    category: "Quartzite",
    colorGroups: ["Black", "Blue & Purple"],
    swatchColor: "#2e3d4c",
    roughness: 0.14,
    normalStrength: 2.2,
    textureUrl: "/tasarla/taslar/ancient-wood.webp",
  },
  {
    id: "ava-blue",
    name: "Ava Blue",
    origin: "Bahia, Brazil",
    finish: "Polished",
    category: "Quartzite",
    colorGroups: ["Blue & Purple", "Warm Tones"],
    swatchColor: "#584f72",
    roughness: 0.12,
    normalStrength: 2.1,
    textureUrl: "/tasarla/taslar/ava-blue.webp",
  },
  {
    id: "azul-bahia",
    name: "Azul Bahia",
    origin: "Bahia, Brazil",
    finish: "Polished",
    category: "Quartzite",
    colorGroups: ["Blue & Purple"],
    swatchColor: "#3e6294",
    roughness: 0.1,
    normalStrength: 1.95,
    textureUrl: "/tasarla/taslar/azul-bahia.webp",
  },
  {
    id: "calacatta-gold",
    name: "Calacatta Gold",
    origin: "Carrara, Italy",
    finish: "Polished",
    category: "Marble",
    colorGroups: ["White", "Warm Tones"],
    swatchColor: "#e8dfd1",
    roughness: 0.1,
    normalStrength: 1.75,
    textureUrl: "/tasarla/taslar/calacatta-gold.webp",
  },
  {
    id: "bianco-carrara",
    name: "Bianco Carrara",
    origin: "Tuscany, Italy",
    finish: "Honed",
    category: "Marble",
    colorGroups: ["White"],
    swatchColor: "#dcdddf",
    roughness: 0.28,
    normalStrength: 1.65,
    textureUrl: "/tasarla/taslar/bianco-carrara.webp",
  },
  {
    id: "nero-marquina",
    name: "Nero Marquina",
    origin: "Basque Country, Spain",
    finish: "Polished",
    category: "Marble",
    colorGroups: ["Black"],
    swatchColor: "#232326",
    roughness: 0.08,
    normalStrength: 2.0,
    textureUrl: "/tasarla/taslar/nero-marquina.webp",
  },
  {
    id: "onyx-honey",
    name: "Onyx Honey",
    origin: "Anatolia, Turkey",
    finish: "Backlit Translucent",
    category: "Onyx",
    colorGroups: ["Beige & Cream", "Warm Tones"],
    swatchColor: "#d69438",
    translucent: true,
    roughness: 0.14,
    normalStrength: 2.1,
    textureUrl: "/tasarla/taslar/onyx-honey.webp",
  },
  {
    id: "travertine-silver",
    name: "Travertine Silver",
    origin: "Denizli, Turkey",
    finish: "Honed",
    category: "Travertine",
    colorGroups: ["Beige & Cream"],
    swatchColor: "#9c9386",
    roughness: 0.38,
    normalStrength: 2.6,
    textureUrl: "/tasarla/taslar/travertine-silver.webp",
  },
  {
    id: "emerald-quartzite",
    name: "Emerald Quartzite",
    origin: "Bahia, Brazil",
    finish: "Polished",
    category: "Quartzite",
    colorGroups: ["Green"],
    swatchColor: "#265c4a",
    roughness: 0.11,
    normalStrength: 2.2,
    textureUrl: "/tasarla/taslar/emerald-quartzite.webp",
  },
  {
    id: "verde-alpi",
    name: "Verde Alpi",
    origin: "Aosta Valley, Italy",
    finish: "Polished",
    category: "Marble",
    colorGroups: ["Green"],
    swatchColor: "#1d3b2c",
    roughness: 0.1,
    normalStrength: 2.15,
    textureUrl: "/tasarla/taslar/verde-alpi.webp",
  },
  {
    id: "rosso-levanto",
    name: "Rosso Levanto",
    origin: "Liguria, Italy",
    finish: "Polished",
    category: "Marble",
    colorGroups: ["Warm Tones", "Blue & Purple"],
    swatchColor: "#581c20",
    roughness: 0.09,
    normalStrength: 2.1,
    textureUrl: "/tasarla/taslar/rosso-levanto.webp",
  },
] as const;

export const STONE_BY_ID: Record<string, StoneSpec> = Object.fromEntries(
  STONES.map((stone) => [stone.id, stone]),
);

const ALL_STONE_IDS = STONES.map((s) => s.id);

export const ROOMS: Record<RoomId, RoomSpec> = {
  mutfak: {
    id: "mutfak",
    name: "Kitchen",
    subtitle: "Monolithic waterfall island, walnut cabinetry & stone backsplash",
    baseImageUrl: "/tasarla/mutfak/oda.webp",
    effectImageUrl: "/tasarla/mutfak/isik.webp",
    compatibleStoneIds: ALL_STONE_IDS,
    surfaces: {
      banko: {
        id: "banko",
        label: "Island Countertop",
        ariaPrefix: "Island countertop",
        defaultStoneId: "ancient-wood",
        regions: [],
      },
      duvar: {
        id: "duvar",
        label: "Backsplash and Back Counter",
        ariaPrefix: "Backsplash and back counter",
        defaultStoneId: "ancient-wood",
        regions: [],
      },
      zemin: {
        id: "zemin",
        label: "Floor",
        ariaPrefix: "Floor",
        defaultStoneId: "arabescato-corchia",
        regions: [],
      },
    },
  },
  lobi: {
    id: "lobi",
    name: "Hotel lobby",
    subtitle: "Bookmatched stone feature wall, reception monolith & tiled floor",
    baseImageUrl: "/tasarla/lobi/oda.webp",
    effectImageUrl: "/tasarla/lobi/isik.webp",
    compatibleStoneIds: ALL_STONE_IDS,
    surfaces: {
      banko: {
        id: "banko",
        label: "Reception Desk",
        ariaPrefix: "Reception desk",
        defaultStoneId: "ancient-wood",
        regions: [],
      },
      duvar: {
        id: "duvar",
        label: "Feature Wall",
        ariaPrefix: "Feature wall",
        defaultStoneId: "ava-blue",
        regions: [],
      },
      zemin: {
        id: "zemin",
        label: "Floor",
        ariaPrefix: "Floor",
        defaultStoneId: "arabescato-corchia",
        regions: [],
      },
    },
  },
  banyo: {
    id: "banyo",
    name: "Bathroom",
    subtitle: "Floating stone vanity, backlit mirror wall & tiled stone floor",
    baseImageUrl: "/tasarla/banyo/oda.webp",
    effectImageUrl: "/tasarla/banyo/isik.webp",
    compatibleStoneIds: ALL_STONE_IDS,
    surfaces: {
      banko: {
        id: "banko",
        label: "Floating Vanity",
        ariaPrefix: "Floating vanity",
        defaultStoneId: "travertine-silver",
        regions: [],
      },
      duvar: {
        id: "duvar",
        label: "Vanity Wall",
        ariaPrefix: "Vanity wall",
        defaultStoneId: "verde-alpi",
        regions: [],
      },
      zemin: {
        id: "zemin",
        label: "Floor",
        ariaPrefix: "Floor",
        defaultStoneId: "nero-marquina",
        regions: [],
      },
    },
  },
};

export const ROOM_LIST: readonly RoomSpec[] = [
  ROOMS.mutfak,
  ROOMS.lobi,
  ROOMS.banyo,
];
