import { Vector3 } from "three";
import { renderer, scene, camera, controls, TARGET, resizeRenderer } from "./scene.js";
import { buildBrain } from "./brain.js";
import { dirFor, updateTween, animateIsolation } from "./isolate.js";
import { animatePulses } from "./pathways.js";
import { initUI, startUI, doHover, updateHud } from "./ui.js";

const stage = document.getElementById("stage");

/* version label (values injected at build time by vite.config.js) */
const buildEl = document.getElementById("build");
buildEl.textContent = `v${__APP_VERSION__} · ${__APP_BRANCH__} · build ${__APP_COMMIT__} · ${__BUILD_DATE__}`;
buildEl.title = "Version · branch and commit this build was made from · build date";
const loadingEl = document.getElementById("loading");

/* =================================================================
   Resize and render loop
   ================================================================= */
let W = 0, H = 0;
function resize() {
  const r = stage.getBoundingClientRect(); W = r.width; H = r.height;
  resizeRenderer(W, H);
}
new ResizeObserver(resize).observe(stage);

function loop(t) {
  updateTween(t);
  controls.update();
  doHover();
  animatePulses(t);
  animateIsolation(t);
  renderer.render(scene, camera);
  updateHud(W, H);
  requestAnimationFrame(loop);
}

/* =================================================================
   Boot
   ================================================================= */
function boot() {
  buildBrain();
  resize();
  const d = new Vector3(...dirFor("left")).normalize().multiplyScalar(5.0);
  camera.position.copy(TARGET).add(d); controls.update();
  controls.autoRotate = true;
  startUI();
  loadingEl.hidden = true;
  requestAnimationFrame(loop);
}

initUI();
setTimeout(boot, 30); // let the "Initialising specimen…" message paint before the heavy geometry build
