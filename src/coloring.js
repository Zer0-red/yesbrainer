import * as THREE from "three";
import { REGIONS, R } from "./data/regions.js";
import { state, iso, emphasis, needsXray } from "./state.js";
import { hemis, regionMeshes, cortexMat, cortexUniforms, LOOK } from "./brain.js";
import { pedestal } from "./scene.js";
import { $, setPressed } from "./dom.js";

/* =================================================================
   Colouring: atlas colours, selection emphasis, hover, X-ray
   Colours are sRGB hex; with colour management on, THREE.Color converts
   them to the linear working space (same as the original r147 setup).
   ================================================================= */
const lin = hex => new THREE.Color(hex);
const TISSUE = lin("#e4d2ca");
const DIM = lin("#7f899c");
const HOVER = lin("#3ff2ff");
const RC = REGIONS.map(r => lin(r.color));

function regionColor(idx, out) {
  if (idx === state.hover) return out.copy(HOVER);
  const e = emphasis(idx);
  if (e === 2) { out.copy(TISSUE).lerp(RC[idx], 0.9).multiplyScalar(1.1); }
  else if (e === 1) { out.copy(TISSUE); if (state.atlas) out.lerp(RC[idx], 0.78); }
  else { out.copy(DIM); if (state.atlas) out.lerp(RC[idx], 0.14); out.multiplyScalar(0.7); }
  return out;
}
function isRightMesh(m) {
  const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox();
  return g.boundingBox.max.x < 0.02;
}

/* Repaint every part of the model from the current state. */
export function recolor() {
  const xray = !state.iso && (state.xrayUser || needsXray());
  const pal = REGIONS.map((r, i) => regionColor(i, new THREE.Color()));
  pal.forEach((c, i) => c.toArray(cortexUniforms.uPalette.value, 3 * i)); // the cortex shader reads these 23 colours
  cortexUniforms.uBorder.value = state.atlas ? LOOK.border : 1;            // region outlines only in atlas mode
  for (const h of hemis) {
    h.mesh.visible = !state.iso && !(state.hideRight && h.side < 0);
    h.mesh.renderOrder = xray ? 2 : -1;      // opaque: draw first so hidden deep parts are skipped
    h.rim.visible = h.mesh.visible && xray;  // separate rim pass only in X-ray (see cortexUniforms)
    h.rim.material.uniforms.uI.value = 0.9;
  }
  cortexUniforms.uRimI.value = xray ? 0 : 0.32;
  pedestal.visible = !state.iso;
  // `transparent` changes the compiled shader, so only flag a rebuild when it flips
  if (cortexMat.transparent !== xray) { cortexMat.transparent = xray; cortexMat.needsUpdate = true; }
  cortexMat.opacity = xray ? 0.1 : 1; cortexMat.depthWrite = !xray;
  for (const id in regionMeshes) {
    const r = R[id], e = emphasis(r.idx), hov = r.idx === state.hover;
    for (const m of regionMeshes[id]) {
      if (hov) m.material.color.copy(HOVER);
      else if (r.kind === "deep" && e === 1) m.material.color.copy(RC[r.idx]).lerp(TISSUE, state.atlas ? 0.15 : 0.35);
      else if (r.kind === "hind" && e === 1 && !state.atlas) m.material.color.copy(TISSUE).multiplyScalar(0.95);
      else m.material.color.copy(pal[r.idx]);
      m.material.emissive.copy(hov ? HOVER : RC[r.idx]).multiplyScalar(hov ? 0.45 : e === 2 ? 0.22 : 0);
      const fade = xray && e === 0 && !hov ? (r.kind === "hind" ? 0.18 : 0.3) : 1;
      if (m.material.transparent !== fade < 1) { m.material.transparent = fade < 1; m.material.needsUpdate = true; }
      m.material.opacity = fade; m.material.depthWrite = fade === 1;
      m.visible = !state.iso && !(state.hideRight && isRightMesh(m));
    }
  }
  for (const m of iso.meshes) {
    const idx = m.userData.region, hov = idx === state.hover;
    m.material.color.copy(hov ? HOVER : RC[idx]).lerp(TISSUE, hov ? 0 : 0.12);
    m.material.emissive.copy(hov ? HOVER : RC[idx]).multiplyScalar(hov ? 0.4 : 0.1);
  }
  setPressed($("t-xray"), xray);
  const st = $("status");
  const msgs = [];
  if (!state.iso && needsXray() && !state.xrayUser) msgs.push("X-ray on: cortex made transparent to show deep structures");
  if (!state.iso && state.hideRight) msgs.push("Right hemisphere hidden to show the medial surface");
  if (state.iso) msgs.push("Isolated: drag to rotate it on its own");
  st.hidden = !msgs.length; st.textContent = msgs.join(" · ");
}
