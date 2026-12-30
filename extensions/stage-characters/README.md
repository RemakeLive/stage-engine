# Stage Characters (experiment)

Optional rig editor, animation authoring and runtime module. It has its own dependency tree, lockfile and tests. Stage Engine does not install or build it.

From the repository root:

```sh
bun ci
bun run build:playground
cd extensions/stage-characters
bun ci
bun run typecheck
bun run test
bun run build
cd ../..
bun run build
node extensions/stage-characters/scripts/check-compile.mjs
node scripts/assemble-characters.mjs
python3 -m http.server 4186 --directory dist-playground
```

Open http://localhost:4186/characters/ for the rig editor. Export a Stage JSON file and open it in http://localhost:4186/characters/studio/. Export HTML from the latter. The linked module and embedded PNG textures are included in the exported HTML, not downloaded at playback. The ordinary editor at / has no module registered.

The combined directory is a static deployment artifact. Both applications build separately; the assembly step adds only a trusted host entry for the optional module. Do not deploy the experiment over the production site. The temporary nested package is not a Bun workspace and is not published.

Compiler API: supply the text of `dist/stage-module.mjs` as `modules: { 'stage-characters': source }`. Pin the extension revision with your editable JSON. Existing saved JSON retains its module name. No automatic module discovery.
