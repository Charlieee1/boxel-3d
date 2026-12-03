<script setup>
  import * as keybinds from '../js/Keybinds.js';
  import { ref, onMounted, onUnmounted } from 'vue';
  import ButtonSettings from './ButtonSettings.vue';
  import ThemedIcon from './ThemedIcon.vue';
  import { convertLevel } from '../js/LevelCompatibility.js';

  var items = ref([]); // return format = [{ key: '', level: '' }, ...]
  var emit = defineEmits(['setPage']);

  // Add event listener(s)
  function addEventListeners() {
    window.addEventListener('keydown', keydown);
    window.addEventListener('dragover', dragOver);
    window.addEventListener('drop', dropLevel);
  }

  // Remove event listeners
  function removeEventListeners() {
    window.removeEventListener('keydown', keydown);
    window.removeEventListener('dragover', dragOver);
    window.removeEventListener('drop', dropLevel);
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

  // Level files dropped anywhere on the page load the same way as the upload button
  function dragOver(e) {
    if (e.dataTransfer.types.includes('Files')) e.preventDefault(); // Allows the drop, text drags keep their default
  }

  function dropLevel(e) {
    if (e.dataTransfer.files.length < 1) return;
    e.preventDefault(); // Stops the browser from opening the file
    importLevelFile(e.dataTransfer.files[0]);
  }

  function importLevelFile(file) {
    if (file) {
      var reader = new FileReader();
      reader.onload = function() {
        var level = convertLevel(JSON.parse(reader.result));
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
      reader.readAsText(file);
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
    editLevel(item);
    app.resetScene();
    app.storage.saveLevelToFile();
    emit('setPage', 'level-manager');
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
          <input @change="importLevel" class="hidden" type="file" accept="application/JSON">
          <ThemedIcon src="./svg/download.svg" />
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
            <a @click="shareLevel(item)" class="item" title="Share level"><ThemedIcon src="./svg/upload.svg" /></a>
            <a @click="deleteLevel(item)" class="item" title="Delete level"><ThemedIcon src="./svg/trash.svg" /></a>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>