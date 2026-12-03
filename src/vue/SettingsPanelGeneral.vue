<script setup>
  import { onMounted, onUnmounted, ref } from 'vue';
  import { useI18n } from 'vue-i18n';

  const i18n = useI18n({ useScope: 'global' });
  const app = window.app;
  const props = defineProps(['settings']);
  const emit = defineEmits(['updateSettings']);

  const isDeterministicValid = ref(false);
  const isInputBufferValid = ref(false);

  function onChange(...args) {
    // Emit event to parent component
    emit(...args);

    // Update settings state
    onSettingsOpened();
  }

  function onSettingsOpened() {
    isDeterministicValid.value = app.isDeterministicValid();
    isInputBufferValid.value = app.isInputBufferValid();
  }

  function onSettingsClosed() {
    isDeterministicValid.value = true;
    isInputBufferValid.value = true;
  }

  function setLayout(e) {
    onChange('updateSettings', e, { true: false, false: true }); // Checked means reversed, stored inverted as reverseControls

    // Dispatch control event
    window.dispatchEvent(new CustomEvent('updateControls'));
  }

  // Run function after being mounted (visible)
  onMounted(function() {
    window.addEventListener('settingsOpened', onSettingsOpened);
    window.addEventListener('settingsImported', onSettingsOpened);
    window.addEventListener('settingsClosed', onSettingsClosed);
  });

  onUnmounted(function() {
    window.removeEventListener('settingsOpened', onSettingsOpened);
    window.removeEventListener('settingsImported', onSettingsOpened);
    window.removeEventListener('settingsClosed', onSettingsClosed);
  });
</script>
<template>
  <div class="panel">
    <p>{{ i18n.t('settings.general.title') }}</p>
    <div class="group">
      <div class="option">
        <input type="checkbox" id="disableTextboxes" data-setting="general.disableTextboxes" :checked="settings.general.disableTextboxes == true" @change="$emit('updateSettings', $event)">
        <label for="disableTextboxes">{{ i18n.t('settings.general.disable_textboxes') }}</label>
      </div>
      <div class="option">
        <input type="checkbox" id="antiLag" data-setting="general.antiLag" :checked="settings.general.antiLag == true" @change="$emit('updateSettings', $event)">
        <label for="antiLag">{{ i18n.t('settings.general.anti_lag') }}</label>
      </div>
      <div class="option">
        <input type="checkbox" id="deterministic" data-setting="invalidatingSettings.deterministic" :checked="settings.invalidatingSettings.deterministic == true" @change="onChange('updateSettings', $event)">
        <label for="deterministic">
          <span v-if="!isDeterministicValid" class="material-symbols-rounded" :data-title="i18n.t('settings.general.deterministic_badge')">verified_off</span>
          <span>{{ i18n.t('settings.general.deterministic_mode') }}</span>
        </label>
      </div>
      <div class="option">
        <label for="deterministicMath">{{ i18n.t('settings.general.deterministic_math') }}</label>
      </div>
      <div class="option">
        <select id="deterministicMath" data-setting="general.deterministicMath" :value="settings.general.deterministicMath" @change="$emit('updateSettings', $event)">
          <option value="chrome">{{ i18n.t('settings.general.deterministic_math_chrome') }}</option>
          <option value="firefox">{{ i18n.t('settings.general.deterministic_math_firefox') }}</option>
        </select>
      </div>
      <div class="option">
        <input type="checkbox" id="saveInvalidRuns" data-setting="invalidatingSettings.saveInvalidRuns" :checked="settings.invalidatingSettings.saveInvalidRuns !== false" @change="$emit('updateSettings', $event)">
        <label for="saveInvalidRuns">{{ i18n.t('settings.general.save_invalid_runs') }}</label>
      </div>
    </div>
    <div class="group">
      <div class="option">
        <label>{{ i18n.t('settings.controls.controller') }}</label>
      </div>
      <div class="option">
        <input type="checkbox" id="controls" data-setting="general.reverseControls" :checked="settings.general.reverseControls === false" @change="setLayout">
        <label for="controls">{{ i18n.t('settings.controls.reverse') }}</label>
      </div>
      <div class="option">
        <label for="buffer">
          <span v-if="!isInputBufferValid" class="material-symbols-rounded" :data-title="i18n.t('settings.controls.buffer_badge')">verified_off</span>
          {{ i18n.t('settings.controls.buffer') }}
        </label>
      </div>
      <div class="option">
        <input type="range" id="buffer" data-setting="invalidatingSettings.inputBuffer" min="0" max="100" step="10" :value="settings.invalidatingSettings.inputBuffer" @input="onChange('updateSettings', $event)">
        <label for="buffer">{{ settings.invalidatingSettings.inputBuffer }}ms</label>
      </div>
    </div>
  </div>
</template>
