<script setup>
  import { computed, onMounted, onUnmounted, ref } from 'vue';

  const gridCanvas = ref(); // Drawn by LevelEditor.renderGrid, handed over in App.vue
  const marquee = ref(null); // Multiselect screen rect { x1, y1, x2, y2 }, null when hidden
  const chainSettling = ref(false);
  const chainSettleText = ref('Loading');
  let chainSettleInterval = null;

  const marqueeStyle = computed(function() {
    var m = marquee.value;
    if (m == null) return {};
    return {
      left: Math.min(m.x1, m.x2) + 'px',
      top: Math.min(m.y1, m.y2) + 'px',
      width: Math.abs(m.x2 - m.x1) + 'px',
      height: Math.abs(m.y2 - m.y1) + 'px'
    };
  });

  function addEventListeners() {
    window.addEventListener('setMarquee', setMarquee);
    window.addEventListener('chainSettleStarted', chainSettleStarted);
    window.addEventListener('chainSettleEnded', chainSettleEnded);
  }

  function removeEventListeners() {
    window.removeEventListener('setMarquee', setMarquee);
    window.removeEventListener('chainSettleStarted', chainSettleStarted);
    window.removeEventListener('chainSettleEnded', chainSettleEnded);
  }

  function setMarquee(e) {
    marquee.value = e.detail;
  }

  // Animated "Loading..." while the chain simulation settles
  function chainSettleStarted() {
    var dots = 0;
    chainSettling.value = true;
    chainSettleText.value = 'Loading';
    clearInterval(chainSettleInterval);
    chainSettleInterval = setInterval(function() {
      dots = (dots + 1) % 4;
      chainSettleText.value = 'Loading' + '.'.repeat(dots);
    }, 400);
  }

  function chainSettleEnded() {
    chainSettling.value = false;
    clearInterval(chainSettleInterval);
    chainSettleInterval = null;
  }

  onMounted(function() {
    addEventListeners();
  });

  onUnmounted(function() {
    removeEventListeners();
    clearInterval(chainSettleInterval);
  });

  defineExpose({ gridCanvas });
</script>

<template>
  <canvas ref="gridCanvas" class="level-editor-grid"></canvas>
  <div v-show="marquee != null" class="level-editor-marquee" :style="marqueeStyle"></div>
  <!-- The popup class makes LevelEditor.isEditorPopupOpen block other editor actions while it shows -->
  <div v-show="chainSettling" class="popup level-editor-chain-settle">
    <div class="text">{{ chainSettleText }}</div>
  </div>
</template>

<style lang="scss" scoped>
  .level-editor-grid {
    position: fixed;
    top: 0;
    left: 0;
    pointer-events: none;
    z-index: 0;
  }

  .level-editor-marquee {
    position: fixed;
    border: 1px solid #00ffff;
    background: rgba(0, 255, 255, 0.15);
    pointer-events: none;
    z-index: 9999;
  }

  .level-editor-chain-settle {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.5);
    z-index: 9999;
    pointer-events: none;

    .text {
      color: #ffffff;
      font-size: 1.5em;
      font-family: 'Comfortaa-Bold';
    }
  }
</style>
