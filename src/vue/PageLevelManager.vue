<script setup>
  import * as keybinds from '../js/Keybinds.js';
  import { ref, nextTick, onMounted, onUnmounted } from 'vue';
  import ButtonSettings from './ButtonSettings.vue';
  import ThemedIcon from './ThemedIcon.vue';
  import { convertLevel } from '../js/LevelCompatibility.js';
  import { encodeLevel, decodeLevel, isBinaryLevel } from '../js/LevelBinary.js';
  import { getVanillaBlockers, convertToVanilla } from '../js/LevelVanilla.js';

  var items = ref([]); // return format = [{ key: '', level: '' }, ...]
  var menu = ref(null); // The open row menu: { item, x, y } in viewport coordinates
  var menuElement = ref(null);
  var emit = defineEmits(['setPage']);

  // Add event listener(s)
  function addEventListeners() {
    window.addEventListener('keydown', keydown);
    window.addEventListener('dragover', dragOver);
    window.addEventListener('drop', dropLevel);
    window.addEventListener('click', closeMenu);
    window.addEventListener('resize', closeMenu);
  }

  // Remove event listeners
  function removeEventListeners() {
    window.removeEventListener('keydown', keydown);
    window.removeEventListener('dragover', dragOver);
    window.removeEventListener('drop', dropLevel);
    window.removeEventListener('click', closeMenu);
    window.removeEventListener('resize', closeMenu);
  }

  function openMenu(item, e) {
    if (menu.value != null && menu.value.item === item) return closeMenu(); // The same button closes it again
    var rect = e.currentTarget.getBoundingClientRect();
    menu.value = { item: item, x: rect.right + 4, y: rect.top };
    nextTick(clampMenu);
  }

  function closeMenu() {
    menu.value = null;
  }

  // Keeps the menu fully on screen, the browser extension popup can be as small as 640x360
  function clampMenu() {
    if (menu.value == null || menuElement.value == null) return;
    var rect = menuElement.value.getBoundingClientRect();
    menu.value.x = Math.max(4, Math.min(menu.value.x, window.innerWidth - rect.width - 4));
    menu.value.y = Math.max(4, Math.min(menu.value.y, window.innerHeight - rect.height - 4));
  }

  // A saved level's data, named as the row shows it
  function getLevelData(item) {
    var levelData = convertLevel(app.storage.getLevelData(item.key));
    levelData.name = item.level.name;
    return levelData;
  }

  function updateLevelItems() {
    // Add empty level if none exist
    items.value = app.storage.getListOfLevels().map(item => ({ key: item.key, level: { name: item.level.name } })); // Only names are shown, a full copy of every saved level would stay in memory
    if (items.value.length < 1) addLevel();
  }

  function addLevel() {
    var levelData = {};
    var key = null;
    app.level.createNewLevel();
    levelData = app.level.exportToJSON(); // Init default data
    key = app.storage.setLevelData(null, levelData); // Store data and generate new key
    items.value.push({ key: key, level: { name: levelData.name } });
  }

  function importLevel(e) {
    importLevelFile(e.target.files[0]);
  }

  function importAndPlayLevel(e) {
    playLevelFile(e.target.files[0]);
  }

  // Level files dropped anywhere on the page load the same way as the upload button
  function dragOver(e) {
    if (e.dataTransfer.types.includes('Files')) e.preventDefault(); // Allows the drop, text drags keep their default
  }

  function dropLevel(e) {
    if (e.dataTransfer.files.length < 1) return;
    e.preventDefault(); // Stops the browser from opening the file
    importLevelFile(e.dataTransfer.files[0]);
  }

  // Reads any level file: the compact binary format is recognised by its header, everything else is JSON (this build's or the vanilla game's)
  function readLevelFile(buffer) {
    var bytes = new Uint8Array(buffer);
    if (isBinaryLevel(bytes)) return convertLevel(decodeLevel(bytes));
    return convertLevel(JSON.parse(new TextDecoder().decode(bytes)));
  }

  function importLevelFile(file) {
    if (file) {
      var reader = new FileReader();
      reader.onload = function() {
        var level = readLevelFile(reader.result);
        var theme = app.level.getTheme(level.properties.theme) || {};
        app.level.clearLevel();
        app.level.key = null; // Reset key to generate new save key
        app.background.visible = false;
        app.level.entityFactory.color = theme.color || '#620460';
        app.background.setTheme(theme.model || 'background-classic');
        app.level.clearLevel();
        app.level.importFromJSON(level);
        app.levelHistory.save('Downloaded level');
        app.levelHistory.save('Loaded level'); // Force dialog check to save
        app.resetScene();
        app.levelEditor.controlsOrbit.enabled = true;
        app.levelEditor.resetCameraToOrigin();
        app.graphics.render();
        emit('setPage', 'level-editor');
      }
      reader.readAsArrayBuffer(file); // The format is detected from the bytes, not the file name
    }
  }

  // Plays a level file straight from disk, nothing about it is saved to the level list
  function playLevelFile(file) {
    if (file) {
      var reader = new FileReader();
      reader.onload = async function() {
        var level = readLevelFile(reader.result);
        app.level.key = null; // An imported level has no save key of its own
        await app.playLevel({ json: level });
        emit('setPage', 'campaign');
      }
      reader.readAsArrayBuffer(file); // The format is detected from the bytes, not the file name
    }
  }

  function editLevel(item) {
    var levelData = app.storage.getLevelData(item.key);
    var theme = app.level.getTheme(levelData.properties.theme) || {};
    var settings = app.storage.getSettings();
    levelData.name = item.level.name;
    app.level.entityFactory.color = theme.color || '#620460';
    app.background.setTheme(theme.model || 'background-classic');
    app.level.clearLevel();
    app.level.importFromJSON(levelData);
    app.level.key = item.key;
    app.level.updateHelpers();
    app.updateSettings(settings);
    app.background.visible = false;
    app.levelHistory.save('Edited level');
    app.resetScene();
    app.levelEditor.controlsOrbit.enabled = true;
    app.levelEditor.resetCameraToOrigin();
    app.graphics.render();
    emit('setPage', 'level-editor');
  }

  function editLevelName(item, $event) {
    item.level.name = $event.target.value; // Update array item level name
    app.storage.updateLevelDataName(item.key, item.level.name);
  }

  function shareLevel(item) {
    closeMenu();
    editLevel(item);
    app.resetScene();
    app.storage.saveLevelToFile();
    emit('setPage', 'level-manager');
  }

  // Opens a saved level the same way the level picker's carousel does
  async function playSavedLevel(item) {
    closeMenu();
    await app.playLevel({ json: getLevelData(item) });
    emit('setPage', 'campaign');
  }

  // Exports in the original game's level format, blocked when the level uses something vanilla can't load
  function exportVanillaLevel(item) {
    closeMenu();
    var levelData = getLevelData(item);
    var blockers = getVanillaBlockers(levelData);
    if (blockers.length > 0) return warnVanillaBlocked(blockers);
    app.storage.saveExportToFile(JSON.stringify(convertToVanilla(levelData)), levelData.name + '.json', 'application/json'); // Same file name as a normal share, vanilla loads it by name
  }

  // Exports the compact binary level format (see versioning.md)
  function exportCompressedLevel(item) {
    closeMenu();
    var levelData = getLevelData(item);
    app.storage.saveExportToFile(encodeLevel(levelData), levelData.name + '.bxl', 'application/octet-stream');
  }

  function warnVanillaBlocked(blockers) {
    var list = document.createElement('span');
    list.textContent = blockers.join('; '); // Escapes the reasons, since the popup text is HTML
    window.dispatchEvent(new CustomEvent('openPopup', {
      detail: {
        text: 'This level can\'t be exported for the <em>vanilla</em> game: ' + list.innerHTML + '.',
        inputs: [{ value: 'OK', type: 'button' }]
      }
    }));
  }

  function deleteLevel(item) {
    var name = document.createElement('span');
    name.textContent = item.level.name; // Escapes the typed name, since the popup text is HTML
    var target = item.level.name ? '"' + name.innerHTML + '"' : 'this level';

    // Dispatch new popup from event
    window.dispatchEvent(new CustomEvent('openPopup', {
      detail: {
        text: 'Are you sure you want to <em>delete</em> ' + target + '?',
        inputs: [
          { value: 'Yes', type: 'button', callback: function() {
            var index = items.value.indexOf(item);
            items.value.splice(index, 1); // Remove item from array
            app.storage.removeLevelData(item.key);
            window.dispatchEvent(new CustomEvent('closePopup'));
          }},
          { value: 'No', type: 'button' }
        ]
      }
    }));
  }

  function exitLevelManager() {
    emit('setPage', 'home');
    // TODO: Remove event after developing Level Editor 2.0
    window.dispatchEvent(new CustomEvent('setTheme'));
  }

  function keydown(e) {
    if (e.code == 'Escape' || keybinds.matches(e, 'menuBack')) {
      if (e.target.value) return; // Prevent exit while typing
      e.preventDefault();
      if (menu.value != null) return closeMenu(); // Close the row menu first
      exitLevelManager();
    }
  }

  // Run function after being mounted (visible)
  onMounted(function() {
    updateLevelItems();
    addEventListeners();

    // Dispatch ready event to listeners
    window.dispatchEvent(new CustomEvent('pageMounted', { detail: 'level-manager' }));
  });

  onUnmounted(function() {
    removeEventListeners();
  });
</script>

<template>
  <div class="level-manager">
    <div class="row top">
      <div class="col">
        <a class="item" @click="addLevel" title="Add level"><ThemedIcon src="./svg/add.svg" /></a>
        <label class="item" title="Upload level">
          <input @change="importLevel" class="hidden" type="file" accept="application/JSON,.json,.bxl">
          <ThemedIcon src="./svg/upload.svg" />
        </label>
        <label class="item" title="Play level from a file">
          <input @change="importAndPlayLevel" class="hidden" type="file" accept="application/JSON,.json,.bxl">
          <ThemedIcon src="./svg/play.svg" />
        </label>
        <a class="item" @click="exitLevelManager" title="Exit level manager (ESC)"><ThemedIcon src="./svg/home.svg" /></a>
        <ButtonSettings class="item last" />
      </div>
    </div>
    <div class="row left">
      <div class="col">
        <template v-for="(item, key) of items">
          <div class="list-item">
            <input type="text" :value="item.level.name" @input="editLevelName(item, $event)">
            <a @click="editLevel(item)" class="item" title="Edit level"><ThemedIcon src="./svg/pencil.svg" /></a>
            <a @click.stop="openMenu(item, $event)" class="item" title="More options"><ThemedIcon src="./svg/dots.svg" /></a>
            <a @click="deleteLevel(item)" class="item" title="Delete level"><ThemedIcon src="./svg/trash.svg" /></a>
          </div>
        </template>
      </div>
    </div>
    <div v-if="menu" ref="menuElement" class="row-menu" :style="{ left: menu.x + 'px', top: menu.y + 'px' }" @click.stop>
      <a @click="playSavedLevel(menu.item)" class="entry" title="Play level"><ThemedIcon src="./svg/play.svg" /><span>Play</span></a>
      <a @click="shareLevel(menu.item)" class="entry" title="Export level"><ThemedIcon src="./svg/download.svg" /><span>Export</span></a>
      <a @click="exportVanillaLevel(menu.item)" class="entry" title="Export for the vanilla game"><ThemedIcon src="./svg/control.svg" /><span>Export (vanilla)</span></a>
      <a @click="exportCompressedLevel(menu.item)" class="entry" title="Export as a compact binary file"><ThemedIcon src="./svg/power.svg" /><span>Export (compressed)</span></a>
    </div>
  </div>
</template>