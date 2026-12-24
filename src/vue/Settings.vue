<script setup>
  import { ref, onMounted, onUnmounted } from 'vue';
  import { useI18n } from 'vue-i18n';
  import * as keybinds from '../js/Keybinds.js';
  import SettingsTabs from './SettingsTabs.vue';
  import SettingsPanelGeneral from './SettingsPanelGeneral.vue';
  import SettingsPanelGraphics from './SettingsPanelGraphics.vue';
  import SettingsPanelTheme from './SettingsPanelTheme.vue';
  import SettingsPanelMultiplayer from './SettingsPanelMultiplayer.vue';
  import SettingsPanelLevelEditor from './SettingsPanelLevelEditor.vue';
  import SettingsPanelAudio from './SettingsPanelAudio.vue';
  import SettingsPanelKeybinds from './SettingsPanelKeybinds.vue';
  import SettingsPanelData from './SettingsPanelData.vue';
  import SettingsPanelLanguage from './SettingsPanelLanguage.vue';

  // Initialize attributes
  const i18n = useI18n({ useScope: 'global' });
  var tab = ref('general');
  var inputs = ref([]);
  var isOpen = ref(false);
  var settings = ref(app.storage.getSettings()); // Panels render before opening, so nested keys must exist
  var pendingScrollTarget = null;

  function parseOpenSettingsDetail(detail) {
    if (typeof detail !== 'string' || detail.length === 0) return;
    var parts = detail.split(':');
    if (parts[0]) tab.value = parts[0];
    pendingScrollTarget = parts[1] || null;
  }

  function scrollToSettingsTarget(id) {
    var container = document.querySelector('.popup.settings .content');
    if (container == null || id == null || id === '') return;
    var target = container.querySelector('#' + id);
    if (target == null) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (typeof target.focus == 'function') target.focus({ preventScroll: true });
  }

  // Add event listener(s)
  function addEventListeners() {
    window.addEventListener('openSettings', openSettings);
	  window.addEventListener('closeSettings', closeSettings);
    window.addEventListener('keydown', keydown, true); // Capture phase runs before every other key handler
    window.addEventListener('settingsImported', reloadSettings);
  }
  
  // Remove event listeners
  function removeEventListeners() {
    window.removeEventListener('openSettings', openSettings);
	  window.removeEventListener('closeSettings', closeSettings);
    window.removeEventListener('keydown', keydown, true);
    window.removeEventListener('settingsImported', reloadSettings);
  }

  function reloadSettings() {
    settings.value = app.storage.getSettings();
    i18n.locale.value = settings.value.language; // Switch UI language to the imported one
  }

  function openSettings(e) {
    isOpen.value = true;
    settings.value = app.storage.getSettings();
    pendingScrollTarget = null;
    parseOpenSettingsDetail(e?.detail);
    window.dispatchEvent(new CustomEvent('beforeSettingsOpened'));
    
    // Trigger opened event
    setTimeout(function() {
      scrollToSettingsTarget(pendingScrollTarget);
      window.dispatchEvent(new CustomEvent('settingsOpened'));
    }, 100);
  }
  
  function closeSettings() {
    isOpen.value = false;
    window.dispatchEvent(new CustomEvent('beforeSettingsClosed'));

    // Trigger opened event
    setTimeout(function() {
      window.dispatchEvent(new CustomEvent('settingsClosed'));
    }, 100);
  }

  function changeTab(name) {
    tab.value = name;
  }

  function runCallback(callback, e) {
    if (callback == null) callback = closeSettings;
    callback(e);
  }

  function runLastInputCallback(e) {
    var lastInput = inputs.value[inputs.value.length - 1];
    if (lastInput) runCallback(lastInput.callback, e);
    else closeSettings();
  }

  function keydown(e) {
    if (isOpen.value == true) {
      if (keybinds.isCapturing()) return; // The keybinds tab is waiting for a key, so it owns this press
      var isTyping = e.target.tagName == 'INPUT' || e.target.tagName == 'TEXTAREA';
      // Escape types nothing, so it closes even from a focused option; other back keys could be typed text
      if (e.code == 'Escape' || (isTyping == false && keybinds.matches(e, 'menuBack'))) {
        // Close popup, and stop the key reaching pages/popups underneath (ex: Escape pausing or exiting them)
        e.preventDefault();
        e.stopImmediatePropagation();
        runLastInputCallback(e);
      }
    }
  }

  function updateSettings(e, choices, callback = function(){}) {
    var el = e.target;
    var path = (el.dataset?.setting || el.id).split('.'); // data-setting holds the nested path, ex: graphics.quality
    var key = path.pop();
    var value = el.value;
    var type = e.target.type;

    // Resolve range values
    if (type == 'range') value = parseFloat(value);
    
    // Resolve checkbox values
    if (type == 'checkbox') value = el.checked;
    if (choices) value = choices[value];

    // Reload if settings were saved elsewhere since opening, so only this change is applied
    var storageSettings = app.storage.getSettings();
    if (storageSettings.lastSaved != settings.value.lastSaved) settings.value = storageSettings;

    // Store settings
    var group = path.reduce(function(object, name) { return object[name]; }, settings.value);
    group[key] = value;
    app.updateSettings(settings.value);
    callback();
  }

  // Keybinds tab: puts every action back on its default keys
  function resetKeybinds() {
    var storageSettings = app.storage.getSettings();
    if (storageSettings.lastSaved != settings.value.lastSaved) settings.value = storageSettings;
    settings.value.keybinds = keybinds.getDefaultKeybinds();
    app.updateSettings(settings.value);
  }

  // Keybinds tab: sets one of an action's two slots (null clears it)
  function updateKeybind(id, slot, binding) {
    // Reload if settings were saved elsewhere since opening, so only this change is applied
    var storageSettings = app.storage.getSettings();
    if (storageSettings.lastSaved != settings.value.lastSaved) settings.value = storageSettings;

    var bindings = [...(settings.value.keybinds[id] || [null, null])];
    bindings[slot] = binding;
    settings.value.keybinds[id] = bindings;
    app.updateSettings(settings.value);
  }

  onMounted(function() {
    addEventListeners();
  });

  onUnmounted(function() {
    removeEventListeners();
  });
</script>

<template>
  <Transition name="fade-settings">
    <div class="popup settings" v-show="isOpen == true">
      <div class="background" @click="runLastInputCallback"></div>
      <div class="container">
        <SettingsTabs :tab="tab" @changeTab="changeTab" />
        <div class="content compact">
          <SettingsPanelGeneral :settings="settings" v-show="tab == 'general'" @updateSettings="updateSettings" />
          <SettingsPanelAudio :settings="settings" v-show="tab == 'audio'" @updateSettings="updateSettings" />
          <SettingsPanelKeybinds :settings="settings" v-show="tab == 'keybinds'" @updateKeybind="updateKeybind" @resetKeybinds="resetKeybinds" />
          <SettingsPanelGraphics :settings="settings" v-show="tab == 'graphics'" @updateSettings="updateSettings" />
          <SettingsPanelTheme :settings="settings" v-show="tab == 'theme'" @updateSettings="updateSettings" />
          <SettingsPanelLevelEditor :settings="settings" v-show="tab == 'levelEditor'" @updateSettings="updateSettings" />
          <SettingsPanelMultiplayer :settings="settings" v-show="tab == 'multiplayer'" @updateSettings="updateSettings" />
          <SettingsPanelData :settings="settings" v-show="tab == 'data'" @updateSettings="updateSettings" />
          <SettingsPanelLanguage :settings="settings" v-show="tab == 'language'" @updateSettings="updateSettings" />
          <a class="close" @click="runLastInputCallback" :title="i18n.t('popup.button.close')">
            <span class="material-symbols-rounded">close</span>
          </a>
        </div>
      </div>
    </div>
  </Transition>
</template>
<style>
  .fade-settings-enter-active, .fade-settings-leave-active { transition: opacity 0.1s ease; }
  .fade-settings-enter-from, .fade-settings-leave-to { opacity: 0; }
</style>