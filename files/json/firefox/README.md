# Boxel 3D Modded: build instructions

This package is the full source of the Firefox add-on. The add-on's JavaScript and CSS are bundled and minified by [Vite](https://vite.dev); everything in `public/` is copied into the build unchanged.

## Requirements

- Node.js 22 or newer and npm (built with Node 22.0.0 and npm 9.8.1 on Windows 11; Node 24 / npm 11 on Linux should give the same output)
- No other tools. All dependencies are installed from the npm registry using `package-lock.json`.

## Build

From the folder containing this README:

```sh
npm ci
npm run build-extension
```

`build-extension` runs `vite build` (output in `dist/`), then `files/js/build-extension.js` replaces `dist/manifest.json` with `files/json/firefox/manifest.json` and zips the result.

The Firefox package is written to `dist-extension/boxel-3d-<version>-firefox.zip`. Its contents match the submitted add-on, and the same files are in `dist/` after the build.

## Contents

- `index.html`, `src/`: game source (Vue 3, Three.js, Matter.js)
- `public/`: static assets copied as-is (models, textures, audio, fonts, level JSON)
- `package.json`, `package-lock.json`: dependencies, all unmodified release versions from npm
- `vite.config.js`, `jsconfig.json`: build configuration
- `files/js/build-extension.js`: packaging script
- `files/json/firefox/manifest.json`: the Firefox manifest
