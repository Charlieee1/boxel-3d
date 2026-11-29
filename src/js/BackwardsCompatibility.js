// Upgrades data saved by older versions, runs before any other module reads storage
import { convertStoredLevels } from './LevelCompatibility.js';

// Old top-level settings key -> new nested path
const legacySettingsPaths = {
  autosave: 'levelEditor.autosave',
  visualGrid: 'levelEditor.visualGrid',
  snap: 'levelEditor.snap',
  buffer: 'invalidatingSettings.inputBuffer',
  debug: 'invalidatingSettings.hitboxes',
  deterministic: 'invalidatingSettings.deterministic',
  saveInvalidRuns: 'invalidatingSettings.saveInvalidRuns',
  zoom: 'invalidatingSettings.zoom',
  showJumpIndicator: 'invalidatingSettings.jumpIndicator',
  scale: 'graphics.scale',
  quality: 'graphics.quality',
  stats: 'graphics.stats',
  deathParticleColor: 'general.deathParticleColour',
  disableTextboxes: 'general.disableTextboxes',
  skin: 'general.skin',
  name: 'multiplayer.name',
  peer: 'multiplayer.peer',
  connection: 'multiplayer.connection',
  music: 'audio.music',
  volume: 'audio.volume',
  volumeMusic: 'audio.volumeMusic',
  volumeEffects: 'audio.volumeEffects',
  progress: 'selectedLevel'
};

function setPath(object, path, value) {
  var keys = path.split('.');
  var last = keys.pop();
  keys.forEach(function(key) {
    if (object[key] == null || typeof object[key] !== 'object') object[key] = {};
    object = object[key];
  });
  if (object[last] === undefined) object[last] = value; // Never overwrite an already-converted value
}

// Skins before v2.2.3 lived under img/png/skins/, older multiplayer clients still send those paths
function convertSkinUrl(url) {
  return typeof url == 'string' ? url.replace('img/png/skins/', './png/') : url;
}

// Scores before millisecond timing were "seconds:centiseconds", now "seconds.milliseconds" (same digits)
function convertScore(score) {
  return (typeof score == 'string' && score.indexOf(':') >= 0) ? score.replace(/:/g, '.') + '0' : score;
}

// Same 6-digit hex friend code the settings generate
function generatePeerId() {
  return (Math.random() * 0xFFFFFF << 0).toString(16).padStart(6, '0');
}

function convertSettings(settings) {
  if (settings.theme != null && typeof settings.theme !== 'object') delete settings.theme; // Very old saves stored the preset name here

  Object.keys(settings).forEach(function(key) {
    var value = settings[key];

    if (legacySettingsPaths[key]) {
      setPath(settings, legacySettingsPaths[key], value);
    }
    else if (key == 'motion') {
      setPath(settings, 'graphics.cameraRotation', value);
      setPath(settings, 'graphics.backgroundMotion', value);
    }
    else if (key == 'controls') {
      if (value?.reverse != null) setPath(settings, 'general.reverseControls', value.reverse !== true); // Inverted meaning
    }
    else if (key.indexOf('theme') == 0 && key.length > 5) {
      setPath(settings, 'theme.' + key.charAt(5).toLowerCase() + key.slice(6), value); // themeAccentColor -> theme.accentColor
    }
    else return; // Already in the new format

    delete settings[key];
  });

  if (settings.general?.skin?.url) settings.general.skin.url = convertSkinUrl(settings.general.skin.url);
  if (typeof settings.multiplayer?.peer == 'string' && settings.multiplayer.peer.length > 6) settings.multiplayer.peer = generatePeerId(); // Old long peer ids, friend codes are 6 digits now
  return settings;
}

function convertStoredSettings() {
  try {
    var stored = localStorage.getItem('settings');
    if (stored == null) return;
    localStorage.setItem('settings', JSON.stringify(convertSettings(JSON.parse(stored))));
  }
  catch (err) {
    console.error(err);
  }
}

function convertStoredScores() {
  try {
    var stored = localStorage.getItem('scores');
    if (stored == null) return;
    var scores = JSON.parse(stored);
    Object.keys(scores).forEach(key => scores[key] = convertScore(scores[key]));
    localStorage.setItem('scores', JSON.stringify(scores));
  }
  catch (err) {
    console.error(err);
  }
}

function runBackwardsCompatibility() {
  convertStoredSettings();
  convertStoredLevels();
  convertStoredScores();
}

runBackwardsCompatibility();

export { runBackwardsCompatibility, convertSettings, convertSkinUrl };
