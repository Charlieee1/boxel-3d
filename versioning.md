# Versioning

This repo has two separate, related version numbers. They match, are bumped simultaneously, and are read by different things.

## 1. User-facing display version

Format: `X.Y.Z` or `vX.Y.Z-mA.B.C` (e.g. `2.9.3-m1.1.0`). This is the version players actually see in-game and in release notes.

| Location | Role |
|---|---|
| `public/json/version.json` (`version` field) | Source of truth - fetched at runtime by `App.js` (sets `app.version`, which is also stamped into exported level JSON), `OriginPageHome.vue`, and `BubblePageHome.vue`; this is what's displayed in-game |
| `public/manifest.json` (`version` field) | **Deliberately separate** - this file is also the browser-extension/PWA manifest, so its `version` field is managed independently for extension-store purposes and is never read for in-game display. Keep it in sync with `version.json` by convention, but nothing in the app enforces that |
| `public/json/changelog.json` | Full version history shown in-app; each entry has its own `version` + `revisions` list. The **last** entry should always match `version.json`'s current `version` |
| `extension-description.md` | Changelog text used for store listings (e.g. browser extension description); the top entry should match the current version |

**To bump:** update `public/json/version.json`'s `version`, update `public/manifest.json`'s `version` to match (by convention), add a new entry to the end of `public/json/changelog.json` describing what changed, and add a matching entry to the top of `extension-description.md`. All should agree on the current version string.

This split exists specifically so no in-game/display code path can accidentally read the wrong file (see "Known historical bug" below) - `version.json` has exactly one job and nothing else writes or reads it.

The `-mA.B.C` suffix (e.g. `-m1.1.0`) appears on some versions but not others (compare `2.9.2` vs `2.9.2-m1.0.0` vs `2.9.3` vs `2.9.3-m1.1.0` in the changelog). What exactly the `m` segment tracks isn't written down anywhere in the repo - if you know, it's worth adding a line here.

## 2. Technical/build version

Format: plain semver (`X.Y.Z`), currently unrelated in scale/meaning to the display version above (e.g. `1.1.0` vs `2.9.3-m1.1.0` - don't expect these numbers to line up).

| Location | Role |
|---|---|
| `package.json` (`version` field) | npm package version; also used by `files/js/build-extension.js` to name the extension zip files (`boxel-3d-${version}-chrome.zip` etc.). `package-lock.json`'s top-level `version` and `packages[""].version` follow it |
| `files/json/firefox/manifest.json` (`version` field) | The actual manifest bundled into the Firefox extension build - `build-extension.js` overwrites `dist/manifest.json` with this file's contents before zipping the Firefox package, so **this is the version Firefox's extension store checks/rejects on**, not `public/manifest.json` or `version.json`. Must be bumped by hand alongside `package.json` - nothing keeps them in sync automatically (this was the cause of a recurring "version already exists" Firefox submission error - it sat at `1.0.0` for a long time after everything else moved on) |
| `src-tauri/tauri.conf.json` (`version` field) | Desktop (Tauri) build version - shown in OS-level app info/installers |
| `src-tauri/Cargo.toml` (`[package]` `version`) | Rust crate version of the desktop app - always set to the same version as `files/json/firefox/manifest.json` (`src-tauri/Cargo.lock`'s `boxel-3d` entry follows it) |
| `android/app/build.gradle` (`versionName`/`versionCode`) | Android build version - shown in Play Store/app info |

These are meant to move together when doing a build/release, but there's no automated sync - bumping one doesn't bump the others. **`android/app/build.gradle` must always be bumped together with the rest of the versions** - set `versionName` to the same `X.Y.Z` as `package.json` and increment `versionCode` by 1. As of 2026-12-01, `package.json`, `files/json/firefox/manifest.json` and `src-tauri/Cargo.toml` are at `1.3.0` (display version `2.9.4-m1.3.0`); `src-tauri/tauri.conf.json` and Android (`versionCode 36`) are still at `1.2.4`.

### Compressed level files (`.bxl`)

"Export (compressed)" in the level manager writes a level as a binary `.bxl` file (`src/js/LevelBinary.js`). **Its first 4 bytes are the Android `versionCode` as a little-endian unsigned 32-bit integer**, and nothing else - there is no magic string.

| Location | Role |
|---|---|
| `BINARY_VERSION_CODE` in `src/js/LevelBinary.js` | The value stamped into the header, and the newest file this build will read. **Must be kept equal to `android/app/build.gradle`'s `versionCode`** - nothing syncs them automatically. As of 2026-12-22 both are `37` |

Why the Android `versionCode`: it is the one version number in the repo that is a plain, always-increasing integer, so it fits a 4-byte field and makes "which build wrote this file" a simple comparison. Reading a file whose header is higher than `BINARY_VERSION_CODE` is refused with "this level file was made by a newer version of the game"; a lower one is read normally, so **bumping the Android `versionCode` must never change the meaning of existing bytes** - the block-class ids and the field order in `LevelBinary.js` are append-only.

File detection on import does not look at the header value: bytes 3 and 4 being zero (a small version code) is what tells a `.bxl` file apart from JSON text, so a future, much larger `versionCode` still loads.
