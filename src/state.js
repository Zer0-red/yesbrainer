import { REGIONS, R, F } from "./data/regions.js";

/* =================================================================
   Shared app state
   sel        null | { kind: "region" | "func", id }
   hover      region idx under the pointer (or -1)
   hideRight  right hemisphere hidden to show the medial surface
   iso        a part or network is pulled out on its own
   ================================================================= */
export const state = { sel: null, hover: -1, atlas: true, xrayUser: false, view: "left", hideRight: false, iso: false };
export const iso = { group: null, ids: [], meshes: [], label: "" };

/* 2 = highlighted by the selection, 1 = nothing selected, 0 = dimmed */
export function emphasis(idx) {
  const s = state.sel; if (!s) return 1;
  if (s.kind === "region") return R[s.id].idx === idx ? 2 : 0;
  return F[s.id].roles[REGIONS[idx].id] ? 2 : 0;
}

/* the selection includes deep structures, so the cortex turns see-through */
export function needsXray() {
  const s = state.sel; if (!s || state.iso) return false;
  if (s.kind === "region") return R[s.id].kind === "deep" && R[s.id].view !== "medial";
  return Object.keys(F[s.id].roles).some(id => R[id].kind === "deep");
}
