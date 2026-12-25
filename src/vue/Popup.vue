<script setup>
  import { ref, nextTick, onMounted, onUnmounted } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { Utility } from '../js/Utility.js';
  import * as keybinds from '../js/Keybinds.js';

  // Initialize attributes
  const i18n = useI18n({ useScope: 'global' });
  const util = new Utility();
  // Inline (not CSS background-image) so its fills can react to --theme-skins-bg-color CSS variables live
  var backgroundSvg = ref('');
  var title = ref('');
  var text = ref('');
  var description = ref('');
  var popupClass = ref(''); // Optional class from the event detail, for per-popup styling (ex: pause)
  var inputs = ref([]);
  var isOpen = ref(false);
  var autofocusField = null; // Text input flagged `autofocus`, focused with its value selected on open

  // Add event listener(s)
  function addEventListeners() {
    window.addEventListener('openPopup', openPopup);
	  window.addEventListener('closePopup', closePopup);
    window.addEventListener('keydown', keydown);
  }
  
  // Remove event listeners
  function removeEventListeners() {
    window.removeEventListener('openPopup', openPopup);
	  window.removeEventListener('closePopup', closePopup);
    window.removeEventListener('keydown', keydown);
  }

  function openPopup(e) {
    isOpen.value = true;

    // Assign values from custom event detail (always reassigned so a previous popup's text never lingers)
    if (e.detail) {
      popupClass.value = e.detail.class || '';

      // Check title i18n
      if (i18n.te(e.detail.title, i18n.fallbackLocale.value)) title.value = i18n.t(e.detail.title);
      else title.value = e.detail.title;

      // Check text i18n
      if (i18n.te(e.detail.text, i18n.fallbackLocale.value)) text.value = i18n.t(e.detail.text);
      else text.value = e.detail.text;

      // Check description i18n
      if (i18n.te(e.detail.description, i18n.fallbackLocale.value)) description.value = i18n.t(e.detail.description);
      else description.value = e.detail.description;
      if (e.detail.inputs) {
        inputs.value = e.detail.inputs;
        inputs.value.forEach(function(input) {
          // Set input event type (ex: click vs change)
          if (input.type == 'file' || input.type == 'range' || input.type == 'text') input.event = 'change';
          else input.event = 'click';

          // Check i18n value
          if (input.value) {
            // Check if i18n fallback value exists
            if (i18n.te(input.value, i18n.fallbackLocale.value)) {
              input.value = i18n.t(input.value);
            }
          }
        })
      }
    }

    // Typing goes straight into an autofocused field, replacing the value it opens with
    autofocusField = null;
    nextTick(function() {
      if (autofocusField == null) return;
      autofocusField.focus();
      autofocusField.select();
    });

    // Trigger opened event
    setTimeout(function() {
      window.dispatchEvent(new CustomEvent('popupOpened'));
    }, 100);
  }

  function closePopup() {
    isOpen.value = false;
    window.dispatchEvent(new CustomEvent('popupClosing'));

    // Trigger opened event
    setTimeout(function() {
      window.dispatchEvent(new CustomEvent('popupClosed'));
    }, 100);
  }

  function runCallback(callback, e) {
    // A mouse-clicked button/input keeps DOM focus after this popup closes, which can make the very
    // next keyboard action look like it's still typing into that element (ex: page-level keydown
    // handlers that gate on the focused element) - blur so keyboard input is immediately usable again
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();

    if (callback == null) callback = closePopup;
    callback(e);
  }

  function runFirstInputCallback(e) {
    var firstInput = inputs.value[0];
    if (firstInput) runCallback(firstInput.callback, e);
  }

  function runLastInputCallback(e) {
    var lastInput = inputs.value[inputs.value.length - 1];
    if (lastInput) runCallback(lastInput.callback, e);
  }

  // Enter in a text field commits the typed value, then runs the input flagged `confirm`
  function submitTextField(e) {
    var confirmInput = inputs.value.find(input => input.confirm === true);
    if (confirmInput == null) return; // Other popups keep their plain Enter behaviour
    e.preventDefault();
    e.target.blur(); // Fires the field's own change first, so the typed value is applied
    runCallback(confirmInput.callback, e);
  }

  // Escape, the background and the X run the input flagged `cancel`, else the last one
  function runCancelCallback(e) {
    var cancelInput = inputs.value.find(input => input.cancel === true);
    if (cancelInput) runCallback(cancelInput.callback, e);
    else runLastInputCallback(e);
  }

  function keydown(e) {
    if (isOpen.value == true) {
      // OS key-repeat (e.repeat) is intentionally allowed through, so holding a key keeps closing
      // consecutive popups (ex: textboxes) instead of getting stuck once repeat kicks in

      // Do not treat typing as a popup action
      if (e.target.type == 'text' || e.target.tagName == 'TEXTAREA' || e.target.isContentEditable === true) return;

      // Escape always closes, alongside the "Select / Confirm" keybind
      if (e.code === 'Escape' || keybinds.matches(e, 'menuConfirm')) {
        // Close popup
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.code === 'Escape') runCancelCallback(e);
        else runLastInputCallback(e);
        return;
      }

      // Check input shortcut
      inputs.value.forEach(input => {
        // A shortcut is a keybind action id, or a raw KeyboardEvent.code
        var isShortcut = keybinds.getAction(input.shortcut) ? keybinds.matches(e, input.shortcut) : e.code === input.shortcut;
        if (isShortcut) {
          e.preventDefault();
          e.stopImmediatePropagation();
          runCallback(input.callback, e);
        }
      });
    }
  }

  onMounted(async function() {
    addEventListeners();
    backgroundSvg.value = await util.getInlineSvg('./svg/background-popup.svg');
  });

  onUnmounted(function() {
    removeEventListeners();
  });
</script>

<template>
  <Transition name="fade-bubble-popup">
    <div class="popup" :class="popupClass" v-if="isOpen == true">
      <div class="background" @click="runCancelCallback"></div>
      <div class="container">
        <div class="content">
          <div class="background-svg" v-html="backgroundSvg"></div>
          <h1 class="title" v-html="title" v-if="title"></h1>
          <p class="text" v-html="text" v-if="text"></p>
          <p class="description" v-html="description" v-if="description"></p>
          <!-- Text fields are the popup's main content so the text being typed is visible -->
          <div class="fields" v-if="inputs.some(input => input.type == 'text')">
            <template v-for="(input, index) of inputs">
              <div class="field" v-if="input.type == 'text'">
                <label v-if="input.label" :for="'popup-' + input.type + '-' + index">{{ input.label }}</label>
                <input :class="input.class" :id="'popup-' + input.type + '-' + index" type="text" :value="input.value" :style="input.style" :ref="el => { if (input.autofocus === true) autofocusField = el }" v-on:[input.event]="runCallback(input.callback, $event)" @keydown.enter="submitTextField($event)">
              </div>
            </template>
          </div>
          <div class="inputs">
            <template v-for="(input, index) of inputs">
              <template v-if="input.type != 'text'">
                <label v-if="input.label" :for="'popup-' + input.type + '-' + index">{{ input.label }}</label>
                <template v-if="input.type == 'button'">
                  <button :class="{ [input.class]: input.class, 'selected': index == inputs.length - 1 }" :id="'popup-' + input.type + '-' + index" :style="input.style" v-on:[input.event]="runCallback(input.callback, $event)">{{ input.value }}</button>
                </template>
                <template v-else>
                  <input :class="input.class" :id="'popup-' + input.type + '-' + index" :type="input.type" :value="input.value" :min="input.min" :max="input.max" :step="input.step" :accept="input.accept" :style="input.style" v-on:[input.event]="runCallback(input.callback, $event)">
                </template>
              </template>
            </template>
          </div>
          <a class="close" @click="runCancelCallback" :title="i18n.t('popup.button.close')">
            <span class="material-symbols-rounded">close</span>
          </a>
        </div>
      </div>
    </div>
  </Transition>
</template>
<style>
  .fade-bubble-popup-enter-active, .fade-bubble-popup-leave-active { transition: opacity 0.1s ease; }
  .fade-bubble-popup-enter-from, .fade-bubble-popup-leave-to { opacity: 0; }
  /* Still in the DOM during its 0.1s fade-out - without this it keeps swallowing clicks meant for
     whatever's underneath (ex: canvas) until the transition finishes */
  .fade-bubble-popup-leave-active { pointer-events: none; }
</style>