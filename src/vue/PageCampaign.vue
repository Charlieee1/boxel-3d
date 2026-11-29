<script setup>
  import { ref, nextTick, onMounted, onUnmounted } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { Utility } from '../js/Utility.js';
  import * as keybinds from '../js/Keybinds.js';
  import ButtonCheckpoint from './ButtonCheckpoint.vue';
  import ButtonSettings from './ButtonSettings.vue';
  import Controls from './Controls.vue';
  import Stats from './Stats.vue';

  // Initialize variables
  const i18n = useI18n({ useScope: 'global' });
  const util = new Utility();
  const credit = ref('');
  const creditRef = ref(); // Clipping box around the credit text
  const isClosed = ref(true); // Popup animation state
  const isSettingsOpen = ref(false); // Game keys are ignored while settings is open
  const isClosing = ref(false);
  const isInputEnabled = ref(true);
  const record = ref();

  // Add event listener(s)
  function addEventListeners() {
    window.addEventListener('setCredit', setCredit);
    window.addEventListener('resize', updateCreditScroll);
    window.addEventListener('popupOpened', popupOpened);
    window.addEventListener('popupClosed', popupClosed);
    window.addEventListener('popupClosing', popupClosing);
    window.addEventListener('beforeSettingsOpened', settingsOpened);
    window.addEventListener('beforeSettingsClosed', settingsClosed);
    window.addEventListener('settingsClosed', settingsFullyClosed);
    window.addEventListener('pointerdown', pointerdown);
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
  }
  
  // Remove event listeners
  function removeEventListeners() {
    window.removeEventListener('setCredit', setCredit);
    window.removeEventListener('resize', updateCreditScroll);
    window.removeEventListener('popupOpened', popupOpened);
    window.removeEventListener('popupClosed', popupClosed);
    window.removeEventListener('popupClosing', popupClosing);
    window.removeEventListener('beforeSettingsOpened', settingsOpened);
    window.removeEventListener('beforeSettingsClosed', settingsClosed);
    window.removeEventListener('settingsClosed', settingsFullyClosed);
    window.removeEventListener('pointerdown', pointerdown);
    window.removeEventListener('keydown', keydown);
    window.removeEventListener('keyup', keyup);
  }

  function setCredit(e) {
    if (e.detail.text) credit.value = e.detail.text;
    updateCreditScroll();
  }

  // Long credits scroll to their end, pause, then restart
  function updateCreditScroll() {
    nextTick(function() { util.scrollOverflowingText(creditRef.value); });
  }

  function pauseLevel() {
    app.pauseLevel();
    window.dispatchEvent(new CustomEvent('openPopup', {
      detail: {
        class: 'pause',
        text: i18n.t('popup.text.paused'),
        inputs: [
          { value: i18n.t('popup.button.exit'), type: 'button', shortcut: 'exitLevel', callback: function(e) { app.exitCampaign(); }},
          { value: i18n.t('popup.button.retry'), type: 'button', shortcut: 'retry', callback: function(e) { app.level.retryLevel(); }},
          { value: i18n.t('popup.button.play'), type: 'button', shortcut: 'menuConfirm', callback: function(e) { app.resumeLevel(); }}
        ]
      }
    }));
  }

  function popupOpened() {
    isClosed.value = false;
    isInputEnabled.value = false;
  }
  
  function popupClosed() {
    isClosed.value = true;
    isClosing.value = false;
    getHighScore(); // Refresh record score
  }

  function popupClosing() {
    isClosing.value = true;
    isInputEnabled.value = true;
  }

  function settingsOpened() {
    isSettingsOpen.value = true;
    app.pauseLevel();
  }
  
  function settingsClosed() {
    app.resumeLevel();
  }

  // Cleared after the close finishes so the key that closed settings (Escape/E) isn't also handled here
  function settingsFullyClosed() {
    isSettingsOpen.value = false;
  }

  function pointerdown(e) {
    // Make sure popup is closed
    if (isClosed.value == true || isClosing.value === true) {
      // Enable input immediately
      isInputEnabled.value = true;
    }
  }

  function keydown(e) {
    if (isSettingsOpen.value == true) return;

    // Make sure popup is closed
    if (isClosed.value == true || isClosing.value === true) {
      // Ignore events from inputs
      if (e.target.value == null) {
        if (keybinds.matches(e, 'pause')) {
          e.preventDefault();
          pauseLevel();
        }
        else if (keybinds.matches(e, 'exitLevel')) {
          app.exitCampaign();
        }
        else if (keybinds.matches(e, 'retry')) {
          app.level.retryLevel();
        }
        else if (keybinds.matches(e, 'respawn')) {
          app.player.restart();
        }
        else if (keybinds.matches(e, 'moveLeft')) {
          if (app.play == true) {
            app.player.setControls('left', -1);
          }
        }
        else if (keybinds.matches(e, 'moveRight')) {
          if (app.play == true) {
            app.player.setControls('right', 1);
          }
        }
        else {
          if (e.code == 'ArrowUp') e.preventDefault(); // Don't also scroll the multiplayer chat
          if (isInputEnabled.value === true && (keybinds.matches(e, 'jump') || keybinds.matches(e, 'jumpAlt'))) {
            // Jump if one of the keys is pressed
            app.player.jump();
          }

          // Enable input immediately
          isInputEnabled.value = true;
        }
      }
    }
  }

  function keyup(e) {
    if (keybinds.matchesCode(e, 'moveLeft')) {
      app.player.setControls('left', 0);
    }
    else if (keybinds.matchesCode(e, 'moveRight')) {
      app.player.setControls('right', 0);
    }
  }

  function getHighScore() {
    var scores = app.storage.getScores();
    var score = scores[app.level.publishedFileId || app.level.name];

    if (score) {
      record.value = app.timer.toHTML(score);
    }
  }

  // Run function after being mounted (visible)
  onMounted(function() {
    app.showCanvas();
    getHighScore();
    addEventListeners();
    
    // Dispatch ready event to listeners
    window.dispatchEvent(new CustomEvent('pageMounted', { detail: 'campaign' }));
  });

  onUnmounted(function() {
    app.hideCanvas();
    removeEventListeners();
  });
</script>

<template>
  <div class="page campaign">
    <div class="nav">
      <div class="score fade-in" @click="pauseLevel()" :title="i18n.t('campaign.button.pause')">
        <div class="current">
          <span class="material-symbols-rounded">pause_circle</span>
          <div id="timer"></div>
        </div>
        <div class="record" v-if="record">
          <span class="material-symbols-rounded">star</span>
          <div v-html="record"></div>
        </div>
      </div>
      <ButtonCheckpoint />
      <Stats />
      <ButtonSettings class="button right fade-in" />
    </div>
    <div class="footer">
      <div id="credit" class="credit button fade-in disabled" v-if="credit">
        <div class="credit-text" ref="creditRef"><span v-html="credit"></span></div>
      </div>
      <Controls />
    </div>
  </div>
</template>