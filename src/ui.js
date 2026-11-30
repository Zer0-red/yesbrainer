import * as THREE from "three";
import { REGIONS, GROUPS, FUNCS, R, F } from "./data/regions.js";
import { camera, controls, TARGET } from "./scene.js";
import { hemis, pickables, anchors } from "./brain.js";
import { state, iso, needsXray } from "./state.js";
import { recolor } from "./coloring.js";
import { buildPaths, clearPaths } from "./pathways.js";
import { dirFor, flyTo, cancelTween, enterIsolation, exitIsolation } from "./isolate.js";
import { $, setPressed, esc } from "./dom.js";

const V3 = THREE.Vector3;
const stage = $("stage");
const canvas = $("gl");
const pinsEl = $("pins");
const funcsEl = $("funcs");
const listEl = $("list");
const detailEl = $("detail");
const qEl = $("q");
const tip = $("tip");
const rotBtn = $("t-rotate");
const sbEl = $("sb");
const roT = $("ro-target"), roM = $("ro-mode"), roO = $("ro-orbit");

/* =================================================================
   Pins (HTML labels projected from 3D)
   ================================================================= */
let pins = [];
function setPins(ids, big) {
  pinsEl.textContent = ""; pins = [];
  for (const id of ids) {
    if (!anchors[id]) continue;
    const el = document.createElement("div"); el.className = "pin" + (big ? " big" : "");
    el.style.setProperty("--pc", R[id].color);
    const sp = document.createElement("span"); sp.textContent = big ? R[id].name : R[id].short; el.appendChild(sp);
    pinsEl.appendChild(el); pins.push({ el, p: anchors[id] });
  }
}
const _v = new V3();
function updatePins(w, h) {
  for (const pin of pins) {
    _v.copy(pin.p).project(camera);
    const off = _v.z > 1 || _v.x < -1.1 || _v.x > 1.1 || _v.y < -1.1 || _v.y > 1.1;
    pin.el.hidden = off;
    if (!off) {
      const x = (_v.x + 1) / 2 * w;
      pin.el.style.transform = `translate(${x.toFixed(1)}px, ${((1 - _v.y) / 2 * h).toFixed(1)}px)`;
      pin.el.classList.toggle("flip", x > w - (pin.el.firstChild.offsetWidth + 24));
    }
  }
}

/* =================================================================
   Views, spin and isolation (3D work lives in isolate.js)
   ================================================================= */
function setView(v) {
  state.view = v;
  state.hideRight = !state.iso && (v === "medial" || (state.sel && state.sel.kind === "region" && R[state.sel.id].view === "medial"));
  document.querySelectorAll("[data-view]").forEach(b => setPressed(b, b.dataset.view === v));
  flyTo(dirFor(v), state.iso ? camera.position.distanceTo(controls.target) : undefined);
  recolor();
}
function stopSpin() { controls.autoRotate = false; setPressed(rotBtn, false); }

function isolate(ids, label) {
  enterIsolation(ids, label);
  controls.autoRotate = true; setPressed(rotBtn, true);
  setPins(ids, ids.length === 1);
  recolor(); syncIsoUI(); renderDetail();
}
function exitIsolate() {
  if (!exitIsolation()) return;
  if (state.sel) setPins(state.sel.kind === "region" ? [state.sel.id] : Object.keys(F[state.sel.id].roles), state.sel.kind === "region");
  recolor(); syncIsoUI(); renderDetail();
}
function isolateSelection() {
  const s = state.sel; if (!s) return;
  if (s.kind === "region") isolate([s.id], R[s.id].name);
  else isolate(Object.keys(F[s.id].roles), F[s.id].name + " network");
}
function syncIsoUI() {
  const b = $("t-iso");
  b.disabled = !state.sel && !state.iso; setPressed(b, state.iso);
  $("exit-iso").hidden = !state.iso;
}

/* =================================================================
   Selection
   ================================================================= */
const narrow = window.matchMedia("(max-width: 860px)");
function selectRegion(id, opts = {}) {
  const r = R[id];
  state.sel = { kind: "region", id };
  if (!(state.sel && state.iso && iso.ids.includes(id) && opts.fromModel)) clearPaths();
  if (state.iso) {
    if (!(opts.fromModel && iso.ids.includes(id))) { isolate([id], r.name); }
    else { setPins([id], true); recolor(); renderDetail(); syncList(true); syncIsoUI(); }
    syncList(opts.fromModel); return;
  }
  setPins([id], true);
  const medial = r.view === "medial";
  state.hideRight = medial || state.view === "medial";
  if (medial) { state.view = "medial"; document.querySelectorAll("[data-view]").forEach(b => setPressed(b, b.dataset.view === "medial")); }
  if (!opts.fromModel || medial) {
    let dir;
    if (medial) dir = dirFor("medial");
    else if (r.kind === "cortex") { const a = anchors[id].clone().sub(TARGET).normalize(); a.y = a.y * 0.7 + 0.15; a.x = Math.abs(a.x) < 0.2 ? 0.4 : a.x; dir = [a.x, a.y, a.z]; }
    else if (id === "cerebellum") dir = [0.6, 0.05, -0.8];
    else if (id === "brainstem") dir = [1, -0.1, 0.35];
    else dir = [1, 0.25, 0.35];
    flyTo(dir);
  }
  recolor(); renderDetail(); syncList(opts.fromModel); syncIsoUI();
  stopSpin();
  if (!opts.fromModel && narrow.matches) stage.scrollIntoView({ behavior: "smooth", block: "start" });
}
function selectFunc(id) {
  if (state.sel && state.sel.kind === "func" && state.sel.id === id) { clearSel(); return; }
  const f = F[id];
  state.sel = { kind: "func", id };
  buildPaths(f);
  if (state.iso) { isolate(Object.keys(f.roles), f.name + " network"); syncList(false); return; }
  state.hideRight = state.view === "medial";
  setPins(Object.keys(f.roles), false);
  flyTo(f.dir);
  recolor(); renderDetail(); syncList(false); syncIsoUI();
  stopSpin();
}
function clearSel() {
  state.sel = null; clearPaths(); setPins([], false);
  if (state.iso) exitIsolate();
  state.hideRight = state.view === "medial";
  recolor(); renderDetail(); syncList(false); syncIsoUI();
}

/* =================================================================
   Panel: chips, list, detail
   ================================================================= */
function setHover(idx) { if (idx !== state.hover) { state.hover = idx; recolor(); } }

function buildChips() {
  FUNCS.forEach(f => {
    const b = document.createElement("button"); b.className = "chip"; b.dataset.func = f.id;
    b.style.setProperty("--c", f.color); b.setAttribute("aria-pressed", "false");
    b.innerHTML = `<span class="dot"></span>${esc(f.name)}`;
    b.addEventListener("click", () => selectFunc(f.id));
    funcsEl.appendChild(b);
  });
}

/* Double-click on a list item. Its first click selects the region, which swaps the detail card above
   the list for one of a different height, so the list shifts and the second click often lands on
   another item, a group heading or a button in the new card. So remember the item a single click hit,
   and treat the next click the browser counts as the second of the pair (detail 2) as a double-click on
   that item, wherever it lands. Capture listeners in initUI() keep that click from reaching the element
   now under the pointer. */
let dblItem = null; // id of the list item the current click sequence started on
function isolateRegion(id) {
  if (!(state.sel && state.sel.kind === "region" && state.sel.id === id)) selectRegion(id);
  if (!(state.iso && iso.ids.length === 1 && iso.ids[0] === id)) isolate([id], R[id].name);
}

function buildList() {
  const q = qEl.value.trim().toLowerCase();
  listEl.textContent = "";
  let total = 0;
  for (const g of GROUPS) {
    const ids = g.ids.filter(id => { const r = R[id]; return !q || (r.name + " " + r.aka + " " + r.short + " " + r.ba).toLowerCase().includes(q); });
    if (!ids.length) continue; total += ids.length;
    const sec = document.createElement("div"); sec.className = "group";
    sec.innerHTML = `<h4>${esc(g.name)}</h4>`;
    for (const id of ids) {
      const r = R[id];
      const b = document.createElement("button"); b.className = "item"; b.dataset.id = id;
      b.title = "Click to select · double-click to isolate";
      b.innerHTML = `<span class="sw" style="background:${r.color};box-shadow:0 0 6px ${r.color}"></span><span class="nm">${esc(r.name)}${r.left ? " <span class='sub'>(L)</span>" : ""}</span><span class="sub">${esc(r.ba)}</span>`;
      b.addEventListener("click", e => { if (e.detail === 1) dblItem = id; selectRegion(id); });
      b.addEventListener("mouseenter", () => setHover(r.idx));
      b.addEventListener("mouseleave", () => setHover(-1));
      sec.appendChild(b);
    }
    listEl.appendChild(sec);
  }
  if (!total) listEl.innerHTML = `<div class="empty">No region matches "${esc(qEl.value)}".</div>`;
  syncList(false);
}

function syncList(scroll) {
  const s = state.sel;
  listEl.querySelectorAll(".item").forEach(b => {
    const id = b.dataset.id;
    const cur = s && s.kind === "region" && s.id === id;
    b.setAttribute("aria-current", cur ? "true" : "false");
    b.classList.toggle("in-func", !!(s && s.kind === "func" && F[s.id].roles[id]));
    if (cur && scroll) b.scrollIntoView({ block: "nearest", behavior: "smooth" });
  });
  funcsEl.querySelectorAll(".chip").forEach(b => setPressed(b, !!(s && s.kind === "func" && s.id === b.dataset.func)));
}

const ISO_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3"/><circle cx="8" cy="8" r="2.6"/></svg>';
function isoButton(label) {
  return state.iso ? `<div class="actions"><button class="btn" data-act="exit">◂ Back to full brain</button></div>`
    : `<div class="actions"><button class="btn" data-act="iso">${ISO_ICON}${esc(label)}</button></div>`;
}
function renderDetail() {
  const s = state.sel;
  if (!s) {
    detailEl.innerHTML = `
      <div class="eyebrow">Start here</div>
      <h2>Pick a region or a function</h2>
      <p class="muted">Hover the model to scan it, click a part to read about it, and double-click to pull it out and spin it on its own. Choose a function above, such as <b>Addiction &amp; reward</b> or <b>Language</b>, to light up the whole network and watch signals travel between its parts.</p>
      <div class="facts">
        <div class="fact"><b>86 bn</b><span>neurons in the human brain</span></div>
        <div class="fact"><b>~2%</b><span>of body weight, ~20% of its energy</span></div>
        <div class="fact"><b>~1.4 kg</b><span>average adult brain mass</span></div>
      </div>`;
    return;
  }
  if (s.kind === "region") {
    const r = R[s.id];
    const kindLabel = GROUPS.find(g => g.ids.includes(r.id)).name;
    detailEl.innerHTML = `
      <div class="head-row"><div class="eyebrow">${esc(kindLabel)}</div><button class="icon-btn" id="dclose" aria-label="Clear selection">×</button></div>
      <h2><span class="sw" style="background:${r.color};box-shadow:0 0 10px ${r.color}"></span>${esc(r.name)}</h2>
      <div class="aka">${esc(r.aka)}</div>
      <div class="meta"><span class="tag">${esc(r.ba)}</span>${r.left ? '<span class="tag">Left-lateralised</span>' : ""}${r.kind === "deep" ? '<span class="tag">Deep structure</span>' : ""}</div>
      ${isoButton("Isolate & rotate")}
      <h3>Where</h3><p class="muted">${esc(r.where)}</p>
      <h3>What it does</h3><p>${esc(r.does)}</p>
      <h3>When it's damaged</h3><p class="muted">${esc(r.damage)}</p>
      ${r.funcs.length ? `<h3>Part of these networks</h3><div class="funcs small">${r.funcs.map(fid => { const f = F[fid]; return `<button class="chip" data-func="${fid}" style="--c:${f.color}" aria-pressed="false"><span class="dot"></span>${esc(f.name)}</button>`; }).join("")}</div>` : ""}`;
    detailEl.querySelectorAll(".chip").forEach(b => b.addEventListener("click", () => selectFunc(b.dataset.func)));
  } else {
    const f = F[s.id];
    detailEl.innerHTML = `
      <div class="head-row"><div class="eyebrow">Network · ${Object.keys(f.roles).length} regions</div><button class="icon-btn" id="dclose" aria-label="Clear selection">×</button></div>
      <h2><span class="sw" style="background:${f.color};border-radius:50%;box-shadow:0 0 10px ${f.color}"></span>${esc(f.name)}</h2>
      <p style="margin-top:8px">${esc(f.summary)}</p>
      ${isoButton("Isolate network")}
      <h3>Regions and their roles</h3>
      <ul class="roles">${Object.entries(f.roles).map(([id, role]) => `<li><button data-id="${id}"><span class="sw" style="background:${R[id].color}"></span><b>${esc(R[id].name)}</b><span class="r">${esc(role)}</span></button></li>`).join("")}</ul>`;
    detailEl.querySelectorAll(".roles button").forEach(b => {
      b.addEventListener("click", () => selectRegion(b.dataset.id));
      b.addEventListener("mouseenter", () => setHover(R[b.dataset.id].idx));
      b.addEventListener("mouseleave", () => setHover(-1));
    });
  }
  const c = $("dclose"); if (c) c.addEventListener("click", clearSel);
  detailEl.querySelectorAll("[data-act]").forEach(b => b.addEventListener("click", () => b.dataset.act === "iso" ? isolateSelection() : exitIsolate()));
  detailEl.scrollTop = 0;
}

/* =================================================================
   Picking and hover
   ================================================================= */
const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
function pick(cx, cy) {
  const rect = canvas.getBoundingClientRect();
  ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (state.iso) { const h = ray.intersectObjects(iso.meshes, false)[0]; return h ? h.object.userData.region : -1; }
  const xray = state.xrayUser || needsXray();
  const deep = pickables.filter(m => m.visible);
  const cortex = hemis.filter(h => h.mesh.visible).map(h => h.mesh);
  const order = xray ? [deep, cortex] : [deep.concat(cortex)];
  for (const set of order) {
    for (const h of ray.intersectObjects(set, false)) {
      if (h.object.userData.region !== undefined) {
        if (xray && h.object.material.transparent && h.object.material.opacity < 0.5) continue;
        return h.object.userData.region;
      }
      if (h.face) { const hemi = hemis.find(x => x.mesh === h.object); return hemi.reg[h.face.a]; }
    }
  }
  return -1;
}
let downAt = null, hoverQueued = null;
/* resolve the latest queued pointer position; call once per frame */
export function doHover() {
  if (!hoverQueued || downAt) return;
  const [x, y] = hoverQueued; hoverQueued = null;
  const idx = pick(x, y);
  const rect = stage.getBoundingClientRect();
  if (idx >= 0) {
    tip.hidden = false;
    tip.innerHTML = `${esc(REGIONS[idx].name)}<small>${state.iso ? "Click to read · drag to rotate" : "Click to select · double-click to isolate"}</small>`;
    tip.style.left = (x - rect.left) + "px"; tip.style.top = (y - rect.top) + "px";
  } else tip.hidden = true;
  stage.classList.toggle("hovering", idx >= 0);
  listEl.querySelectorAll(".item").forEach(b => b.classList.toggle("hot", idx >= 0 && b.dataset.id === REGIONS[idx].id));
  setHover(idx);
}

/* =================================================================
   HUD: readout and scale bar
   ================================================================= */
const UNIT_CM = 7.45; // model units → cm (brain length ≈ 16.7 cm)
const sgn = v => (v >= 0 ? "+" : "−") + String(Math.abs(Math.round(v))).padStart(3, "0");
let lastRO = "";
function updateReadout(dist) {
  const tgt = state.hover >= 0 ? REGIONS[state.hover].name : state.sel ? (state.sel.kind === "region" ? R[state.sel.id].name : F[state.sel.id].name + " network") : "—";
  const xray = state.xrayUser || needsXray();
  const mode = state.iso ? "Isolated · " + iso.label : "Full brain" + (xray ? " · X-ray" : "") + (state.hideRight ? " · medial" : "");
  const az = THREE.MathUtils.radToDeg(controls.getAzimuthalAngle()), el = 90 - THREE.MathUtils.radToDeg(controls.getPolarAngle());
  const orbit = `AZ ${sgn(az)}°  EL ${sgn(el)}°  R ${(dist * UNIT_CM).toFixed(1)} cm`;
  const key = tgt + "|" + mode + "|" + orbit + "|" + (state.hover >= 0);
  if (key === lastRO) return; lastRO = key;
  roT.textContent = tgt; roT.classList.toggle("hot", state.hover >= 0);
  roM.textContent = mode; roO.textContent = orbit;
}
/* pins, scale bar and readout for a stage of w × h CSS pixels; call after rendering */
export function updateHud(w, h) {
  updatePins(w, h);
  const dist = camera.position.distanceTo(controls.target);
  const pxPerUnit = h / (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  sbEl.style.width = (2 / UNIT_CM * pxPerUnit).toFixed(1) + "px";
  updateReadout(dist);
}

/* =================================================================
   Wiring
   ================================================================= */
/* Create the function chips and attach every event listener (runs at page load). */
export function initUI() {
  buildChips();
  qEl.addEventListener("input", buildList);

  /* the rest of a double-click that started on a list item (see dblItem) */
  document.addEventListener("mousedown", e => { if (dblItem && e.detail >= 2) e.preventDefault(); }, true); // no focus or text selection
  document.addEventListener("click", e => {
    if (e.detail < 2) { dblItem = null; return; } // a new click sequence; a list item's own listener re-arms it
    if (!dblItem) return;
    e.preventDefault(); e.stopPropagation();
    if (e.detail === 2) isolateRegion(dblItem);
  }, true);
  document.addEventListener("dblclick", e => { if (dblItem) { e.preventDefault(); e.stopPropagation(); } }, true);

  controls.addEventListener("start", () => {
    cancelTween();
    if (!state.iso) stopSpin();
  });

  document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => { if (!state.iso) stopSpin(); setView(b.dataset.view); }));
  $("t-xray").addEventListener("click", () => {
    if (state.iso) exitIsolate();
    const on = !(state.xrayUser || needsXray());
    state.xrayUser = on;
    if (!on && needsXray()) { state.sel = null; clearPaths(); setPins([], false); renderDetail(); syncList(false); syncIsoUI(); }
    recolor();
  });
  $("t-atlas").addEventListener("click", e => { state.atlas = !state.atlas; setPressed(e.currentTarget, state.atlas); recolor(); });
  $("t-iso").addEventListener("click", () => state.iso ? exitIsolate() : isolateSelection());
  $("exit-iso").addEventListener("click", exitIsolate);
  rotBtn.addEventListener("click", () => { controls.autoRotate = !controls.autoRotate; setPressed(rotBtn, controls.autoRotate); });
  window.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (state.iso) exitIsolate(); else if (state.sel) clearSel();
  });

  canvas.addEventListener("pointerdown", e => { downAt = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", e => {
    if (!downAt) return;
    const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]); downAt = null;
    if (moved > 6) return;
    const idx = pick(e.clientX, e.clientY);
    if (idx >= 0) selectRegion(REGIONS[idx].id, { fromModel: true });
    else if (state.sel && !state.iso) clearSel();
  });
  canvas.addEventListener("dblclick", e => {
    const idx = pick(e.clientX, e.clientY);
    if (idx >= 0) { const r = REGIONS[idx]; state.sel = { kind: "region", id: r.id }; isolate([r.id], r.name); syncList(true); }
    else if (state.iso) exitIsolate();
  });
  canvas.addEventListener("pointermove", e => { if (e.pointerType === "mouse") hoverQueued = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerleave", () => { hoverQueued = null; tip.hidden = true; setHover(-1); stage.classList.remove("hovering"); listEl.querySelectorAll(".item.hot").forEach(b => b.classList.remove("hot")); });
}

/* Fill the list and detail card and paint the model (runs once the brain is built). */
export function startUI() {
  buildList(); renderDetail(); recolor(); syncIsoUI();
}
