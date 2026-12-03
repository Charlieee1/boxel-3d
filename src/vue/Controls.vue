<script setup>
  import { ref, onMounted, onUnmounted } from 'vue';
  import * as keybinds from '../js/Keybinds.js';

  var settings = ref(app.storage.getSettings());
  var isVisible = ref(false);
  var isReversed = ref(settings.value.general.reverseControls === false);
  var isDesktop = ref(true);
  var keys = ref({});

  // Add event listener(s)
  function addEventListeners() {
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('setMode', setMode);
    window.addEventListener('updateStatsVisibility', updateSettings);
    window.addEventListener('updateControls', updateControls);
  }
  
  // Remove event listeners
  function removeEventListeners() {
    window.removeEventListener('keydown', keydown);
    window.removeEventListener('keyup', keyup);
    window.removeEventListener('setMode', setMode);
    window.removeEventListener('updateStatsVisibility', updateSettings);
    window.removeEventListener('updateControls', updateControls);
  }

  function keydown(e) {
    // Shrink if input is trusted
    if (e.isTrusted != true) {
      isDesktop.value = false;
    }

    // Ignore events from inputs
    if (e.target.value == null) {
      keys.value[e.code] = true;
    }
  }

  function keyup(e) {
    keys.value[e.code] = false;
  }

  // On-screen buttons press the first key bound to their action(s), so they follow rebinding
  function getBoundEvent(ids) {
    var binding = ids.map(id => keybinds.getBindings(id).find(Boolean)).find(Boolean) || '';
    var mods = binding.split('+');
    var code = keybinds.getBindingCode(binding) || '';
    if (code === 'Shift') code = 'ShiftLeft'; // A real key event needs a side
    return { code, ctrlKey: mods.includes('Ctrl'), altKey: mods.includes('Alt'), metaKey: mods.includes('Meta'), shiftKey: mods.includes('Shift') };
  }

  function triggerActionEvent(type, ids) {
    var e = getBoundEvent(ids);
    if (e.code) triggerKeyEvent({ type, ...e });
  }

  function isActionHeld(ids) {
    return ids.some(id => keybinds.isHeld(id, keys.value));
  }

  function triggerKeyEvent(e) {
    window.dispatchEvent(new KeyboardEvent(e.type, { code: e.code, ctrlKey: !!e.ctrlKey, altKey: !!e.altKey, metaKey: !!e.metaKey, shiftKey: !!e.shiftKey }));
    keys.value[e.code] = (e.type == 'keydown');
  }

  function setMode(e) {
    var mode = e.detail;
    if (mode == 'control') isVisible.value = true;
    else isVisible.value = false;
  }

  function updateSettings() {
    settings.value = app.storage.getSettings();
  }

  function updateControls() {
    updateSettings();
    isReversed.value = settings.value.general.reverseControls === false;
  }

  onMounted(function() {
    addEventListeners();
  });

  onUnmounted(function() {
    removeEventListeners();
  });
</script>

<template>
  <div class="controls" v-if="isVisible" :class="{ desktop: isDesktop, reverse: isReversed }">
    <div class="wasd">
      <div class="row">
        <div
          class="key key-up fade-in"
          :class="{ 'active': isActionHeld(['jump', 'jumpAlt']) }"
          @touchstart.prevent="triggerActionEvent('keydown', ['jump', 'jumpAlt'])"
          @touchend="triggerActionEvent('keyup', ['jump', 'jumpAlt'])"
        >
          <span class="material-symbols-rounded">shift</span>
        </div>
        <div
          class="key key-left fade-in"
          :class="{ 'active': isActionHeld(['moveLeft']) }"
          @touchstart.prevent="triggerActionEvent('keydown', ['moveLeft'])"
          @touchend="triggerActionEvent('keyup', ['moveLeft'])"
        >
          <span class="material-symbols-rounded">fast_rewind</span>
        </div>
        <div
          class="key key-right fade-in"
          :class="{ 'active': isActionHeld(['moveRight']) }"
          @touchstart.prevent="triggerActionEvent('keydown', ['moveRight'])"
          @touchend="triggerActionEvent('keyup', ['moveRight'])"
        >
          <span class="material-symbols-rounded">fast_forward</span>
        </div>
      </div>
    </div>
  </div>
</template>