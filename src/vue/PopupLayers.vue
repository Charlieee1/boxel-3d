<script setup>
  import { computed, ref, watch } from 'vue';
  import FancyPopup from './FancyPopup.vue';
  import ThemedIcon from './ThemedIcon.vue';
  import { createLayer } from '../js/EditorLayers.js';

  const props = defineProps({
    modelValue: { type: Boolean, default: false }
  });
  const emit = defineEmits(['update:modelValue']);

  const layers = ref([]); // The level's own layer objects, edited in place
  const dropIndex = ref(null);
  let dragIndex = null;
  const rowKeys = new WeakMap(); // Layer -> v-for key, kept out of the level file
  let nextRowKey = 0;
  const allVisible = computed(() => layers.value.every(layer => layer.visible));

  function getRowKey(layer) {
    if (!rowKeys.has(layer)) rowKeys.set(layer, nextRowKey++);
    return rowKeys.get(layer);
  }

  function refresh() {
    layers.value = app.level.editorLayers.slice();
  }

  watch(() => props.modelValue, visible => { if (visible) refresh(); });

  // Saved like other level properties, so it's undoable and counts as an unsaved edit
  function changed(description, mergeKey = null) {
    refresh();
    app.levelEditor.layersChanged();
    app.levelHistory.save(description, mergeKey);
  }

  function setLayer(i, key, value, mergeKey = null) {
    app.level.editorLayers[i][key] = value;
    changed('Updated layer', mergeKey);
  }

  function formatZ(value) {
    return value === Infinity ? '∞' : value === -Infinity ? '-∞' : String(value);
  }

  // Half-typed numbers (ex: "-") wait for a valid value, "inf", "infinity" or "∞" (signed) are infinite
  function setNumber(i, key, e) {
    var text = e.target.value.trim().toLowerCase();
    var infinite = text.match(/^([+-]?)(inf|infinity|∞)$/);
    var value = infinite ? (infinite[1] === '-' ? -Infinity : Infinity) : Number(text);
    if (text !== '' && !Number.isNaN(value)) setLayer(i, key, value, 'layer:' + getRowKey(app.level.editorLayers[i]) + ':' + key); // One undo step per typed value
  }

  // "Show All" until every layer is visible, then "Hide All"
  function toggleAll() {
    var visible = !allVisible.value;
    app.level.editorLayers.forEach(layer => layer.visible = visible);
    changed(visible ? 'Showed all layers' : 'Hid all layers');
  }

  function addLayer() {
    app.level.editorLayers.push(createLayer(app.levelEditor.currentZ || 0));
    changed('Added layer');
  }

  function removeLayer(i) {
    app.level.editorLayers.splice(i, 1);
    changed('Deleted layer');
  }

  // Only the dots handle starts a drag, the row it's dropped on takes its place
  function dragStart(index, e) {
    dragIndex = index;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', ''); // Firefox only starts a drag with data
    var row = e.target.closest('.layer-row');
    if (row) e.dataTransfer.setDragImage(row, e.offsetX, e.offsetY);
  }

  function dragOver(index, e) {
    if (dragIndex == null) return;
    e.preventDefault();
    dropIndex.value = index;
  }

  function drop(index) {
    if (dragIndex != null && dragIndex !== index) {
      var [layer] = app.level.editorLayers.splice(dragIndex, 1);
      app.level.editorLayers.splice(index, 0, layer);
      changed('Reordered layers');
    }
    dragEnd();
  }

  function dragEnd() {
    dragIndex = null;
    dropIndex.value = null;
  }
</script>

<template>
  <FancyPopup :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)" title="Layers" class="layers-popup">
    <a class="toggle-all" v-if="layers.length > 0" @click="toggleAll">{{ allVisible ? 'Hide All' : 'Show All' }}</a>
    <div class="level-properties layers">
      <div
        v-for="(layer, i) in layers"
        :key="getRowKey(layer)"
        class="property-row layer-row"
        :class="{ 'drop-target': dropIndex === i, hidden: layer.visible == false }"
        @dragover="dragOver(i, $event)"
        @drop.prevent="drop(i)"
      >
        <div class="handle" draggable="true" title="Drag to reorder" @dragstart="dragStart(i, $event)" @dragend="dragEnd">
          <span v-for="dot in 6" :key="dot"></span>
        </div>
        <a class="visible" :class="{ off: layer.visible == false }" title="Visible" @click="setLayer(i, 'visible', !layer.visible)"><ThemedIcon src="./svg/eye.svg" /></a>
        <select :value="layer.minInclusive ? 'inclusive' : 'exclusive'" title="Lower end" @change="setLayer(i, 'minInclusive', $event.target.value === 'inclusive')">
          <option value="inclusive">Inclusive</option>
          <option value="exclusive">Exclusive</option>
        </select>
        <input type="text" class="z" :value="formatZ(layer.min)" title="Lowest Z (inf for infinity)" @input="setNumber(i, 'min', $event)" @change="$event.target.value = formatZ(layer.min)">
        <input type="text" class="z" :value="formatZ(layer.max)" title="Highest Z (inf for infinity)" @input="setNumber(i, 'max', $event)" @change="$event.target.value = formatZ(layer.max)">
        <select :value="layer.maxInclusive ? 'inclusive' : 'exclusive'" title="Upper end" @change="setLayer(i, 'maxInclusive', $event.target.value === 'inclusive')">
          <option value="inclusive">Inclusive</option>
          <option value="exclusive">Exclusive</option>
        </select>
        <a class="delete" title="Delete" @click="removeLayer(i)"><ThemedIcon src="./svg/trash.svg" /></a>
      </div>
      <a class="add-layer" title="Add layer" @click="addLayer"><ThemedIcon src="./svg/add.svg" /></a>
    </div>
  </FancyPopup>
</template>
