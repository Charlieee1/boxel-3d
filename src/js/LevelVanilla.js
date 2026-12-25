// Converts a level saved by this build into the original (vanilla) game's level format - see "Level Editor Guide.md" section 9
import { flattenLevelChildren } from './Level.js';

// Every key a vanilla block understands, in the order vanilla's own export writes them
const VANILLA_BLOCK_KEYS = ['class', 'position', 'scale', 'rotation', 'isStatic', 'text', 'friction', 'color'];

// Whether a teleport text names a "#" coordinate, which has no vanilla equivalent
function hasKeptCoordinate(child) {
  if (child == null || child.class !== 'teleport' || typeof child.text !== 'string') return false;
  return child.text.split(',').slice(0, 2).some(part => part.trim() === '#');
}

// Reasons this level can't become a vanilla level, as readable lines (empty = it can) - stored groups are collapsed, not blocked
function getVanillaBlockers(levelData) {
  var kept = 0;
  var visit = function(children) {
    (children || []).forEach(function(child) {
      if (child == null) return;
      if (child.class === 'group') {
        visit(child.children);
        return;
      }
      if (hasKeptCoordinate(child)) kept++;
    });
  };
  visit(levelData != null ? levelData.children : []);

  var blockers = [];
  if (kept > 0) blockers.push(kept + (kept == 1 ? ' Teleport block keeps' : ' Teleport blocks keep') + ' a coordinate ("#") - the vanilla game has no such destination');
  return blockers;
}

// A teleport destination vanilla can read: its first two coordinates, the third one is dropped
function toVanillaDestination(text) {
  var parts = String(text).split(',');
  if (parts.length < 3) return String(text);
  return parts.slice(0, 2).join(',');
}

// Only the keys vanilla reads, every other key is dropped (the input is never changed)
function toVanillaChild(child) {
  var vanillaChild = {};
  VANILLA_BLOCK_KEYS.forEach(function(key) {
    var value = child[key];
    if (value === undefined || value === null) return;
    if (key === 'position' || key === 'scale' || key === 'rotation') vanillaChild[key] = { x: value.x, y: value.y, z: value.z };
    else if (key === 'text' && child.class === 'teleport') vanillaChild[key] = toVanillaDestination(value);
    else vanillaChild[key] = value;
  });
  return vanillaChild;
}

// The same level in the vanilla format: theme, description and zoom move to the top level, modded properties are dropped
function convertToVanilla(levelData) {
  var properties = levelData.properties || {};
  var vanillaLevel = { name: levelData.name, version: levelData.version };
  ['theme', 'description', 'zoom'].forEach(function(key) {
    if (properties[key] != null) vanillaLevel[key] = properties[key];
  });
  // Stored groups collapse into their blocks in level order, the way gameplay loads them
  var children = flattenLevelChildren((levelData.children || []).filter(child => child != null));
  vanillaLevel.children = children.filter(child => child != null).map(toVanillaChild);
  return vanillaLevel;
}

export { getVanillaBlockers, convertToVanilla };
