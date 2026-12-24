<script setup>
  import { ref, watch } from 'vue';
  import FancyPopup from './FancyPopup.vue';
  import ThemedIcon from './ThemedIcon.vue';
  import * as keybinds from '../js/Keybinds.js';

  const props = defineProps({
    modelValue: { type: Boolean, default: false }
  });
  const emit = defineEmits(['update:modelValue']);

  const groups = ref([]); // [{ id, thumbnail }]
  const isEditing = ref(false); // Groups can't be opened from inside another group
  const dropIndex = ref(null);
  let dragIndex = null;

  // Read each render, keybinds aren't reactive
  function getCopyKey() {
    return keybinds.formatBinding(keybinds.getBindings('editorCopyGroup').find(binding => binding != null)) || keybinds.getAction('editorCopyGroup').label;
  }

  function refresh() {
    groups.value = app.savedGroups.getGroups().map(group => ({ id: group.id, thumbnail: app.savedGroups.getThumbnail(group.id) }));
    isEditing.value = app.savedGroups.isEditing();
  }

  watch(() => props.modelValue, visible => { if (visible) refresh(); });

  function close() {
    emit('update:modelValue', false);
  }

  // Close first so the action runs with the editor unblocked
  function paste(group) {
    close();
    app.savedGroups.paste(group.id);
  }

  function edit(group) {
    close();
    app.savedGroups.startEditing(group.id);
  }

  function remove(group) {
    app.savedGroups.remove(group.id);
    refresh();
  }

  function removeAll() {
    close();
    window.dispatchEvent(new CustomEvent('openPopup', {
      detail: {
        class: 'editor',
        text: 'Are you sure you want to <em>delete</em> all saved groups?',
        inputs: [
          { value: 'popup.button.no', type: 'button', callback: () => window.dispatchEvent(new CustomEvent('closePopup')) },
          { value: 'popup.button.yes', type: 'button', callback: () => {
            app.savedGroups.removeAll();
            window.dispatchEvent(new CustomEvent('closePopup'));
          }}
        ]
      }
    }));
  }

  // Dropping a tile on another moves it to that spot
  function dragStart(index, e) {
    dragIndex = index;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', ''); // Firefox only starts a drag with data
  }

  function dragOver(index, e) {
    if (dragIndex == null) return;
    e.preventDefault();
    dropIndex.value = index;
  }

  function drop(index) {
    if (dragIndex != null && dragIndex !== index) {
      app.savedGroups.move(dragIndex, index);
      refresh();
    }
    dragEnd();
  }

  function dragEnd() {
    dragIndex = null;
    dropIndex.value = null;
  }
</script>

<template>
  <FancyPopup :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)" title="Saved Groups" class="saved-groups-popup">
    <div class="saved-groups" v-if="groups.length > 0">
      <div
        v-for="(group, i) in groups"
        :key="group.id"
        class="tile filled"
        :class="{ 'drop-target': dropIndex === i }"
        draggable="true"
        @click="paste(group)"
        @dragstart="dragStart(i, $event)"
        @dragover="dragOver(i, $event)"
        @drop.prevent="drop(i)"
        @dragend="dragEnd"
      >
        <img v-if="group.thumbnail" :src="group.thumbnail" draggable="false">
        <div class="actions">
          <a v-if="!isEditing" @click.stop="edit(group)" title="Edit as level"><ThemedIcon src="./svg/pencil.svg" /></a>
          <a @click.stop="remove(group)" title="Delete"><ThemedIcon src="./svg/trash.svg" /></a>
        </div>
      </div>
    </div>
    <div class="empty" v-else>Select blocks and press {{ getCopyKey() }} to save a group.</div>
    <button class="delete-all" v-if="groups.length > 0" @click="removeAll">Delete All</button>
  </FancyPopup>
</template>
