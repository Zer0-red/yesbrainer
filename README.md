# Neuroanatomy Atlas

An interactive 3D brain for learning neuroanatomy, built with [three.js](https://threejs.org/) and [Vite](https://vite.dev/).
Explore 23 regions grouped by lobe, and 10 functional networks (language, addiction & reward, memory and more)
whose pathways light up with animated signals. The interface is styled as a holographic starship console.

**Live site: <https://zer0-red.github.io/yesbrainer/>**
(works once GitHub Pages is switched on, see [Deploy to GitHub Pages](#deploy-to-github-pages))

> **Screenshot placeholder:** save a capture of the app as `docs/screenshot.png` and replace this note with
> `![Neuroanatomy Atlas](docs/screenshot.png)`.

## Features

- Procedurally generated brain: two hemispheres with noise-based gyri and sulci, deep structures, a cerebellum
  with folia, and the brainstem. Every cortical vertex carries a region ID.
- Side panel listing every region by lobe. Clicking a list item highlights it on the model and vice versa, and
  hovering turns a region neon cyan.
- Functional networks with animated pathways between their regions.
- Isolate mode: double-click a part (or use **Isolate**) to pull it out and rotate it on its own. Networks can be
  isolated too.
- X-ray mode to see deep structures through the cortex, a medial view, a HUD readout and a live scale bar.

## Run locally

You need [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) 20.19+ or 22.12+.

Get the code:

```bash
git clone https://github.com/Zer0-red/yesbrainer.git
```

```bash
cd yesbrainer
```

Install the dependencies:

```bash
npm install
```

Start the dev server (with hot reload) at http://localhost:5173:

```bash
npm run dev
```

Build the static site into `dist/`:

```bash
npm run build
```

Serve the built site locally to check it:

```bash
npm run preview
```

## Deploy to GitHub Pages

The site is published at **<https://zer0-red.github.io/yesbrainer/>**.

`.github/workflows/deploy.yml` builds the site and publishes it on every push to `main`. You can also run it by
hand from the **Actions** tab.

One-time setup:

1. Make sure the repository has a `main` branch and that it is the default branch
   (**Settings → General → Default branch**).
2. Go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. GitHub Pages on a private repository needs a paid plan (GitHub Pro or above). On a free account, make the
   repository public instead (**Settings → General → Danger Zone → Change visibility**).

After that, every push to `main` updates the live site within a minute or two. The **Actions** tab shows each
deploy and its link.

The build uses relative asset paths (`base: './'` in `vite.config.js`), so it works under
`https://<user>.github.io/<repo>/` whatever the repository is called.

## Versions

The app shows its version, the branch and commit it was built from and the build date in the top-left corner of
the 3D view (for example `v1.2.0 · main · build 3f2a1c9 · 2026-12-02`), so you can tell which build you are looking at.
The commit changes with every deploy; bump `version` in `package.json` for notable releases and note
them in [CHANGELOG.md](CHANGELOG.md).

## Project structure

```
index.html            page markup (HUD, panel, canvas)
CHANGELOG.md          what changed in each version
public/               copied as-is into the build (favicon, models/)
src/
  main.js             entry: boot, resize and the render loop
  style.css           all styles
  data/regions.js     REGIONS, GROUPS and FUNCS text data, plus R/F lookups
  scene.js            renderer, camera, lights, pedestal, orbit controls, rim shader
  brain.js            hemisphere, deep-structure and cerebellum geometry, noise, anchors
  state.js            shared selection/view state
  coloring.js         atlas colours, emphasis, hover and X-ray
  isolate.js          isolation mode and camera tweens
  pathways.js         network pathways and pulses
  ui.js               list, detail card, chips, HUD readout, pins, picking, event wiring
  dom.js              small DOM helpers
```

## Notes on the three.js upgrade

The original single file used three r147 from a CDN. Moving to the current npm release needed a few changes to keep
the colours identical:

- `ColorManagement.legacyMode = false` → colour management is on by default (`ColorManagement.enabled`).
- `renderer.outputEncoding = sRGBEncoding` → `renderer.outputColorSpace = SRGBColorSpace`.
- Lights now use physically based units (the legacy mode was removed in r165). r147 multiplied directional and
  hemisphere light intensities by π internally, so `scene.js` scales them by π.
- Since r163 a material lit by `scene.environment` ignores its own `envMapIntensity`. The brain's materials need
  their 0.4 / 0.6 intensities, so they get the environment texture as their own `envMap`.
- `RoomEnvironment` was later moved 3.5 units down, which changes the environment lighting. `scene.js` puts it back
  at `y = 0`.
- Network pulses (an `InstancedMesh`) have frustum culling turned off. Newer three culls instanced meshes using a
  bounding sphere that is computed once and does not follow the moving pulses.
- `OrbitControls` and `RoomEnvironment` are imported from `three/addons/...` instead of the old `THREE.*` globals.

## Next step: an anatomical mesh

The cortex is procedural today, but the rest of the app only depends on the small contract described at the top of
`src/brain.js`:

- `hemis`: one entry per cortical hemisphere, `{ side, geo, reg, cav }`. `side` is `+1` for left (+x) and `-1` for
  right. `geo` is an indexed `BufferGeometry`. `reg` holds a region index per vertex and `cav` a 0–1 fold depth
  per vertex.
- `regionMeshes` / `pickables`: separate meshes for structures such as the thalamus or cerebellum, tagged with
  `mesh.userData.region`.
- `anchors`: label and pathway positions per region ID.

To swap in a real model, put the `.glb` in `public/models/` and load it with `GLTFLoader`
(`three/addons/loaders/GLTFLoader.js`) from `` `${import.meta.env.BASE_URL}models/brain.glb` ``. Then:

1. Pass each hemisphere to `addCortexSurface()` with per-vertex region indices, for example baked into a custom
   vertex attribute or read from named sub-meshes.
2. Pass each separate structure to `addRegionMesh(id, geometry)`.
3. Call `computeAnchors()`.

The region IDs, list, networks and UI stay as they are. If the mesh is derived from BodyParts3D, keep its licence
(CC BY-SA 2.1 Japan) and credit the Database Center for Life Science (DBCLS).
