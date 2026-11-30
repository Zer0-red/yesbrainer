import { Vector3 } from "three";
import { renderer, scene, camera, controls, TARGET, resizeRenderer } from "./scene.js";
import { buildBrain } from "./brain.js";
import { dirFor, updateTween, animateIsolation } from "./isolate.js";
import { animatePulses } from "./pathways.js";
import { initUI, startUI, doHover, updateHud } from "./ui.js";

const stage = document.getElementById("stage");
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
