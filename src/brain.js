import * as THREE from "three";
import { REGIONS, R } from "./data/regions.js";
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from "three-mesh-bvh";
import { scene, environment, rimMat } from "./scene.js";

// Fast picking: every mesh with a bounds tree (built in addCortexSurface /
// addRegionMesh / isolation) is raycast through a BVH instead of testing every
// triangle. Meshes without one fall back to the normal raycast.
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

/* =================================================================
   Brain model
   -----------------------------------------------------------------
   The rest of the app only talks to the brain through these exports:

     hemis         cortical surfaces, one per hemisphere:
                   { side, geo, reg, cav, n, mesh, rim }
                     side  +1 = left hemisphere (+x), -1 = right
                     geo   indexed BufferGeometry with position and normal
                           (addCortexSurface adds aRegion / aFold / aEdge)
                     reg   Uint8Array, region idx (REGIONS[i].idx) per vertex
                     cav   Float32Array 0..1 per vertex, 0 = bottom of a sulcus
                           (darkens the folds)
     regionMeshes  id → [Mesh] for structures that are separate meshes
                   (deep nuclei, cerebellum, brainstem); mesh.userData.region = idx
     pickables     flat list of those meshes, for raycasting
     anchors       id → Vector3 where labels and pathways attach

   buildBrain() fills them procedurally. To use an anatomical model instead
   (e.g. a .glb in public/models/ loaded with GLTFLoader), give each cortical
   hemisphere to addCortexSurface({ side, geo, reg, cav }), each separate
   structure to addRegionMesh(id, geometry), then call computeAnchors().
   Nothing outside this file needs to change.
   ================================================================= */
export const hemis = [];
export const regionMeshes = {}; // id -> [mesh, ...]
export const pickables = [];
export const anchors = {};

/* =================================================================
   Look of the cortex (all the visual tuning in one place)
   ================================================================= */
export const LOOK = {
  gyrusWidth: 0.55,        // noise band that rises to a gyral crown; wider = rounder gyri (was 0.34, flat-topped)
  sulcusDepth: 0.08,       // how far the sulci sink below the crowns (was 0.07)
  foldShadeMin: 0.3,       // brightness at the bottom of a sulcus (was 0.4)
  foldTint: [0.7, 0.42, 0.45], // warm, blood-red tone mixed into deep folds
  border: 0.72,            // brightness of the thin outline between atlas regions (1 = no outline)
};

/* per-vertex colour multiplier from fold depth (cav: 0 = bottom of a sulcus, 1 = crown) */
export function foldRGB(cav) {
  const sh = LOOK.foldShadeMin + (1 - LOOK.foldShadeMin) * Math.pow(cav, 1.1);
  const w = 1 - Math.pow(1 - cav, 2); // tint only the deeper part of each fold
  return LOOK.foldTint.map(t => sh * (t + (1 - t) * w));
}

/* =================================================================
   Noise (3D simplex, Gustavson)
   ================================================================= */
const noise3 = (() => {
  const g3 = [1,1,0,-1,1,0,1,-1,0,-1,-1,0,1,0,1,-1,0,1,1,0,-1,-1,0,-1,0,1,1,0,-1,1,0,1,-1,0,-1,-1];
  const p = new Uint8Array(256); for (let i = 0; i < 256; i++) p[i] = i;
  let s = 20261130; for (let i = 255; i > 0; i--) { s = (s * 1664525 + 1013904223) >>> 0; const j = s % (i + 1); const t = p[i]; p[i] = p[j]; p[j] = t; }
  const perm = new Uint8Array(512), pm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; pm[i] = perm[i] % 12; }
  const F3 = 1 / 3, G3 = 1 / 6;
  return function (x, y, z) {
    const s = (x + y + z) * F3; const i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s);
    const t = (i + j + k) * G3; const x0 = x - i + t, y0 = y - j + t, z0 = z - k + t;
    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) { if (y0 >= z0) { i1=1;j1=0;k1=0;i2=1;j2=1;k2=0; } else if (x0 >= z0) { i1=1;j1=0;k1=0;i2=1;j2=0;k2=1; } else { i1=0;j1=0;k1=1;i2=1;j2=0;k2=1; } }
    else { if (y0 < z0) { i1=0;j1=0;k1=1;i2=0;j2=1;k2=1; } else if (x0 < z0) { i1=0;j1=1;k1=0;i2=0;j2=1;k2=1; } else { i1=0;j1=1;k1=0;i2=1;j2=1;k2=0; } }
    const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2*G3, y2 = y0 - j2 + 2*G3, z2 = z0 - k2 + 2*G3;
    const x3 = x0 - 1 + 3*G3, y3 = y0 - 1 + 3*G3, z3 = z0 - 1 + 3*G3;
    const ii = i & 255, jj = j & 255, kk = k & 255;
    let n = 0, tt, g;
    tt = 0.6 - x0*x0 - y0*y0 - z0*z0; if (tt > 0) { g = pm[ii + perm[jj + perm[kk]]] * 3; tt *= tt; n += tt*tt*(g3[g]*x0 + g3[g+1]*y0 + g3[g+2]*z0); }
    tt = 0.6 - x1*x1 - y1*y1 - z1*z1; if (tt > 0) { g = pm[ii+i1 + perm[jj+j1 + perm[kk+k1]]] * 3; tt *= tt; n += tt*tt*(g3[g]*x1 + g3[g+1]*y1 + g3[g+2]*z1); }
    tt = 0.6 - x2*x2 - y2*y2 - z2*z2; if (tt > 0) { g = pm[ii+i2 + perm[jj+j2 + perm[kk+k2]]] * 3; tt *= tt; n += tt*tt*(g3[g]*x2 + g3[g+1]*y2 + g3[g+2]*z2); }
    tt = 0.6 - x3*x3 - y3*y3 - z3*z3; if (tt > 0) { g = pm[ii+1 + perm[jj+1 + perm[kk+1]]] * 3; tt *= tt; n += tt*tt*(g3[g]*x3 + g3[g+1]*y3 + g3[g+2]*z3); }
    return 32 * n;
  };
})();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gauss = (d, w) => Math.exp(-(d / w) * (d / w));

/* =================================================================
   Geometry: cerebral hemispheres
   ================================================================= */
function weldSphere(detail) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const a = g.attributes.position.array; g.dispose();
  const map = new Map(); const pos = []; const index = new Uint32Array(a.length / 3);
  for (let i = 0, v = 0; i < a.length; i += 3, v++) {
    const k = Math.round(a[i] * 1e5) + "," + Math.round(a[i + 1] * 1e5) + "," + Math.round(a[i + 2] * 1e5);
    let id = map.get(k);
    if (id === undefined) { id = pos.length / 3; map.set(k, id); pos.push(a[i], a[i + 1], a[i + 2]); }
    index[v] = id;
  }
  return { pos: new Float32Array(pos), index };
}

const sylvianY = z => -0.06 - 0.13 * z;
const centralZ = y => 0.13 - 0.3 * y + 0.02 * Math.sin(y * 12);

function classify(px, py, pz, lx, dy, side) {
  const ys = sylvianY(pz), zc = centralZ(py);
  const medial = lx < -0.55;
  if (medial) {
    const e = Math.hypot((pz - 0.03) / 0.56, py / 0.29);
    if (e > 1.02 && e < 1.6 && pz > -0.02 && py > -0.22) return "acc";
  }
  if (pz < -0.8 + 0.08 * py) return "occipital";
  if (dy < -0.28 && pz > 0.42 && px < 0.42) return "ofc";
  if (py < ys && pz < 0.8) {
    if (side > 0 && !medial && px > 0.4 && pz > -0.64 && pz < -0.2 && py > ys - 0.19) return "wernicke";
    if (!medial && px > 0.38 && pz >= -0.2 && pz < 0.2 && py > ys - 0.14) return "auditory";
    return "temporal";
  }
  if (side > 0 && !medial && px > 0.42 && pz > 0.33 && pz < 0.63 && py > -0.26 && py < 0.1) return "broca";
  const d = pz - zc;
  if (d >= 0 && d < 0.175) return "motor";
  if (d < 0 && d > -0.175) return "somato";
  if (d <= -0.175) return "parietal";
  if (d < 0.42) return "premotor";
  return "prefrontal";
}

function buildHemisphere(side) {
  const { pos, index } = weldSphere(74);
  const n = pos.length / 3;
  const out = new Float32Array(n * 3), reg = new Uint8Array(n), cav = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const dx = pos[3 * i], dy = pos[3 * i + 1], dz = pos[3 * i + 2];
    const lx = dx * side;
    const front = Math.max(0, dz);
    const rxL = 0.78 * (1 - 0.14 * front * front) * (1 - 0.06 * Math.max(0, dy));
    const rx = 0.09 + (rxL - 0.09) * smooth(-0.3, 0.3, lx);
    const rz = 1.12;
    const pz0 = dz * rz;
    const tb = gauss(pz0 - 0.12, 0.52) * smooth(-0.15, 0.55, lx);
    const ry = dy > 0 ? 0.74 * (1 - 0.08 * front) : 0.36 + 0.25 * tb;
    const px = lx * rx, py = dy * ry, pz = pz0;
    let nx = lx / rx, ny = dy / ry, nz = dz / rz; const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;

    // gyri: narrow sulci at zero-crossings of domain-warped noise
    const f = 3.9, ox = side * 11.3;
    let qx = px * f + ox, qy = py * f, qz = pz * f * 0.72;
    const w = 0.6;
    const wx = noise3(qx + 5.2, qy + 1.3, qz + 7.7), wy = noise3(qx + 9.1, qy + 3.4, qz + 2.2), wz = noise3(qx + 1.7, qy + 8.8, qz + 4.6);
    qx += w * wx; qy += w * wy; qz += w * wz;
    const nv = noise3(qx, qy, qz) + 0.12 * noise3(qx * 2.1 + 3.1, qy * 2.1, qz * 2.1);
    const an = Math.abs(nv);
    let g = smooth(0.0, LOOK.gyrusWidth, an);
    g = Math.sin(g * Math.PI / 2);                                     // rounded crown

    const ys = sylvianY(pz), zc = centralZ(py), dc = pz - zc;
    const above = smooth(-0.02, 0.07, py - ys);
    const lat = smooth(0.12, 0.42, lx);
    const strip = (1 - smooth(0.17, 0.27, Math.abs(dc))) * above;
    g += (1 - g) * strip * 0.75;
    const stg = gauss(py - (ys - 0.075), 0.06) * lat * (1 - smooth(0.0, 0.05, py - ys));
    g += (1 - g) * stg * 0.85;

    let s = -LOOK.sulcusDepth * (1 - g);
    s -= 0.07 * gauss(dc, 0.022) * above;                              // central sulcus
    s -= 0.04 * gauss(dc - 0.175, 0.02) * above;                       // precentral sulcus
    s -= 0.04 * gauss(dc + 0.175, 0.02) * above;                       // postcentral sulcus
    const winS = smooth(-0.62, -0.45, pz) * (1 - smooth(0.7, 0.82, pz));
    s -= 0.09 * gauss(py - ys, 0.032) * lat * winS;                    // lateral (Sylvian) fissure
    const winT = smooth(-0.62, -0.45, pz) * (1 - smooth(0.5, 0.65, pz));
    s -= 0.04 * gauss(py - (ys - 0.155), 0.02) * lat * winT;           // superior temporal sulcus
    const med = 1 - smooth(-0.7, -0.45, lx);
    s -= 0.04 * gauss(py - 0.43, 0.02) * med * smooth(-0.35, -0.2, pz) * (1 - smooth(0.6, 0.72, pz)); // cingulate sulcus
    s -= 0.05 * gauss(py - (-0.02 + 0.25 * (pz + 0.9)), 0.022) * med * (1 - smooth(-0.82, -0.7, pz)); // calcarine region

    const fx = px + nx * s, fy = py + ny * s, fz = pz + nz * s;
    out[3 * i] = side * (0.1 + fx);
    out[3 * i + 1] = fy; out[3 * i + 2] = fz;
    cav[i] = Math.min(1, Math.max(0, 1 + s / (LOOK.sulcusDepth + 0.015)));
    const jy = 0.035 * noise3(px * 6 + 40, py * 6, pz * 6), jz = 0.035 * noise3(px * 6, py * 6 + 40, pz * 6);
    reg[i] = R[classify(px, py + jy, pz + jz, lx, dy, side)].idx;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(out, 3));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return { side, geo, reg, cav, n };
}

/* Winding check: world x = side*(0.1 + lx*rx) = side*0.1 + dx*rx, monotone in dx for both sides, so no face flipping. */

/* Cortex colours come from a 23-entry palette uniform (one colour per region)
   indexed by each vertex's region, times its fold colour, darkened along
   region borders in atlas mode. recolor() only rewrites these uniforms, so
   hover and selection cost nothing per vertex. */
export const cortexUniforms = {
  uPalette: { value: new Float32Array(REGIONS.length * 3).fill(1) },
  uBorder: { value: LOOK.border },
  // Blue fresnel rim, added in the same pass when the cortex is opaque (it
  // used to be a second full draw of each hemisphere). In X-ray mode this is
  // 0 and the separate additive rim mesh draws it instead, since a rim added
  // inside a 10%-opaque fragment would be faded with it.
  uRimColor: { value: new THREE.Vector3(79 / 255, 143 / 255, 255 / 255) },
  uRimI: { value: 0.32 },
};

export const cortexMat = new THREE.MeshPhysicalMaterial({
  roughness: 0.58, metalness: 0, clearcoat: 0.22, clearcoatRoughness: 0.55,
  sheen: 0.12, sheenRoughness: 0.7, sheenColor: new THREE.Color("#ffd6cc"), envMap: environment, envMapIntensity: 0.4
});
cortexMat.onBeforeCompile = shader => {
  Object.assign(shader.uniforms, cortexUniforms);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>
attribute float aRegion;
attribute vec3 aFold;
attribute float aEdge;
uniform vec3 uPalette[${REGIONS.length}];
uniform float uBorder;
varying vec3 vRegionColor;`)
    .replace("#include <color_vertex>", `#include <color_vertex>
	vRegionColor = uPalette[int(aRegion + 0.5)] * aFold * mix(1.0, uBorder, aEdge);`);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>
varying vec3 vRegionColor;
uniform vec3 uRimColor;
uniform float uRimI;`)
    .replace("#include <color_fragment>", `#include <color_fragment>
	diffuseColor.rgb *= vRegionColor;`)
    .replace("#include <dithering_fragment>", `#include <dithering_fragment>
	// same fresnel as rimMat(): added after tone mapping, like the old additive pass
	gl_FragColor.rgb += uRimColor * pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.0) * uRimI;`);
};

/* Register one cortical hemisphere (see the contract at the top of this file). */
export function addCortexSurface(h) {
  const { geo } = h;
  h.n = h.n ?? geo.attributes.position.count;
  const region = new Float32Array(h.n), fold = new Float32Array(h.n * 3), edge = new Float32Array(h.n);
  for (let i = 0; i < h.n; i++) { region[i] = h.reg[i]; fold.set(foldRGB(h.cav[i]), 3 * i); }
  const idx = geo.index.array; // vertices on a triangle that spans two regions form the outline
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (h.reg[a] !== h.reg[b] || h.reg[b] !== h.reg[c]) edge[a] = edge[b] = edge[c] = 1;
  }
  geo.setAttribute("aRegion", new THREE.BufferAttribute(region, 1));
  geo.setAttribute("aFold", new THREE.BufferAttribute(fold, 3));
  geo.setAttribute("aEdge", new THREE.BufferAttribute(edge, 1));
  geo.computeBoundsTree();
  // renderOrder is switched by recolor(): -1 when opaque so the cortex draws
  // before the deep structures it hides (the GPU then skips shading them), 2 in X-ray
  h.mesh = new THREE.Mesh(geo, cortexMat); h.mesh.renderOrder = -1; scene.add(h.mesh);
  h.rim = new THREE.Mesh(geo, rimMat([79, 143, 255], 0.6)); h.rim.renderOrder = 3; scene.add(h.rim);
  hemis.push(h);
  return h;
}

/* =================================================================
   Geometry: deep structures, cerebellum, brainstem
   ================================================================= */
function meshMat(r) {
  return new THREE.MeshPhysicalMaterial({ color: new THREE.Color(r.color), vertexColors: true, roughness: 0.45, clearcoat: 0.35, clearcoatRoughness: 0.4, envMap: environment, envMapIntensity: 0.6 });
}
function whiteColors(geo) {
  const n = geo.attributes.position.count; const c = new Float32Array(n * 3).fill(1);
  geo.setAttribute("color", new THREE.BufferAttribute(c, 3)); return geo;
}
/* Register a separate mesh for region `id` (see the contract at the top of this file). */
export function addRegionMesh(id, geo) {
  geo.computeBoundsTree();
  const r = R[id]; const m = new THREE.Mesh(geo, meshMat(r));
  m.userData.region = r.idx; scene.add(m);
  (regionMeshes[id] = regionMeshes[id] || []).push(m); pickables.push(m); return m;
}
function ellipsoid(c, rad, bumps = 0) {
  const g = new THREE.SphereGeometry(1, 48, 32); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const b = bumps ? 1 + bumps * noise3(x * 3 + c[0] * 5, y * 3, z * 3) : 1;
    p.setXYZ(i, c[0] + x * rad[0] * b, c[1] + y * rad[1] * b, c[2] + z * rad[2] * b);
  }
  g.computeVertexNormals(); return whiteColors(g);
}
function taperTube(points, radiusFn, seg = 80, radial = 20) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, seg, 1, radial, false);
  const p = g.attributes.position; const C = new THREE.Vector3(), V = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg; curve.getPointAt(t, C);
    const env = Math.sqrt(Math.min(1, t / 0.06, (1 - t) / 0.06));
    const r = radiusFn(t) * Math.max(0.02, env);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j; V.fromBufferAttribute(p, k).sub(C).multiplyScalar(r).add(C); p.setXYZ(k, V.x, V.y, V.z);
    }
  }
  g.computeVertexNormals(); return whiteColors(g);
}

function buildDeep() {
  for (const s of [1, -1]) {
    const X = v => v * s;
    addRegionMesh("thalamus", ellipsoid([X(0.13), -0.03, -0.12], [0.11, 0.11, 0.2]));
    addRegionMesh("amygdala", ellipsoid([X(0.37), -0.36, 0.29], [0.07, 0.075, 0.09], 0.08));
    addRegionMesh("nacc", ellipsoid([X(0.12), -0.17, 0.36], [0.06, 0.055, 0.07]));
    addRegionMesh("vta", ellipsoid([X(0.04), -0.37, -0.02], [0.035, 0.03, 0.045]));
    addRegionMesh("insula", ellipsoid([X(0.55), -0.04, 0.13], [0.045, 0.17, 0.27], 0.12));
    addRegionMesh("striatum", ellipsoid([X(0.31), -0.03, 0.15], [0.075, 0.14, 0.23]));        // putamen
    addRegionMesh("striatum", taperTube([[X(0.19), 0.02, 0.43], [X(0.2), 0.2, 0.18], [X(0.21), 0.22, -0.18], [X(0.28), 0.08, -0.4], [X(0.37), -0.14, -0.3], [X(0.4), -0.26, -0.1]],
      t => 0.095 * Math.pow(1 - t, 1.3) + 0.018));                                                  // caudate
    addRegionMesh("hippocampus", taperTube([[X(0.36), -0.37, 0.18], [X(0.39), -0.33, -0.04], [X(0.34), -0.22, -0.28], [X(0.22), -0.08, -0.42], [X(0.12), 0.0, -0.4]],
      t => 0.065 * (1 - 0.55 * t)));
  }
  addRegionMesh("hypothalamus", ellipsoid([0, -0.25, 0.12], [0.09, 0.07, 0.11]));
  const cc = addRegionMesh("cc", taperTube([[0, -0.1, 0.36], [0, 0.02, 0.56], [0, 0.2, 0.34], [0, 0.25, 0.0], [0, 0.22, -0.3], [0, 0.08, -0.5], [0, -0.02, -0.42]],
    t => 0.045 + 0.02 * gauss(t - 0.08, 0.1) + 0.035 * gauss(t - 0.9, 0.1), 90, 16));
  cc.scale.x = 3.2;

  // brainstem
  addRegionMesh("brainstem", taperTube([[0, -0.2, -0.1], [0, -0.42, -0.1], [0, -0.62, -0.06], [0, -0.86, -0.18], [0, -1.0, -0.25], [0, -1.18, -0.3]],
    t => 0.135 + 0.075 * gauss(t - 0.36, 0.12) - 0.04 * smooth(0.5, 0.75, t) - 0.03 * smooth(0.8, 1, t), 90, 28));

  // cerebellum with transverse folia
  const g = new THREE.SphereGeometry(1, 180, 130); const p = g.attributes.position; const n = p.count;
  const cav = new Float32Array(n * 3); const c = [0, -0.5, -0.66];
  for (let i = 0; i < n; i++) {
    const dx = p.getX(i), dy = p.getY(i), dz = p.getZ(i);
    const rx = 0.58, ry = dy > 0 ? 0.22 : 0.26, rz = 0.36;
    let x = dx * rx, y = dy * ry, z = dz * rz;
    let nx = dx / rx, ny = dy / ry, nz = dz / rz; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const ang = Math.atan2(dy, dz);
    const warp = 0.9 * noise3(x * 4, y * 4 + 2, z * 4) + 0.35 * noise3(x * 9, 1, z * 9);
    const fol = Math.abs(Math.sin(ang * 26 + warp));
    let s = -0.022 * (1 - smooth(0.0, 0.45, fol));
    s -= 0.05 * gauss(ang - 1.9, 0.05);                                   // primary fissure
    s -= 0.06 * gauss(dx, 0.07) * (1 - smooth(-0.2, 0.3, dz));             // vermis notch at the back
    s -= 0.03 * gauss(dx, 0.1) * smooth(0.0, 0.6, dy);
    x += nx * s; y += ny * s; z += nz * s;
    p.setXYZ(i, c[0] + x, c[1] + y, c[2] + z);
    const sh = Math.min(1, Math.max(0, 1 + s / 0.04)); const v = 0.45 + 0.55 * sh;
    cav[3 * i] = cav[3 * i + 1] = cav[3 * i + 2] = v;
  }
  g.computeVertexNormals(); g.setAttribute("color", new THREE.BufferAttribute(cav, 3));
  addRegionMesh("cerebellum", g);
}

/* =================================================================
   Anchors (label positions; left hemisphere = +x)
   ================================================================= */
const SPECIAL_ANCHORS = { cerebellum: [0.36, -0.55, -0.92], brainstem: [0.13, -0.8, -0.1] };
export function computeAnchors() {
  const left = hemis.find(h => h.side > 0);
  const P = left.geo.attributes.position.array; const N = left.geo.attributes.normal.array;
  const sum = REGIONS.map(() => [0, 0, 0, 0]);
  for (let i = 0; i < left.n; i++) { const s = sum[left.reg[i]]; s[0] += P[3 * i]; s[1] += P[3 * i + 1]; s[2] += P[3 * i + 2]; s[3]++; }
  const best = REGIONS.map(() => [Infinity, -1]);
  for (let i = 0; i < left.n; i++) {
    const r = left.reg[i], s = sum[r]; if (!s[3]) continue;
    const d = (P[3 * i] - s[0] / s[3]) ** 2 + (P[3 * i + 1] - s[1] / s[3]) ** 2 + (P[3 * i + 2] - s[2] / s[3]) ** 2;
    if (d < best[r][0]) best[r] = [d, i];
  }
  REGIONS.forEach(r => {
    if (r.kind === "cortex" && best[r.idx][1] >= 0) {
      const i = best[r.idx][1];
      anchors[r.id] = new THREE.Vector3(P[3 * i] + N[3 * i] * 0.02, P[3 * i + 1] + N[3 * i + 1] * 0.02, P[3 * i + 2] + N[3 * i + 2] * 0.02);
    } else if (SPECIAL_ANCHORS[r.id]) {
      anchors[r.id] = new THREE.Vector3(...SPECIAL_ANCHORS[r.id]);
    } else if (regionMeshes[r.id]) {
      const m = regionMeshes[r.id][0]; m.geometry.computeBoundingBox(); const c = new THREE.Vector3(); m.geometry.boundingBox.getCenter(c);
      if (r.id === "cc") c.set(0.0, 0.24, 0.05);
      anchors[r.id] = c;
    }
  });
}

/* =================================================================
   Build the procedural brain
   ================================================================= */
export function buildBrain() {
  for (const side of [1, -1]) addCortexSurface(buildHemisphere(side));
  buildDeep();
  computeAnchors();
}
