<script setup>
  import { onBeforeMount, onMounted, onUnmounted, ref, toRaw, watch } from 'vue';
  import { Utility } from '../js/Utility.js';
  import * as keybinds from '../js/Keybinds.js';

  // Define items for carousel
  const props = defineProps({
    hideLabel: Boolean,
    hideTag: Boolean,
    hideTitle: Boolean,
    hideSubtitle: Boolean,
    items: Object,
    selected: Object,
  });
  const util = new Utility();
  var selectedItem = ref();
  // Raw <svg> markup for items that opt into theme-recolourable inline art (item.svgUrl) instead of a plain <img>
  var inlineSvg = ref({});

  // Fetches and caches each item's inline svg so its fills can react to --theme-* CSS variables live
  async function loadInlineSvgs() {
    for (var item of props.items || []) {
      if (item.svgUrl && inlineSvg.value[item.svgUrl] == null) {
        inlineSvg.value[item.svgUrl] = await util.getInlineSvg(item.svgUrl);
      }
    }
  }

  // Add event listener(s)
  function addEventListeners() {
    window.addEventListener('keydown', keydown);
  }
  
  // Remove event listeners
  function removeEventListeners() {
    window.removeEventListener('keydown', keydown);
  }

  function selectItem(item, e) {
    var el = getSelectedElement(e.target);
    var behavior = e.isTrusted ? 'smooth' : 'instant'; // Keyboard "click" = "not trusted"
    scrollToSelected(el, behavior);

    // Keep the last playable item selected for non-level tiles (for example: "Add").
    if (item?.title != null) selectedItem.value = item;

    window.dispatchEvent(new CustomEvent('itemSelected', { detail: item }));

    // Play click sound
    app.assets.audio.play('click');
  }

  // Item buttons shake once when clicked (the class is removed on animationend)
  function clickAction(item, action) {
    action.shaking = true;
    action.callback(item, action);
  }

  function selectNext() {
    var el = document.querySelector(".item[class*='selected']");
    var next = getPlayableSibling(el, 'next');
    if (next) next.click();
  }

  function selectPrev() {
    var el = document.querySelector(".item[class*='selected']");
    var prev = getPlayableSibling(el, 'previous');
    if (prev) prev.click();
  }

  function getPlayableSibling(el, direction) {
    if (el == null) return null;

    var node = direction == 'next' ? el.nextElementSibling : el.previousElementSibling;
    while (node) {
      if (node.classList && node.classList.contains('item') && !node.classList.contains('add-button')) {
        return node;
      }
      node = direction == 'next' ? node.nextElementSibling : node.previousElementSibling;
    }

    return null;
  }

  function getSelectedElement(node) {
    if (node == null) return null;
    if (node.classList.contains('item')) return node;
    else return getSelectedElement(node.parentNode);
  }

  function scrollFromEvent(e) {
    var parent = getScrollParent(e.target);
    if (parent) parent.scrollLeft += e.deltaX + e.deltaY; // All scroll events move horizontally
  }

  function getScrollParent(node) {
    // Recursively check parent node
    if (node == null) return null;
    if (node.scrollWidth > node.clientWidth) return node;
    else return getScrollParent(node.parentNode);
  }

  function scrollToSelected(el, behavior = 'smooth') {
    if (el == null) el = document.querySelector("[class*='selected']");
    if (el) el.scrollIntoView({ behavior: behavior, block: 'nearest', inline: 'center' });
  }

  function isSelected(item) {
    if (item.title == null || selectedItem.value == null) return false;
    return toRaw(selectedItem.value) === toRaw(item); // Match the item itself, titles can be duplicated
  }
  
  function setDefaultItem() {
    if (props['selected']) selectedItem.value = props['selected'];
  }

  function keydown(e) {
    // Ignore events from inputs
    if (e.target.value == null) {
      if (keybinds.matches(e, 'menuPrevious')) {
        selectPrev();
      }
      else if (keybinds.matches(e, 'menuNext')) {
        selectNext();
      }
    }
  }

  onBeforeMount(function() {
    setDefaultItem();
  });

  // Run function after being mounted (visible)
  onMounted(function() {
    scrollToSelected(null, 'instant');
    addEventListeners();
    loadInlineSvgs();
  });

  watch(function() { return props.items; }, loadInlineSvgs);

  onUnmounted(function() {
    removeEventListeners();
  });
</script>

<template>
  <div class="carousel" @wheel.passive="scrollFromEvent($event)">
    <template v-for="(item, key) of items">
      <div class="item" :class="[{ 'selected': isSelected(item) }, item.class]" @click="selectItem(item, $event)">
        <div class="thumbnail">
          <div class="svg" v-if="item.svgUrl && inlineSvg[item.svgUrl]" v-html="inlineSvg[item.svgUrl]"></div>
          <img v-else :src="item.url">
          <div v-if="item.overlay" class="overlay"></div>
          <div class="label" v-if="hideLabel != true && item.label" v-html="item.label"></div>
          <div class="title" v-if="hideTitle != true" v-html="item.description || item.title"></div>
          <div class="tag" v-if="hideTag != true && item.tag">
            <div v-html="item.tag"></div>
          </div>
          <!-- Optional small buttons on the item ([{ icon, callback(item, action) }]), clicking one doesn't select the item -->
          <div class="actions" v-if="item.actions">
            <a class="action" v-for="action in item.actions" :class="{ shaking: action.shaking }" @click.stop="clickAction(item, action)" @animationend="action.shaking = false">
              <span class="material-symbols-rounded">{{ action.icon }}</span>
            </a>
          </div>
        </div>
        <div class="subtitle" v-if="hideSubtitle != true">
          <span v-html="item.subtitle"></span>
        </div>
      </div>
    </template>
  </div>
</template>