<script setup>
  import { useI18n } from 'vue-i18n';

  const i18n = useI18n({ useScope: 'global' });
  const props = defineProps(['settings']);
  const emit = defineEmits(['updateSettings']);

  const snapChoices = [0, 1, 2, 4, 8, 12, 16]; // Slider position -> editor snap, 0 is free placement
</script>
<template>
  <div class="panel">
    <p>{{ i18n.t('settings.level_editor.title') }}</p>
    <div class="group">
      <div class="option">
        <label for="autosave">{{ i18n.t('settings.general.autosave') }}</label>
      </div>
      <div class="option">
        <input type="range" id="autosave" data-setting="levelEditor.autosave" min="0" max="20" step="1" :value="settings.levelEditor.autosave" @input="$emit('updateSettings', $event)">
        <label for="autosave">{{ settings.levelEditor.autosave == 0 ? i18n.t('settings.general.autosave_off') : i18n.t('settings.general.autosave_minutes', { n: settings.levelEditor.autosave }) }}</label>
      </div>
      <div class="option">
        <label for="snap">{{ i18n.t('settings.general.snap') }}</label>
      </div>
      <div class="option">
        <input type="range" id="snap" data-setting="levelEditor.snap" min="0" :max="snapChoices.length - 1" step="1" :value="snapChoices.indexOf(settings.levelEditor.snap)" @input="$emit('updateSettings', $event, snapChoices)">
        <label for="snap">{{ settings.levelEditor.snap }}</label>
      </div>
      <div class="option">
        <input type="checkbox" id="visualGrid" data-setting="levelEditor.visualGrid" :checked="settings.levelEditor.visualGrid == true" @change="$emit('updateSettings', $event)">
        <label for="visualGrid">{{ i18n.t('settings.general.visual_grid') }}</label>
      </div>
    </div>
  </div>
</template>
