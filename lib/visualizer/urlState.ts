import { ROOMS, RoomId, STONE_BY_ID, SurfaceId } from "./catalog";

export interface VisualizerSelection {
  oda: RoomId;
  banko: string;
  duvar: string;
  zemin: string;
}

export const DEFAULT_ROOM_ID: RoomId = "mutfak";

function resolveStoneForRoom(
  roomId: RoomId,
  surfaceId: SurfaceId,
  candidate: string | null,
): string {
  const room = ROOMS[roomId];
  if (candidate && STONE_BY_ID[candidate]) {
    return candidate;
  }
  return room.surfaces[surfaceId].defaultStoneId;
}

export function getDefaultSelection(roomId: RoomId = DEFAULT_ROOM_ID): VisualizerSelection {
  const room = ROOMS[roomId] ?? ROOMS[DEFAULT_ROOM_ID];
  return {
    oda: room.id,
    banko: room.surfaces.banko.defaultStoneId,
    duvar: room.surfaces.duvar.defaultStoneId,
    zemin: room.surfaces.zemin.defaultStoneId,
  };
}

/**
 * Parses URL search parameters (?oda=, ?banko=, ?duvar=, ?zemin=) into a validated
 * visualizer configuration, falling back to room defaults when params are
 * missing or unrecognized.
 */
export function parseVisualizerSearchParams(
  search: string | URLSearchParams,
): VisualizerSelection {
  const params =
    typeof search === "string" ? new URLSearchParams(search) : search;

  const rawRoom = params.get("oda");
  const oda: RoomId =
    rawRoom && rawRoom in ROOMS ? (rawRoom as RoomId) : DEFAULT_ROOM_ID;

  return {
    oda,
    banko: resolveStoneForRoom(oda, "banko", params.get("banko")),
    duvar: resolveStoneForRoom(oda, "duvar", params.get("duvar")),
    zemin: resolveStoneForRoom(oda, "zemin", params.get("zemin")),
  };
}

/**
 * Serializes visualizer selection into canonical URLSearchParams
 * (?oda=&banko=&duvar=&zemin=).
 */
export function buildVisualizerSearchParams(
  selection: VisualizerSelection,
): URLSearchParams {
  const params = new URLSearchParams();
  params.set("oda", selection.oda);
  params.set("banko", selection.banko);
  params.set("duvar", selection.duvar);
  params.set("zemin", selection.zemin);
  return params;
}

/**
 * Computes the accessible canvas aria-label purely from React/URL state,
 * completely decoupled from the WebGL render loop.
 */
export function formatVisualizerAriaLabel(
  selection: VisualizerSelection,
): string {
  const room = ROOMS[selection.oda];
  const bankoStone = STONE_BY_ID[selection.banko]?.name ?? selection.banko;
  const duvarStone = STONE_BY_ID[selection.duvar]?.name ?? selection.duvar;
  const zeminStone = STONE_BY_ID[selection.zemin]?.name ?? selection.zemin;

  return `${room.surfaces.banko.ariaPrefix}: ${bankoStone}. ${room.surfaces.duvar.ariaPrefix}: ${duvarStone}. ${room.surfaces.zemin.ariaPrefix}: ${zeminStone}. Scene: ${room.name}.`;
}
