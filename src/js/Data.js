import levels from '../json/levels.json';
import themes from '../json/themes.json';
import skins from '../json/skins.json';
import mods from '../json/mods.json';
import { storage, DEFAULT_LEVEL_PACKS_URL } from './StorageManager.js';

// Format existing levels
levels.packs.forEach(function(pack, i) {
  pack.levels.forEach(function(level, j) {
    // Add level number to label
    level.label = level.label || `${ i + 1 }-${ j + 1 }`;
    level.overlay = true;
  })
});

// Format existing skins
skins.forEach(skin => {
  skin.overlay = true;
  skin.tag = skin.title;
});

const packFiles = new Map(); // Loaded level pack files by URL

function isValidUrl(urlString) {
  try {
    new URL(urlString);
    return true;
  } catch (error) {
    return false;
  }
}

async function fetchLevelPacks() {
  // Load the default level pack when none has been set yet
  const levelPacksSetting = storage.readSettings().levelPacks || DEFAULT_LEVEL_PACKS_URL;

  // Get list of URLs (and remove duplicates)
  const urls = [...new Set(levelPacksSetting.split(/\r?\n/))];
  const pack = {
    title: "Level Packs",
    theme: "classic",
    description: "Custom community levels",
    levels: []
  }

  // Loop through URLs
  for (let i = 0; i < urls?.length || 0; i++) {
    try {
      const url = urls[i];

      // Check if URL is valid
      if (isValidUrl(url)) {
        const root = url.substring(0, url.lastIndexOf('/')) + '/';
        let data;
        try {
          const response = await fetch(`${url}`);
          if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
          data = await response.json();
        }
        catch (error) {
          data = storage.getCachedLevelPack(url); // Pack of downloaded levels, for offline play
          if (data == null) throw error;
        }
        packFiles.set(url, structuredClone(data)); // Unmodified copy, cached when one of its levels is downloaded

        // Add levels to the community pack (only once)
        const hasPack = levels.packs.some(p => p.title === pack.title);
        if (hasPack === false) {
          // Allow publisher to change the pack theme
          pack.theme = data.theme ?? pack.theme;
          pack.description = data.description ?? pack.description

          // Add new pack
          levels.packs.push(pack);
        }

        // Update level data from data
        data.levels.forEach(level => {
          level.path = root + level.path;
          level.packUrl = url;
          level.description = level.title;
          level.overlay = true;
          pack.levels.push(level);
        });
      }
    } catch (error) {
      console.error("Error fetching JSON from GitHub:", error);
    }
  }
}

fetchLevelPacks();

// Level file path, in-game levels without one are found by title
function getLevelPath(level) {
  return level.path || './json/levels/' + level.title + '.json';
}

// Fetches a level file (its file name encoded), null when it can't be loaded
async function fetchLevelJSON(path) {
  try {
    const pathArray = path.split('/');
    const fileName = pathArray.pop();
    const encodedPath = pathArray.join('/') + '/' + encodeURIComponent(fileName);
    const response = await fetch(encodedPath);
    return await response.json();
  }
  catch (error) {
    console.error(error);
    return null;
  }
}

// Downloads a community level and its pack for offline play, false when the level can't be loaded
async function cacheLevel(level) {
  const path = getLevelPath(level);
  const json = await fetchLevelJSON(path);
  if (json == null) return false;
  storage.setCachedLevel(path, json);
  if (packFiles.has(level.packUrl)) storage.setCachedLevelPack(level.packUrl, packFiles.get(level.packUrl));
  return true;
}

// Deletes a downloaded level, and its pack once none of the pack's levels are downloaded
function uncacheLevel(level) {
  storage.removeCachedLevel(getLevelPath(level));
  const cached = storage.getCachedLevels();
  const communityPack = levels.packs.find(pack => isCommunityPack(pack));
  const packInUse = communityPack?.levels.some(entry => entry.packUrl === level.packUrl && cached[getLevelPath(entry)] != null);
  if (!packInUse) storage.removeCachedLevelPack(level.packUrl);
}

// Pack and entry of a level, `target` matches an exact entry (titles can be duplicated), the last match wins
function findLevel(title, target = null) {
  var found = null;
  var index = 0;
  levels.packs.forEach(function(pack) {
    pack.levels.forEach(function(level) {
      if (target != null ? level === target : title == level.title) found = { pack: pack, level: level, index: index };
      index++;
    });
  });
  return found;
}

function getPackTheme(title, target = null) {
  var found = findLevel(title, target);
  return found ? themes[found.pack.theme] : undefined;
}

function getDescriptionByTitle(title, target = null) {
  var found = findLevel(title, target);
  return found ? found.level.description : undefined;
}

function getAuthorByTitle(title, target = null) {
  var found = findLevel(title, target);
  return found ? found.level.author : undefined;
}

// Index of a level across all packs, -1 when not found
function getLevelIndex(title, target = null) {
  var found = findLevel(title, target);
  return found ? found.index : -1;
}

// Inverse of getLevelIndex(), returns the level entry at a flattened index across all packs
function getLevelByIndex(index) {
  return levels.packs.flatMap(pack => pack.levels)[index];
}

// Community levels live in the pack titled 'Level Packs' (see fetchLevelPacks)
function isCommunityPack(pack) {
  return pack.title === 'Level Packs';
}

function isFromCommunityPack(title, target = null) {
  var communityPack = levels.packs.find(pack => isCommunityPack(pack));
  if (communityPack == null) return false;
  if (target != null) return communityPack.levels.includes(target); // Exact level, titles can be duplicated
  return communityPack.levels.some(level => level.title === title);
}

export { levels, mods, skins, themes, getLevelPath, fetchLevelJSON, cacheLevel, uncacheLevel, getPackTheme, getDescriptionByTitle, getAuthorByTitle, getLevelIndex, getLevelByIndex, isCommunityPack, isFromCommunityPack };