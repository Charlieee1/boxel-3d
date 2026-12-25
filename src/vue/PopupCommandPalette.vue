<script setup>
  import { computed, nextTick, ref, watch } from 'vue';
  import FancyPopup from './FancyPopup.vue';

  const props = defineProps({
    modelValue: { type: Boolean, default: false },
    commands: { type: Array, default: () => [] } // [{ label, shorthand?, action }], shorthand is one string or a list
  });
  const emit = defineEmits(['update:modelValue']);

  const search = ref('');
  const highlightedIndex = ref(0);
  const searchInput = ref();
  const listElement = ref();

  // Typo-tolerant prefix distance: fewest edits (incl. swapped letters) to make `query` match the start of `text`
  function prefixDistance(query, text) {
    var rows = [Array.from({ length: text.length + 1 }, (_, j) => j)];
    for (var i = 1; i <= query.length; i++) {
      var row = [i];
      for (var j = 1; j <= text.length; j++) {
        var cost = query[i - 1] === text[j - 1] ? 0 : 1;
        row[j] = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && query[i - 1] === text[j - 2] && query[i - 2] === text[j - 1]) row[j] = Math.min(row[j], rows[i - 2][j - 2] + 1);
      }
      rows.push(row);
    }
    return Math.min(...rows[query.length]);
  }

  // Whether the query's letters all appear in order in the text, e.g. "fd" in "fast build"
  function isSubsequence(query, text) {
    var i = 0;
    for (var j = 0; j < text.length && i < query.length; j++) if (text[j] === query[i]) i++;
    return i === query.length;
  }

  // Lower is a closer match, null if too far off to show
  function matchScore(query, label) {
    var text = label.toLowerCase();
    var index = text.indexOf(query);
    if (index === 0) return 0; // Prefix
    if (index > 0 && text[index - 1] === ' ') return 1; // Word start
    var initials = text.split(' ').map(word => word[0]).join('');
    if (initials.startsWith(query.replace(/ /g, ''))) return 2; // Initials, e.g. "hp" for "hover preview"
    if (index > 0) return 3; // Anywhere
    if (isSubsequence(query, text)) return 4; // Letters in order
    var maxErrors = query.length < 3 ? 0 : query.length < 6 ? 1 : 2;
    // Typos are only matched from the start of a word, so "tihn" finds "thin" but not the "tion" in "rotation"
    var wordStarts = [0, ...[...text.matchAll(/ /g)].map(match => match.index + 1)];
    var distance = Math.min(...wordStarts.map(start => prefixDistance(query, text.slice(start))));
    return distance <= maxErrors ? 4 + distance : null;
  }

  // Whether the whole search is one of the command's shorthands, which ranks it first
  function isShorthand(query, shorthand) {
    if (Array.isArray(shorthand)) return shorthand.includes(query);
    return query === shorthand;
  }

  // Sorted by match closeness, alphabetical for ties and when the search is empty
  const filteredCommands = computed(() => {
    var query = search.value.trim().toLowerCase();
    return props.commands
      .map(command => ({ command, score: query === '' ? 0 : isShorthand(query, command.shorthand) ? -1 : matchScore(query, command.label) }))
      .filter(entry => entry.score != null)
      .sort((a, b) => a.score - b.score || a.command.label.localeCompare(b.command.label))
      .map(entry => entry.command);
  });

  watch(search, () => highlightedIndex.value = 0);

  // Fresh search each open, focused so typing goes straight into it
  watch(() => props.modelValue, async (visible) => {
    if (!visible) return;
    search.value = '';
    highlightedIndex.value = 0;
    await nextTick();
    searchInput.value?.focus();
  });

  function close() {
    emit('update:modelValue', false);
  }

  // Close first so the action runs with the editor unblocked
  function run(command) {
    if (!command) return;
    close();
    command.action();
  }

  async function moveHighlight(step) {
    var count = filteredCommands.value.length;
    if (count === 0) return;
    highlightedIndex.value = (highlightedIndex.value + step + count) % count;
    await nextTick();
    listElement.value?.children[highlightedIndex.value]?.scrollIntoView({ block: 'nearest' });
  }

  function keydown(e) {
    if (e.code === 'ArrowDown') {
      e.preventDefault();
      moveHighlight(1);
    }
    else if (e.code === 'ArrowUp') {
      e.preventDefault();
      moveHighlight(-1);
    }
    else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      run(filteredCommands.value[highlightedIndex.value]);
    }
  }
</script>

<template>
  <FancyPopup :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)" :size="50" class="command-palette-popup">
    <input ref="searchInput" class="search" type="text" v-model="search" placeholder="Search..." @keydown="keydown" @blur="modelValue && searchInput?.focus()">
    <div class="list" ref="listElement">
      <div
        v-for="(command, i) in filteredCommands"
        :key="command.label"
        class="list-item"
        :class="{ highlighted: i === highlightedIndex }"
        :title="command.description"
        @mouseenter="highlightedIndex = i"
        @mousedown.prevent
        @click="run(command)"
      >{{ command.label }}</div>
      <div class="empty" v-if="filteredCommands.length === 0">No matches</div>
    </div>
  </FancyPopup>
</template>
