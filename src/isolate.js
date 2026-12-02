import * as THREE from "three";
import { R } from "./data/regions.js";
import { scene, camera, controls, TARGET, MIN_DISTANCE, MAX_DISTANCE, environment, rimMat } from "./scene.js";
import { hemis, regionMeshes } from "./brain.js";
import { state, iso } from "./state.js";

const V3 = THREE.Vector3;

/* =================================================================
   Camera tween (direction, distance and orbit centre)
   ================================================================= */
const tween = { active: false };
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export function dirFor(view) {
  return ({ left: [1, 0.18, 0.12], right: [-1, 0.18, 0.12], top: [0.0001, 1, -0.32], front: [0.08, 0.15, 1], back: [-0.08, 0.2, -1], medial: [-1, 0.12, 0.15] })[view];
}
export function flyTo(dir, dist, target) {
  const from = camera.position.clone().sub(controls.target);
  tween.d0 = from.length(); tween.from = from.normalize(); tween.to = new V3(...dir).normalize();
  tween.d1 = dist || Math.min(Math.max(tween.d0, 4.4), 6.2);
  tween.tg0 = controls.target.clone(); tween.tg1 = (target || controls.target).clone();
  tween.t0 = performance.now(); tween.active = true;
}
/* the user grabbed the model: jump to the tween's end target and stop */
export function cancelTween() {
  if (tween.active) { controls.target.copy(tween.tg1); tween.active = false; }
}
/* advance the tween; call once per frame before controls.update() */
export function updateTween(t) {
  if (!tween.active) return;
  const k = Math.min(1, (t - tween.t0) / 950), e = ease(k);
  const d = tween.from.clone().lerp(tween.to, e);
  if (d.lengthSq() < 1e-6) d.set(0, 1, 0);
  d.normalize().multiplyScalar(tween.d0 + (tween.d1 - tween.d0) * e);
  controls.target.lerpVectors(tween.tg0, tween.tg1, e);
  camera.position.copy(controls.target).add(d);
  if (k >= 1) tween.active = false;
}

/* =================================================================
   Isolation: pull parts out of the brain and orbit them alone
   (the panel, pins and colours are refreshed by the callers in ui.js)
   ================================================================= */
function extractCortex(r) {
  const geos = [];
  for (const h of hemis) {
    if (r.left && h.side < 0) continue;
    const idx = h.geo.index.array, P = h.geo.attributes.position.array, N = h.geo.attributes.normal.array;
    const map = new Map(), pos = [], nor = [], col = [], ind = [];
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      if ((h.reg[a] === r.idx) + (h.reg[b] === r.idx) + (h.reg[c] === r.idx) < 2) continue;
      for (const v of [a, b, c]) {
        let k = map.get(v);
        if (k === undefined) {
          k = pos.length / 3; map.set(v, k);
          pos.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]); nor.push(N[3 * v], N[3 * v + 1], N[3 * v + 2]);
          const sh = 0.4 + 0.6 * Math.pow(h.cav[v], 0.85); col.push(sh, sh, sh);
        }
        ind.push(k);
      }
    }
    if (!ind.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(ind); g.computeBoundsTree(); geos.push(g);
  }
  return geos;
}
function disposeIso() {
  if (!iso.group) return;
  scene.remove(iso.group);
  iso.group.traverse(o => { if (o.material) o.material.dispose(); if (o.userData.own && o.geometry) o.geometry.dispose(); });
  iso.group = null; iso.meshes = []; iso.ids = [];
}

/* Build a stand-alone copy of the given regions and fly the camera to it. */
export function enterIsolation(ids, label) {
  disposeIso();
  const g = new THREE.Group();
  for (const id of ids) {
    const r = R[id];
    const own = r.kind === "cortex";
    const geos = own ? extractCortex(r) : (regionMeshes[id] || []).map(m => m.geometry);
    for (const geo of geos) {
      const m = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ vertexColors: true, color: new THREE.Color(r.color), roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.45, side: THREE.DoubleSide, envMap: environment, envMapIntensity: 0.4 }));
      m.userData.region = r.idx; m.userData.own = own;
      if (id === "cc") m.scale.x = 3.2;
      g.add(m); iso.meshes.push(m);
      const rm = new THREE.Mesh(geo, rimMat([63, 242, 255], 1.1)); rm.scale.copy(m.scale); rm.renderOrder = 4; g.add(rm);
    }
  }
  scene.add(g); iso.group = g; iso.ids = ids.slice(); iso.label = label; state.iso = true; state.hideRight = false;
  const box = new THREE.Box3().setFromObject(g);
  const c = box.getCenter(new V3()); const rad = Math.max(0.08, box.getSize(new V3()).length() / 2);
  const dist = rad / Math.sin(THREE.MathUtils.degToRad(Math.min(camera.fov, camera.fov * camera.aspect) / 2)) * 1.08;
  controls.minDistance = dist * 0.35; controls.maxDistance = Math.max(dist * 3, 4);
  const dir = camera.position.clone().sub(controls.target).normalize();
  flyTo([dir.x, dir.y, dir.z], dist, c);
}

/* Put the full brain back. Returns false if nothing was isolated. */
export function exitIsolation() {
  if (!state.iso) return false;
  disposeIso(); state.iso = false;
  controls.minDistance = MIN_DISTANCE; controls.maxDistance = MAX_DISTANCE;
  state.hideRight = state.view === "medial" || (state.sel && state.sel.kind === "region" && R[state.sel.id].view === "medial");
  const dir = camera.position.clone().sub(controls.target).normalize();
  flyTo([dir.x, dir.y, dir.z], 5.0, TARGET);
  return true;
}

/* pulse the isolated parts' rim glow; call once per frame */
export function animateIsolation(t) {
  if (iso.group) for (const o of iso.group.children) if (o.material.uniforms) o.material.uniforms.uI.value = 0.55 + 0.2 * Math.sin(t * 0.003);
}
