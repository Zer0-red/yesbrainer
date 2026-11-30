import * as THREE from "three";
import { scene } from "./scene.js";
import { anchors } from "./brain.js";

/* =================================================================
   Pathways (animated signal flow for networks)
   ================================================================= */
const pathGroup = new THREE.Group(); scene.add(pathGroup);
let pulses = [];

export function clearPaths() {
  pathGroup.children.slice().forEach(o => { pathGroup.remove(o); o.geometry.dispose(); o.material.dispose(); });
  pulses = [];
}

export function buildPaths(func) {
  clearPaths(); if (!func.path) return;
  const col = new THREE.Color(func.color);
  const center = new THREE.Vector3(0.35, -0.15, 0);
  for (const [a, b] of func.path) {
    const A = anchors[a], B = anchors[b]; if (!A || !B) continue;
    const mid = A.clone().add(B).multiplyScalar(0.5);
    const out = mid.clone().sub(center); out.x = Math.abs(out.x) + 0.25; out.normalize();
    const curve = new THREE.QuadraticBezierCurve3(A.clone(), mid.add(out.multiplyScalar(0.1 + 0.12 * A.distanceTo(B))), B.clone());
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.011, 8, false),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, depthTest: false }));
    tube.renderOrder = 10; pathGroup.add(tube);
    const K = 4;
    const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.028, 12, 8),
      new THREE.MeshBasicMaterial({ color: col.clone().lerp(new THREE.Color(1, 1, 1), 0.25), transparent: true, opacity: 0.95, depthTest: false }), K);
    // Unlike r147, newer three culls an InstancedMesh by a bounding sphere computed
    // once from its first instance positions, which goes stale as the pulses move.
    // Culling a handful of pulses gains nothing, so turn it off.
    inst.frustumCulled = false;
    inst.renderOrder = 11; pathGroup.add(inst);
    pulses.push({ curve, inst, K, off: Math.random() });
  }
}

const _m = new THREE.Matrix4(), _p = new THREE.Vector3();
/* move the pulses along their curves; call once per frame */
export function animatePulses(t) {
  for (const pu of pulses) {
    for (let k = 0; k < pu.K; k++) {
      const u = (t * 0.00028 + pu.off + k / pu.K) % 1;
      pu.curve.getPoint(u, _p); const s = Math.sin(u * Math.PI) * 0.9 + 0.2;
      _m.makeScale(s, s, s).setPosition(_p); pu.inst.setMatrixAt(k, _m);
    }
    pu.inst.instanceMatrix.needsUpdate = true;
  }
}
