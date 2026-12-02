import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/* =================================================================
   Renderer, camera, controls, lights, pedestal and rim shader
   ================================================================= */
const canvas = document.getElementById("gl");

// Colour management is on by default since three r152 (this replaces the old
// `ColorManagement.legacyMode = false`). Hex colours are read as sRGB and
// converted to linear, which is what the original r147 build did.
THREE.ColorManagement.enabled = true;

function createRenderer() {
  try {
    return new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch (err) {
    document.getElementById("loading").textContent = "3D graphics (WebGL) are not available in this browser.";
    throw err;
  }
}

export const renderer = createRenderer();
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); // 1.5 instead of 2: ~44% fewer pixels on Retina screens
renderer.outputColorSpace = THREE.SRGBColorSpace; // was `outputEncoding = sRGBEncoding`, deprecated in r152 and since removed
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.82;
renderer.setClearColor(0x000000, 0);

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(34, 1, 0.02, 60);
export const TARGET = new THREE.Vector3(0, -0.22, 0);

/* orbit limits for the whole brain (isolation mode changes them temporarily) */
export const MIN_DISTANCE = 2.6;
export const MAX_DISTANCE = 11;

export const controls = new OrbitControls(camera, canvas);
// Newer OrbitControls leave an inline `cursor: auto` on the canvas (connect()
// calls disconnect() first), which would override the crosshair hover cursor
// in style.css. Clear it so the stylesheet decides again.
canvas.style.cursor = "";
controls.target.copy(TARGET);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.enablePan = false; controls.minDistance = MIN_DISTANCE; controls.maxDistance = MAX_DISTANCE;
controls.rotateSpeed = 0.75; controls.autoRotateSpeed = 0.7;

/* Image-based lighting from three's studio "room".
   Two r147 → r187 differences are undone here so the brain is lit as before:
   - RoomEnvironment was later moved 3.5 units down (`position.y = -3.5`),
     which changes what the environment camera sees. Put it back at 0.
   - Since r163 a material lit by `scene.environment` ignores its own
     `envMapIntensity` (it uses `scene.environmentIntensity` instead). Our
     materials rely on per-material intensities (0.4 / 0.6), so they get this
     texture as their own `envMap` (see brain.js and isolate.js). */
export const environment = (() => {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  room.position.y = 0;
  const texture = pmrem.fromScene(room, 0.04).texture;
  room.dispose(); pmrem.dispose();
  return texture;
})();
scene.environment = environment;

// three r155 switched to physically based light units and r165 removed the
// legacy mode. In r147 (legacy mode) directional and hemisphere light
// intensities were multiplied by π internally, so they are scaled by π here
// to light the brain exactly as before.
const LEGACY_LIGHT_SCALE = Math.PI;
scene.add(new THREE.HemisphereLight(0xd6e4ff, 0x10183a, 0.25 * LEGACY_LIGHT_SCALE));
const key = new THREE.DirectionalLight(0xffffff, 1.0 * LEGACY_LIGHT_SCALE); key.position.set(3, 5, 4); scene.add(key);
const rimL = new THREE.DirectionalLight(0x4f8fff, 1.3 * LEGACY_LIGHT_SCALE); rimL.position.set(-4, 2, -5); scene.add(rimL);
const rimC = new THREE.DirectionalLight(0x3ff2ff, 0.55 * LEGACY_LIGHT_SCALE); rimC.position.set(4, -1.5, -4); scene.add(rimC);
const fill = new THREE.DirectionalLight(0xffe6dc, 0.25 * LEGACY_LIGHT_SCALE); fill.position.set(-2, -3, 3); scene.add(fill);

/* holographic pedestal */
export const pedestal = new THREE.Group(); pedestal.position.set(0, -1.3, -0.1); pedestal.scale.setScalar(0.75); scene.add(pedestal);
{
  const grid = new THREE.PolarGridHelper(1.5, 16, 5, 96, 0x3ff2ff, 0x2f6bff);
  grid.material.transparent = true; grid.material.opacity = 0.22; grid.material.depthWrite = false; pedestal.add(grid);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.49, 1.53, 160), new THREE.MeshBasicMaterial({ color: 0x3ff2ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; pedestal.add(ring);
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(60,130,255,0.55)"); gr.addColorStop(0.5, "rgba(40,100,255,0.16)"); gr.addColorStop(1, "rgba(30,80,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  // The texture keeps the default colour space (NoColorSpace), which samples the
  // canvas pixels as-is, just like r147's default LinearEncoding. Marking it
  // SRGBColorSpace would darken the glow.
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = -0.005; pedestal.add(glow);
}

/* fresnel rim shader for the holographic edge glow.
   A plain ShaderMaterial gets no tone mapping or colour-space conversion
   (no <colorspace_fragment> include), so `rgb` is written straight to the
   screen, as in the original. */
export function rimMat(rgb, intensity) {
  return new THREE.ShaderMaterial({
    uniforms: { uC: { value: new THREE.Vector3(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255) }, uI: { value: intensity } },
    vertexShader: "varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }",
    fragmentShader: "uniform vec3 uC; uniform float uI; varying vec3 vN; varying vec3 vV; void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); f = pow(f, 3.0); gl_FragColor = vec4(uC * f * uI, 1.0); }",
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthFunc: THREE.LessEqualDepth, side: THREE.FrontSide
  });
}

/* size the drawing buffer to the stage and widen the vertical FOV on tall screens */
export function resizeRenderer(width, height) {
  renderer.setSize(width, height, false); camera.aspect = width / Math.max(1, height);
  camera.fov = camera.aspect < 1.05 ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(17)) * 1.05 / camera.aspect)) : 34;
  camera.updateProjectionMatrix();
}
