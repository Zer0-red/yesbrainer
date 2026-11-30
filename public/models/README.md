# Models

Put anatomical meshes here (for example `brain.glb`). Files in `public/` are
served as-is, so load them with a path built from Vite's base URL:

```js
const url = `${import.meta.env.BASE_URL}models/brain.glb`;
```

See "Next step: an anatomical mesh" in the project README for how a model
plugs into `src/brain.js`.
