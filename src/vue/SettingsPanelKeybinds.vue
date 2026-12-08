<script setup>
  import { onMounted, onUnmounted, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import * as keybinds from '../js/Keybinds.js';

  const i18n = useI18n({ useScope: 'global' });
  const props = defineProps(['settings']);
  const emit = defineEmits(['updateKeybind', 'resetKeybinds']);

  const SECTIONS = ['gameplay', 'menu', 'editor'];
  const waiting = ref(null); // { id, slot } while a button waits for a new key
  let pendingModifier = null; // A modifier pressed alone while waiting, bound on release unless another key follows
  const search = ref('');

  // Actions in a section whose label contains the search text
  function getActions(section) {
    var query = search.value.trim().toLowerCase();
    return keybinds.KEYBIND_ACTIONS.filter(action => action.section === section
      && (action.settingsLabel || action.label).toLowerCase().includes(query));
  }

  function getBinding(id, slot) {
    return props.settings.keybinds?.[id]?.[slot] ?? null;
  }

  // Other actions in the same section using this exact binding; flip-chord keys only clash with each other
  function getConflicts(action, slot) {
    var binding = getBinding(action.id, slot);
    if (binding == null) return [];
    return keybinds.KEYBIND_ACTIONS.filter(other => other.id !== action.id
      && other.section === action.section
      && (other.chord === true) === (action.chord === true)
      && [0, 1].some(otherSlot => getBinding(other.id, otherSlot) === binding)
    ).map(other => other.settingsLabel || other.label);
  }

  // Hover text for the row's caution icon, empty when nothing clashes
  function getWarning(action) {
    return [0, 1].map(slot => {
      var conflicts = getConflicts(action, slot);
      if (conflicts.length === 0) return null;
      return i18n.t('settings.keybinds.conflict', { key: keybinds.formatBinding(getBinding(action.id, slot)), actions: conflicts.join(', ') });
    }).filter(Boolean).join(' ');
  }

  function isWaiting(id, slot) {
    return waiting.value?.id === id && waiting.value?.slot === slot;
  }

  function startWaiting(id, slot) {
    if (isWaiting(id, slot)) return stopWaiting(); // Clicking the waiting button again cancels
    waiting.value = { id, slot };
    pendingModifier = null;
    keybinds.setCapturing(true);
  }

  function stopWaiting() {
    waiting.value = null;
    pendingModifier = null;
    keybinds.setCapturing(false);
  }

  function setBinding(id, slot, binding) {
    emit('updateKeybind', id, slot, binding);
  }

  function clearBinding(id, slot) {
    if (isWaiting(id, slot)) stopWaiting();
    setBinding(id, slot, null);
  }

  // Capture phase so the press never reaches the game or closes settings
  function keydown(e) {
    if (waiting.value == null) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (/^(Control|Alt|Meta|Shift)(Left|Right)$/.test(e.code)) {
      pendingModifier = e.code;
      return;
    }
    setBinding(waiting.value.id, waiting.value.slot, keybinds.bindingFromEvent(e));
    stopWaiting();
  }

  function keyup(e) {
    if (waiting.value == null) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (pendingModifier === e.code) {
      setBinding(waiting.value.id, waiting.value.slot, keybinds.bindingFromEvent(e));
      stopWaiting();
    }
  }

  // Clicking anywhere other than the waiting button cancels
  function pointerdown(e) {
    if (waiting.value != null && e.target.closest?.('.keybind-button.waiting') == null) stopWaiting();
  }

  onMounted(function() {
    window.addEventListener('keydown', keydown, true);
    window.addEventListener('keyup', keyup, true);
    window.addEventListener('pointerdown', pointerdown, true);
    window.addEventListener('beforeSettingsClosed', stopWaiting);
  });

  onUnmounted(function() {
    window.removeEventListener('keydown', keydown, true);
    window.removeEventListener('keyup', keyup, true);
    window.removeEventListener('pointerdown', pointerdown, true);
    window.removeEventListener('beforeSettingsClosed', stopWaiting);
    stopWaiting();
  });
</script>
<template>
  <div class="panel keybinds">
    <label>{{ i18n.t('settings.keybinds.right_click_delete') }}</label>
    <div class="flex">
      <button @click="$emit('resetKeybinds')">
        <span class="material-symbols-rounded">restart_alt</span>
        {{ i18n.t('settings.keybinds.reset') }}
      </button>
    </div>
    <input type="text" class="keybind-search" v-model="search" :placeholder="`${ i18n.t('popup.text.search') }...`" autocomplete="off">
    <template v-for="section in SECTIONS" :key="section">
      <template v-if="getActions(section).length > 0">
        <p>{{ i18n.t('settings.keybinds.' + section) }}</p>
        <div class="group">
          <div class="option keybind-row" v-for="action in getActions(section)" :key="action.id">
            <label>
              <span v-if="getWarning(action)" class="material-symbols-rounded keybind-warning" :data-title="getWarning(action)">warning</span>
              <span>{{ action.settingsLabel || action.label }}</span>
            </label>
            <button
              v-for="slot in [0, 1]"
              :key="slot"
              class="keybind-button"
              :class="{ waiting: isWaiting(action.id, slot), empty: getBinding(action.id, slot) == null }"
              @click="startWaiting(action.id, slot)"
              @contextmenu.prevent="clearBinding(action.id, slot)"
            >{{ isWaiting(action.id, slot) ? i18n.t('settings.keybinds.press_key') : (keybinds.formatBinding(getBinding(action.id, slot)) || i18n.t('settings.keybinds.none')) }}</button>
          </div>
        </div>
      </template>
    </template>
  </div>
</template>
