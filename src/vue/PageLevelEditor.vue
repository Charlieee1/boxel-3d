<script setup>
  import { onMounted, onUnmounted, ref, toRaw } from 'vue';
  import ButtonSettings from './ButtonSettings.vue';
  import Controls from './Controls.vue';
  import FancyPopup from './FancyPopup.vue';
  import PopupCommandPalette from './PopupCommandPalette.vue';
  import PopupLayers from './PopupLayers.vue';
  import PopupSavedGroups from './PopupSavedGroups.vue';
  import ThemedIcon from './ThemedIcon.vue';
  import { themes } from '../js/Data.js';
  import * as keybinds from '../js/Keybinds.js';
  import { gameplayKeydown, gameplayKeyup } from '../js/GameplayKeys.js';
  import { sanitizeLevelHtml } from '../js/SafeHtml.js';

  const emit = defineEmits(['setPage']);
  const drawMode = ref('draw');
  const objectType = ref(app.levelEditor.selectedObjectType || 'cube');
  const objectTypeVisible = ref(true);
  const selectedObject = ref();
  const selectedTheme = ref(app.level.theme);
  const selectedMode = ref(app.levelEditor.controlsTransform.mode);
  const coordinates = ref('0, 0, 0');
  const currentZ = ref(app.levelEditor.currentZ || 0); // "current Z": new blocks spawn here, "0" key resets to here
  const defaultColor = ref(app.level.defaultBlockColor || app.level.getTheme(app.level.theme).color); // effective default new-block color
  const levelPropertiesPopupVisible = ref(false);
  const zoomValue = ref(app.level.zoom || 180);
  const disableManualCheckpointRespawnValue = ref(app.level.disableManualCheckpointRespawn || false);
  const levelUITextValue = ref(app.level.levelUIText || '');
  const authorValue = ref(app.level.author || '');
  const physics3dValue = ref(app.level.physics3d || '2d');
  const gravityValue = ref(app.level.gravity);
  const blockPropertiesPopupVisible = ref(false);
  const isClosed = ref(true); // Popup animation state
  const isSettingsOpen = ref(false); // Editor/game keys are ignored while settings is open
  let isPausedBySettings = false; // Settings paused a running playtest, so closing it resumes
  const isClosing = ref(false);
  const isInputEnabled = ref(true);
  const textOverlay = ref();
  const textOverlayRows = [];
  const blockTypePickerVisible = ref(false);
  const hoveredBlockType = ref(null);
  const commandPaletteVisible = ref(false);
  const savedGroupsVisible = ref(false);
  const layersVisible = ref(false);
  const SAVED_GROUP_EDITING_LABEL = 'Editing Saved Group (exit returns to level)';

  // Level editor keybind actions by Keybinds.js id, run by keydown and by the command palette
  const EDITOR_ACTIONS = {
    editorExit: () => exitLevel(),
    editorSave: () => app.levelEditor.saveLevel(),
    editorUndo: () => app.levelEditor.undo(),
    editorRedo: () => app.levelEditor.redo(),
    editorMoveTool: () => setTransformMode({ detail: 'translate' }),
    editorScaleTool: () => {
      // Pressed again in scale mode: cycles the scale lock instead
      if (app.levelEditor.selectedMode === 'scale' && app.levelEditor.getScaleMode() != null) {
        app.levelEditor.cycleScaleMode();
        updateScaleLockRow();
      }
      else setTransformMode({ detail: 'scale' });
    },
    editorRotateTool: () => {
      // Toggle rotation axis visibility before setting mode
      if (app.levelEditor.controlsTransform.mode == 'rotate') {
        app.levelEditor.controlsTransform.showAll = !app.levelEditor.controlsTransform.showAll;
      }
      setTransformMode({ detail: 'rotate' });
    },
    editorPuttyTool: () => setTransformMode({ detail: 'putty' }),
    editorNudgeLeft: () => arrowPressed(-1, 0),
    editorNudgeRight: () => arrowPressed(1, 0),
    editorNudgeUp: () => arrowPressed(0, 1),
    editorNudgeDown: () => arrowPressed(0, -1),
    editorArrowMode: () => app.levelEditor.toggleArrowMode(),
    editorSwitchPuttyNode: () => app.levelEditor.switchPuttyNode(),
    editorPanLeft: () => app.levelEditor.holdCameraKey('pan', -1, 0),
    editorPanRight: () => app.levelEditor.holdCameraKey('pan', 1, 0),
    editorPanUp: () => app.levelEditor.holdCameraKey('pan', 0, 1),
    editorPanDown: () => app.levelEditor.holdCameraKey('pan', 0, -1),
    editorOrbitLeft: () => app.levelEditor.holdCameraKey('orbit', -1, 0),
    editorOrbitRight: () => app.levelEditor.holdCameraKey('orbit', 1, 0),
    editorOrbitUp: () => app.levelEditor.holdCameraKey('orbit', 0, 1),
    editorOrbitDown: () => app.levelEditor.holdCameraKey('orbit', 0, -1),
    editorZoomIn: () => app.levelEditor.holdCameraKey('zoom', 0, 1),
    editorZoomOut: () => app.levelEditor.holdCameraKey('zoom', 0, -1),
    editorDuplicate: () => duplicateSelectedObject(),
    editorDelete: () => { if (app.levelEditor.isFastBuildActive() == false) app.levelEditor.deleteSelectedObject(); }, // Fast builds hold it to erase clicked blocks
    editorCopyGroup: () => app.savedGroups.copySelection(),
    editorPasteGroup: () => {
      if (app.levelEditor.canPerformEditorAction() || app.levelEditor.isMultiselectTransform()) savedGroupsVisible.value = true;
    },
    editorPasteLastGroup: () => app.savedGroups.pasteFirst(),
    editorGroup: () => app.levelEditor.groupSelection(),
    editorUngroup: () => app.levelEditor.ungroupSelection(),
    editorMoveToCurrentZ: () => app.levelEditor.resetZAxis(),
    editorToggleIntangibility: () => {
      if (app.levelEditor.canPerformEditorAction() || app.levelEditor.isMultiselectTransform()) toggleIntangible();
    },
    editorConfirm: () => { if (app.levelEditor.canConfirmAction()) app.levelEditor.confirmAction(); },
    editorCancel: () => { if (app.levelEditor.cancelMode() == false && drawMode.value == 'erase') setDrawMode('draw'); }, // The eraser tool is the last mode turned off
    editorBlockTypePicker: () => app.levelEditor.enterSelectBlockTypeMode(),
    editorToggleMultiselect: () => app.levelEditor.toggleMultiselect(),
    editorFlipStart: () => app.levelEditor.armFlipChord(),
    editorFlipVertical: () => app.levelEditor.flipSelection('xz'), // Upside down
    editorFlipHorizontal: () => app.levelEditor.flipSelection('yz'), // Mirrored left-right
    editorToggleForceBuild: () => app.levelEditor.toggleForceBuild(),
    editorDeselect: () => app.levelEditor.deselectCurrentObject(),
    editorResetCamera: () => app.levelEditor.resetCameraZRotation(),
    editorSetCameraPosition: () => openSetCameraPositionPopup(),
    editorCycleSnapMode: () => app.levelEditor.cycleSnapMode(),
    editorPlacePivot: () => app.levelEditor.armCustomPivot(),
    editorCommandPalette: () => commandPaletteVisible.value = true,
    editorToggleFastBuild: () => app.levelEditor.toggleFastBuild(),
    editorToggleThinBuild: () => app.levelEditor.toggleThinBuild(),
    editorToggleDrawBuild: () => app.levelEditor.toggleDrawBuild(),
    editorToggleHoverPreview: () => app.levelEditor.toggleHoverPreview(),
    editorCutOut: () => app.levelEditor.enterCutOutMode(),
    editorChain: () => app.levelEditor.armChainMode(),
    editorToggleArrowFineControl: () => toggleSetting('levelEditor.arrowKeysFineControl'),
    editorToggleGrid: () => toggleSetting('levelEditor.visualGrid'),
    editorToggleDebugMode: () => app.level.showHelpers(toggleSetting('invalidatingSettings.hitboxes')), // Same as the Settings checkbox
    editorSetSnap: () => openSetSnapPopup(),
    editorManageLayers: () => layersVisible.value = true,
    editorToggleTeleportVisualizer: () => app.level.toggleTeleportLines(), // Visibility only, the Settings checkbox stays as it is
    editorTogglePlayerRoute: () => app.level.togglePlayerRoute(), // Visibility only, turning it on starts a fresh route
    editorPlayWithoutCameraLock: () => playCurrentLevel({ cameraUnlocked: true }),
    editorResetState: () => {
      if (app.levelEditor.resetEditorState() == false) return;
      setDrawMode('draw'); // The eraser tool is page state, the rest is reset above
      currentZ.value = 0;
      updateScaleLockRow();
    }
  };

  // Flips a boolean setting at a path like 'levelEditor.visualGrid' and applies it, returns the new value
  function toggleSetting(path) {
    var settings = app.storage.getSettings();
    var keys = path.split('.');
    var key = keys.pop();
    var group = keys.reduce((object, name) => object[name], settings);
    group[key] = !group[key];
    app.updateSettings(settings);
    return group[key];
  }

  // Plain keydown candidates; flip-chord keys only count while a flip is pending, drag-move/Shift are handled as held keys
  const EDITOR_KEYDOWN_ACTIONS = Object.keys(EDITOR_ACTIONS).filter(id => keybinds.getAction(id).chord !== true);
  const EDITOR_CHORD_ACTIONS = Object.keys(EDITOR_ACTIONS).filter(id => keybinds.getAction(id).chord === true);
  // Repeat-guarded so held-key auto-repeat can't flood history
  const NO_REPEAT_ACTIONS = ['editorFlipStart', 'editorFlipVertical', 'editorFlipHorizontal', 'editorToggleForceBuild', 'editorDeselect', 'editorArrowMode', 'editorSwitchPuttyNode', 'editorGroup', 'editorUngroup'];

  // Camera key actions released on keyup: [action id, kind, x, y]
  const CAMERA_KEY_RELEASES = [
    ['editorPanLeft', 'pan', -1, 0], ['editorPanRight', 'pan', 1, 0], ['editorPanUp', 'pan', 0, 1], ['editorPanDown', 'pan', 0, -1],
    ['editorOrbitLeft', 'orbit', -1, 0], ['editorOrbitRight', 'orbit', 1, 0], ['editorOrbitUp', 'orbit', 0, 1], ['editorOrbitDown', 'orbit', 0, -1],
    ['editorZoomIn', 'zoom', 0, 1], ['editorZoomOut', 'zoom', 0, -1]
  ];

  // "P" command palette entries, from the keybind catalog
  const PALETTE_COMMANDS = keybinds.KEYBIND_ACTIONS.filter(action => action.palette).map(action => ({
    label: action.label,
    shorthand: action.shorthand,
    description: action.description,
    action: () => EDITOR_ACTIONS[action.id]()
  }));

  // Populates the "A" block-type picker's 4x4 grid, matching the toolbar's object-type column; `null` = empty tile.
  const BLOCK_TYPE_GRID = [
    { type: 'cube', label: 'Cube', icon: 'cube.svg' },
    { type: 'tip', label: 'Tip', icon: 'tip.svg' },
    { type: 'bounce', label: 'Bounce', icon: 'bounce.svg' },
    { type: 'checkpoint', label: 'Checkpoint', icon: 'checkpoint.svg' },
    { type: 'spike', label: 'Spike', icon: 'spike.svg' },
    { type: 'resize', label: 'Resize', icon: 'resize.svg' },
    { type: 'direction', label: 'Direction', icon: 'direction.svg' },
    { type: 'gravity', label: 'Gravity', icon: 'gravity.svg' },
    { type: 'grapple', label: 'Grapple', icon: 'grapple.svg' },
    { type: 'finish', label: 'Finish', icon: 'finish.svg' },
    { type: 'reset', label: 'Reset', icon: 'reset.svg' },
    { type: 'shrink', label: 'Shrink', icon: 'shrink.svg' },
    { type: 'grow', label: 'Grow', icon: 'grow.svg' },
    { type: 'control', label: 'Control', icon: 'control.svg' },
    { type: 'power', label: 'Power', icon: 'power.svg' },
    { type: 'teleport', label: 'Teleport', icon: 'teleport.svg' }
  ];

  // Default property set and per-block-type overrides for the object-options properties panel
  const BLOCK_PROPERTIES_CONFIG = {
    default: {
      static: true,
      friction: true,
      controlFriction: false,
      text: true,
      color: true,
      opacity: true,
      deathBlock: false,
      intangible: true
    },
    overrides: {
      'cube': { text: false, deathBlock: true },
      'tip': { friction: false },
      'bounce': { text: false },
      'checkpoint': { friction: false, text: false },
      'spike': { text: false },
      'resize': { friction: false, text: false },
      'direction': { text: false },
      'gravity': { friction: false, text: false },
      'grapple': { text: false },
      'finish': { text: false },
      'reset': { friction: false, text: false },
      'shrink': { friction: false, text: false },
      'grow': { friction: false, text: false },
      'control': { friction: false, controlFriction: true, text: false },
      'power': { friction: false, text: false },
      'teleport': { friction: false },
      'player': { static: false, text: false, color: false, intangible: false },
      'multiselection': { static: false, friction: false, text: false } // Colour, opacity, death block and intangible apply to its blocks
    }
  };

  // Whether a given block type shows a given property control in the properties panel
  function isPropertyEnabled(blockClass, propertyName) {
    const blockOverrides = BLOCK_PROPERTIES_CONFIG.overrides[blockClass] || {};
    const blockConfig = { ...BLOCK_PROPERTIES_CONFIG.default, ...blockOverrides };
    return blockConfig[propertyName] !== false;
  }

  // Blocking editor states shown in the overlay; key-held submodes are omitted
  const EXCLUSIVE_ACTION_LABELS = {
    'multiselect': 'Multiselect',
    'fast-build': 'Fast Build',
    'thin-build': 'Thin Build',
    'draw-build': 'Draw Build',
    'cut-out': 'Cut Out',
    'set-pivot': 'Set Pivot'
  };

  // Stages shown as a second row layered above a blocking state's base label
  const EXCLUSIVE_ACTION_STAGE_LABELS = {
    'fast-build': { create: 'Create', scale: 'Scale', rotate: 'Rotate', move: 'Move' },
    // "anchor" only occurs for "P" chain, which reuses this same 'multiselect' name/staging (see LevelEditor.armChainMode()).
    'multiselect': { marquee: 'Box Select', transform: 'Transform', anchor: 'Mark Anchors' }
  };

  // Row shown in scale mode (single blocks or multiselect transform), reflecting the current scale-lock cycle
  const SCALE_LOCK_LABELS = {
    'free': 'Scale (Unlocked)',
    'xy-locked': 'Scale (Locked XY)',
    'xyz-locked': 'Scale (Locked XYZ)'
  };

  let currentActionLabel = null; // exact text of the currently shown exclusive-action row, for precise removal
  let stageRowActive = false; // whether the top (stage) row is currently shown
  let currentStageLabel = null; // exact text of the currently shown stage row, for precise removal
  let scaleLockRowActive = false; // whether the scale-lock row is currently shown
  let currentScaleLockLabel = null; // exact text of the currently shown scale-lock row, for precise removal
  let flipChordRowActive = false; // whether the "Flip (Pending)" row is currently shown

  // Arms/clears the "B,_" flip chord row; kept separate from the addRow/removeRow stack since it can start/end independently of any other row.
  function onFlipChordArmed() {
    if (flipChordRowActive) return;
    addRow('Flip (Pending)');
    flipChordRowActive = true;
  }

  function onFlipChordCleared() {
    if (!flipChordRowActive) return;
    removeRowByText('Flip (Pending)');
    flipChordRowActive = false;
  }

  // Shows/hides the persistent "Force Build" row; independent of the addRow/removeRow LIFO stack, like the flip-chord row.
  let forceBuildRowActive = false;

  function onForceBuildEnabled() {
    if (forceBuildRowActive) return;
    addRow('Force Build');
    forceBuildRowActive = true;
  }

  function onForceBuildDisabled() {
    if (!forceBuildRowActive) return;
    removeRowByText('Force Build');
    forceBuildRowActive = false;
  }

  // Shows/hides the persistent "Vertex Snap"/"Centre Snap"/"Vertex-Edge Snap" row (","), same independent-of-the-stack mechanism as Force Build.
  let snapModeRowActive = false;
  let currentSnapModeLabel = null;

  function onSnapModeChanged(e) {
    if (snapModeRowActive) {
      removeRowByText(currentSnapModeLabel);
      snapModeRowActive = false;
      currentSnapModeLabel = null;
    }
    var label = e.detail.mode === 'vertex' ? 'Vertex Snap' : e.detail.mode === 'centre' ? 'Centre Snap' : e.detail.mode === 'vertex-edge' ? 'Vertex-Edge Snap' : null;
    if (label) {
      addRow(label);
      currentSnapModeLabel = label;
      snapModeRowActive = true;
    }
  }

  // Shows/hides the persistent "3D Arrow Keys" row (Tab), same independent-of-the-stack mechanism as Force Build
  let arrowMode3dRowActive = false;

  function onArrowMode3dChanged(e) {
    if (e.detail.is3d && !arrowMode3dRowActive) addRow('3D Arrow Keys');
    else if (!e.detail.is3d && arrowMode3dRowActive) removeRowByText('3D Arrow Keys');
    arrowMode3dRowActive = e.detail.is3d;
  }

  // Shows/hides/refreshes the scale-lock row based on current mode + multiselect transform state
  function updateScaleLockRow() {
    if (scaleLockRowActive) {
      removeRowByText(currentScaleLockLabel);
      currentScaleLockLabel = null;
      scaleLockRowActive = false;
    }
    var mode = app.levelEditor.getScaleMode();
    if (mode != null && selectedMode.value === 'scale') {
      currentScaleLockLabel = SCALE_LOCK_LABELS[mode];
      addRow(currentScaleLockLabel);
      scaleLockRowActive = true;
    }
  }

  function onLevelEditorActionStarted(e) {
    updateScaleLockRow(); // Single-block scale lock is off during actions
    if (e.detail.name === 'select-block-type') blockTypePickerVisible.value = true;
    // "P" chain reuses the 'multiselect' action name/staging (purpose 'chain') - show "Chain" instead of "Multiselect".
    const label = (e.detail.name === 'multiselect' && e.detail.purpose === 'chain') ? 'Chain' : EXCLUSIVE_ACTION_LABELS[e.detail.name];
    if (label) {
      addRow(label);
      currentActionLabel = label;
    }
  }

  function onLevelEditorActionEnded(e) {
    if (e.detail.name === 'select-block-type') {
      blockTypePickerVisible.value = false;
      hoveredBlockType.value = null;
      pickerCursor = null;
    }
    if (!EXCLUSIVE_ACTION_LABELS[e.detail.name]) return updateScaleLockRow();
    if (scaleLockRowActive) {
      removeRowByText(currentScaleLockLabel);
      currentScaleLockLabel = null;
      scaleLockRowActive = false;
    }
    if (stageRowActive) {
      removeRowByText(currentStageLabel);
      currentStageLabel = null;
      stageRowActive = false;
    }
    // levelEditorActionEnded's detail carries only `name` (not `purpose`), so use the label tracked at start time rather than recomputing it.
    if (currentActionLabel) {
      removeRowByText(currentActionLabel);
      currentActionLabel = null;
    }
    updateScaleLockRow(); // Back to the single-block scale lock
  }

  // Switching between a level and a saved group: the next play starts a fresh run
  function onSavedGroupEditingChanged(e) {
    pausedCameraRoll = null;
    if (e.detail) addRow(SAVED_GROUP_EDITING_LABEL);
    else removeRowByText(SAVED_GROUP_EDITING_LABEL);
  }

  // Mouse hover on a picker tile: updates the highlight and drives the live type-preview in LevelEditor.js.
  function hoverBlockType(type) {
    hoveredBlockType.value = type;
    if (type != null) app.levelEditor.hoverBlockType(type);
    else app.levelEditor.clearHoveredBlockType();
  }

  // Arrow keys: move the block picker's cursor while it's open, otherwise edit with the active gizmo
  function arrowPressed(dirX, dirY) {
    if (app.levelEditor.exclusiveAction?.name === 'select-block-type') movePickerCursor(dirX, dirY);
    else app.levelEditor.nudgeSelection(dirX, dirY);
  }

  // The first press highlights row 2, column 2 (Resize), later presses move from the highlighted tile, clamped to the 4x4 grid
  let pickerCursor = null; // Grid index the arrows are on, kept for empty tiles which have no type to look up

  function movePickerCursor(dirX, dirY) {
    var hovered = BLOCK_TYPE_GRID.findIndex(entry => entry != null && entry.type == hoveredBlockType.value);
    var index = hovered !== -1 ? hovered : pickerCursor; // The mouse may have moved the highlight since
    if (index == null) index = 5;
    else {
      var column = Math.max(0, Math.min(3, index % 4 + dirX));
      var row = Math.max(0, Math.min(3, Math.floor(index / 4) - dirY)); // Up is the previous row
      index = row * 4 + column;
    }
    pickerCursor = index;
    var entry = BLOCK_TYPE_GRID[index];
    hoverBlockType(entry ? entry.type : null); // Empty tiles mean no change
  }

  // ESC/overlay-click close: revert the live preview and end the submode without saving history, same as the "V" cancel action.
  function closeBlockTypePicker() {
    app.levelEditor.cancelSelectBlockTypeMode();
  }

  function onLevelEditorActionStageChanged(e) {
    const stageLabel = EXCLUSIVE_ACTION_STAGE_LABELS[e.detail.name]?.[e.detail.stage];
    if (!stageLabel) return;
    if (scaleLockRowActive) {
      removeRowByText(currentScaleLockLabel);
      currentScaleLockLabel = null;
      scaleLockRowActive = false;
    }
    if (stageRowActive) removeRowByText(currentStageLabel);
    addRow(stageLabel);
    currentStageLabel = stageLabel;
    stageRowActive = true;
    updateScaleLockRow();
  }

  function addRow(text) {
    if (typeof text !== 'string' || text.length === 0) {
      console.error('addRow: text must be a non-empty string');
      return;
    }
    if (!textOverlay.value) {
      console.error('addRow: text overlay is not mounted');
      return;
    }

    textOverlayRows.push(text);
    textOverlay.value.textContent = textOverlayRows.join('\n');
  }

  function removeRow() {
    if (textOverlayRows.length === 0) {
      console.error('removeRow: no rows to remove');
      return;
    }
    if (!textOverlay.value) {
      console.error('removeRow: text overlay is not mounted');
      return;
    }

    textOverlayRows.pop();
    textOverlay.value.textContent = textOverlayRows.join('\n');
  }

  // Removes a specific row by its text instead of only the last one, so it can be cleared independently of the stack.
  function removeRowByText(text) {
    const index = textOverlayRows.lastIndexOf(text);
    if (index === -1 || !textOverlay.value) return;
    textOverlayRows.splice(index, 1);
    textOverlay.value.textContent = textOverlayRows.join('\n');
  }

  function addEventListeners() {
    window.addEventListener('exitLevel', resetBackground);
    window.addEventListener('setSelectedObject', setSelectedObject);
    window.addEventListener('objectChange', updateCoordinatesFromEvent);
    window.addEventListener('selectObjectType', selectObjectType);
    window.addEventListener('setTransformMode', setTransformMode);
    window.addEventListener('popupOpened', popupOpened);
    window.addEventListener('popupClosed', popupClosed);
    window.addEventListener('popupClosing', popupClosing);
    window.addEventListener('pointerdown', pointerdown);
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('beforeSettingsOpened', settingsOpened);
    window.addEventListener('beforeSettingsClosed', settingsClosing);
    window.addEventListener('settingsClosed', settingsClosed);
    window.addEventListener('levelEditorActionStarted', onLevelEditorActionStarted);
    window.addEventListener('levelEditorActionEnded', onLevelEditorActionEnded);
    window.addEventListener('levelEditorActionStageChanged', onLevelEditorActionStageChanged);
    window.addEventListener('flipChordArmed', onFlipChordArmed);
    window.addEventListener('flipChordCleared', onFlipChordCleared);
    window.addEventListener('themeSelected', onThemeSelected);
    window.addEventListener('forceBuildEnabled', onForceBuildEnabled);
    window.addEventListener('forceBuildDisabled', onForceBuildDisabled);
    window.addEventListener('snapModeChanged', onSnapModeChanged);
    window.addEventListener('arrowMode3dChanged', onArrowMode3dChanged);
    window.addEventListener('hardExitLevelEditor', hardExit);
    window.addEventListener('savedGroupEditingChanged', onSavedGroupEditingChanged);
  }

  function removeEventListeners() {
    window.removeEventListener('exitLevel', resetBackground);
    window.removeEventListener('setSelectedObject', setSelectedObject);
    window.removeEventListener('objectChange', updateCoordinatesFromEvent);
    window.removeEventListener('selectObjectType', selectObjectType);
    window.removeEventListener('setTransformMode', setTransformMode);
    window.removeEventListener('popupOpened', popupOpened);
    window.removeEventListener('popupClosed', popupClosed);
    window.removeEventListener('pointerdown', pointerdown);
    window.removeEventListener('keydown', keydown);
    window.removeEventListener('keyup', keyup);
    window.removeEventListener('beforeSettingsOpened', settingsOpened);
    window.removeEventListener('beforeSettingsClosed', settingsClosing);
    window.removeEventListener('settingsClosed', settingsClosed);
    window.removeEventListener('levelEditorActionStarted', onLevelEditorActionStarted);
    window.removeEventListener('levelEditorActionEnded', onLevelEditorActionEnded);
    window.removeEventListener('levelEditorActionStageChanged', onLevelEditorActionStageChanged);
    window.removeEventListener('flipChordArmed', onFlipChordArmed);
    window.removeEventListener('flipChordCleared', onFlipChordCleared);
    window.removeEventListener('themeSelected', onThemeSelected);
    window.removeEventListener('forceBuildEnabled', onForceBuildEnabled);
    window.removeEventListener('forceBuildDisabled', onForceBuildDisabled);
    window.removeEventListener('snapModeChanged', onSnapModeChanged);
    window.removeEventListener('arrowMode3dChanged', onArrowMode3dChanged);
    window.removeEventListener('hardExitLevelEditor', hardExit);
    window.removeEventListener('savedGroupEditingChanged', onSavedGroupEditingChanged);
  }

  function popupOpened() {
    isClosed.value = false;
    isInputEnabled.value = false;
    app.levelEditor.resolveEditorState('popupOpened');
  }
  
  function popupClosed() {
    isClosed.value = true;
    isClosing.value = false;
    app.levelEditor.resolveEditorState('popupClosed');
  }

  function popupClosing() {
    isClosing.value = true;
    setTimeout(function() {
      isInputEnabled.value = true;
    }, 50);
  }

  function setDrawMode(mode) {
    drawMode.value = mode;
    app.mouse.setMode(mode);
  }

  function exitLevel() {
    app.levelEditor.exitLevel();
  }

  function saveLevel() {
    app.levelEditor.saveLevel();
  }

  // Polls every 10s (not a derived setInterval delay) so changing the slider mid-session takes effect immediately.
  let autosaveInterval = null;
  let lastAutosaveTime = 0;

  function checkAutosave() {
    if (app.play == true) return; // Matches Ctrl+S, which is paused-only.
    var minutes = app.storage.getSettings().levelEditor.autosave;
    if (!minutes || minutes <= 0) return;
    if (Date.now() - lastAutosaveTime >= minutes * 60000) {
      lastAutosaveTime = Date.now();
      saveLevel();
    }
  }

  function saveThumbnail() {
    // A running playtest leaves through the full transition, or isPlaytesting would stay set and gate every editor action
    if (app.play == true) pauseLevel();
    else app.pauseLevel();
    app.storage.screenshot({ width: 1280, height: 720, save: true });
  }

  function selectTheme(name) {
    // Deselect before recoloring level children
    rewind();
    app.level.deselectLevel();
    app.levelEditor.controlsTransform.detach();
    app.levelEditor.controlsPutty.detach();

    // Capture the old theme's default color first, so only blocks still matching it recolor
    const oldTheme = app.level.getTheme(app.level.theme);

    // Store current theme settings
    const theme = app.level.getTheme(name);
    selectedTheme.value = name;
    app.background.setTheme(theme.model);
    app.level.entityFactory.color = theme.color;
    if (app.level.defaultBlockColor) app.level.entityFactory.color = app.level.defaultBlockColor;
    app.level.theme = name;

    // Recolor in place, only children still matching the old theme's default (manually-set colors are preserved), rebuilding the level is very slow on big levels
    if (oldTheme) app.level.children.forEach(child => {
      if (child.color && child.color === oldTheme.color) child.setColors(theme.color);
    });
    app.levelHistory.save('Updated level theme');

    // Dispatch event
    window.dispatchEvent(new CustomEvent('themeSelected', { detail: theme }));
  }

  function undo() {
    app.levelEditor.undo();
  }

  function redo() {
    app.levelEditor.redo();
  }

  let pausedCameraRoll = null; // Camera roll of a paused playtest run, null when the next play starts fresh
  let pausedStaticVersion = null; // Level static version when the run was paused, to spot edits made meanwhile

  function rewind() {
    app.levelEditor.rewind();
    pausedCameraRoll = null; // Next play starts a fresh run
    pauseLevel(); // Recover editor controls with the camera on the reset player
  }

  function pauseLevel() {
    var wasCameraUnlocked = app.levelEditor.isCameraUnlocked(); // Its camera is already the editor's, so nothing is recovered below
    // Remember the gravity camera roll so resuming the run restores it
    if (app.play == true) {
      pausedCameraRoll = app.camera.rotation.z;
      pausedStaticVersion = app.level.staticVersion;
      app.levelEditor.runPaused();
    }
    objectTypeVisible.value = true;
    app.pauseLevel();
    app.levelEditor.setPlaytesting(false);
    app.level.deselectLevel();
    app.levelEditor.controlsOrbit.enabled = true;
    if (wasCameraUnlocked == false) {
      app.levelEditor.controlsOrbit.reset();
      app.levelEditor.controlsOrbit.target.copy(app.player.position);
      app.updateCamera();
    }
    app.background.visible = false;
    app.levelEditor.resolveEditorState('pauseLevel');
    window.dispatchEvent(new CustomEvent('setSelectedObject'));
  }
  
  // `options.cameraUnlocked`: "Play Without Camera Lock" keeps the editor camera and leaves the mouse on it (the play button passes its click event, which has no such field)
  function playCurrentLevel(options) {
    if (app.play == true) return; // Already playing: restarting the run is the rewind button's job
    var isResuming = pausedCameraRoll != null;
    var isCameraUnlocked = options?.cameraUnlocked === true;
    app.levelEditor.endMultiselectForPlaytest(); // While still paused, so its blocks keep their edits as one history entry
    app.levelEditor.setCameraUnlocked(isCameraUnlocked); // Before startLevel and the camera setup below, which read it
    app.levelEditor.runEnded(); // The run moves objects again
    app.levelEditor.setPlaytesting(true);
    objectTypeVisible.value = false;
    app.background.visible = true;
    app.level.deselectLevel();
    app.levelEditor.controlsOrbit.enabled = isCameraUnlocked; // Camera-unlocked play keeps the editor camera movable
    if (isCameraUnlocked == false) app.levelEditor.controlsOrbit.reset();
    app.levelEditor.controlsTransform.detach();
    app.levelEditor.controlsPutty.detach();
    window.dispatchEvent(new CustomEvent('setSelectedObject'));

    // Resuming a paused run continues where it left off, so skip the fresh-start setup
    if (isResuming) {
      if (isCameraUnlocked == false) app.camera.rotation.z = pausedCameraRoll; // The kept editor camera isn't rolled
      pausedCameraRoll = null;
      if (app.level.staticVersion !== pausedStaticVersion) app.physicsGrid.refresh(); // Blocks were edited while paused
    }
    else {
      // Playtest at the temporary "Set as start position" override if one is set (session-only, never saved - see the checkpoint panel button below)
      app.levelEditor.applyTempSpawn();
      app.player.cancelRestart(); // same cleanup App.playLevel()/Level.retryLevel() do - this is a 3rd "start playing" entry point they don't cover
      // Deterministic mode only: App.playLevel()/Level.retryLevel() reset gravity to default too - a gravity
      // block's trigger otherwise carries over across pause/play. Non-deterministic mode never reset gravity
      // here before, so this stays opt-in to avoid changing existing (non-deterministic) editor behavior.
      if (app.storage.getSettings().invalidatingSettings.deterministic === true) {
        app.player.resetDeterministicPhysics();
        app.updateGravity();
      }
    }
    app.startLevel();
    app.levelEditor.resolveEditorState('playCurrentLevel');
  }

  function resetBackground() {
    objectTypeVisible.value = true;
  }

  function selectObjectType(e) {
    objectType.value = e.detail.type;
    app.levelEditor.selectObjectType(e.detail.type, e.detail.checkNull, e.detail.saveHistory);
  }

  function setSelectedObject(e) {
    if (e.detail) updateCoordinates(e.detail.position);
    selectedObject.value = e.detail;
    propertyRevision.value++; // Same object after an edit doesn't retrigger the ref
  }

  function toggleSelectedObjectStaticState() {
    app.levelEditor.toggleSelectedObjectStaticState();
  }

  // Checkpoint property panel button: session-only playtest spawn override (see playCurrentLevel above).
  function setTempSpawnFromCheckpoint() {
    app.levelEditor.setTempSpawnFromCheckpoint(selectedObject.value);
  }

  function setTransformMode(e) {
    selectedMode.value = e.detail;
    app.levelEditor.setMode(e.detail);
    updateScaleLockRow();
  }

  function updateCoordinatesFromEvent(e) {
    const position = e.detail.position;
    updateCoordinates(position);
    propertyRevision.value++;
  }

  function updateCoordinatesFromMouse(e) {
    const position = app.mouse.getPosition(e);
    position.x = app.mouse.snapToValue(position.x, app.mouse.snap);
    position.y = app.mouse.snapToValue(position.y, app.mouse.snap);
    position.z = app.mouse.snapToValue(position.z, app.mouse.snap);
    updateCoordinates(position);
  }

  function updateCoordinates(position) {
    coordinates.value = `${ position.x }, ${ position.y }, ${ position.z }`;
  }

  function updatePositionFromEvent(e) {
    const points = e.target.value.split(',').map(point => point = parseFloat(point) || 0);
    const position = { x: points[0] || 0, y: points[1] || 0, z: points[2] || 0 };
    if (selectedObject.value) {
      selectedObject.value.setPosition(position);
      app.levelEditor.updateSelectedObject();
      app.levelHistory.save('Updated object position');
    }
  }

  // "Current Z" textbox: new blocks spawn here, and "0" resets the selection here (level-editor only, no effect on gameplay).
  function updateCurrentZFromEvent(e) {
    const value = parseInt(e.target.value) || 0;
    currentZ.value = value;
    app.levelEditor.setCurrentZ(value);
  }

  function updateFriction(e) {
    selectedObject.value.setFriction(e.target.value);
    frictionPreview.value = null;
    propertyRevision.value++;
    app.levelHistory.save('Updated object properties');
  }

  const propertyRevision = ref(0); // Bumped after property edits, which bypass selectedObject's reactivity
  const frictionPreview = ref(null); // Friction slider value while dragging, before it's applied
  const controlFrictionPreview = ref(null); // Platformer Friction slider value while dragging, before it's applied

  // Blocks a property edit applies to (a multiselect group's children instead of its selection box)
  function getPropertyTargets(property) {
    propertyRevision.value;
    return app.levelEditor.getPropertyTargets(toRaw(selectedObject.value)).filter(obj => isPropertyEnabled(obj.getClass(), property));
  }

  // Block whose value the panel shows for a property
  function getPropertySource(property) {
    return getPropertyTargets(property)[0];
  }

  function isGroupDeathBlock() {
    const targets = getPropertyTargets('deathBlock');
    return targets.length > 0 && targets.every(obj => obj.getDeathBlock());
  }

  // Saves a property edit, except during a group transform, which folds it into its own entry on confirm
  function savePropertyEdit(description) {
    propertyRevision.value++;
    app.levelEditor.updateRender();
    if (app.levelEditor.isMultiselectTransform() == false) app.levelHistory.save(description);
  }

  function updateColor(e) {
    getPropertyTargets('color').forEach(obj => obj.setColors(e.target.value));
    savePropertyEdit('Updated object properties');
  }

  function updateOpacity(e) {
    getPropertyTargets('opacity').forEach(obj => obj.setOpacity(e.target.value));
    savePropertyEdit('Updated object opacity');
  }

  function toggleDeathBlock() {
    const isDeathBlock = !isGroupDeathBlock();
    getPropertyTargets('deathBlock').forEach(obj => obj.setDeathBlock(isDeathBlock));
    savePropertyEdit('Updated death block');
  }

  function isGroupIntangible() {
    const targets = getPropertyTargets('intangible');
    return targets.length > 0 && targets.every(obj => obj.getIntangible());
  }

  // Intangible button, popup row and K: toggles the selection (or a multiselect group) together
  function toggleIntangible() {
    const targets = getPropertyTargets('intangible');
    if (targets.length === 0) return;
    const isIntangible = !isGroupIntangible();
    targets.forEach(obj => app.levelEditor.setObjectIntangible(obj, isIntangible));
    savePropertyEdit('Updated intangibility');
  }

  // Level Properties popup: sets the level's persisted default new-block color and refreshes the live runtime cache
  function updateDefaultColor(e) {
    app.level.defaultBlockColor = e.target.value;
    app.level.entityFactory.color = e.target.value;
    defaultColor.value = e.target.value;
    app.levelHistory.save('Updated default block color');
  }

  // Level Properties popup: clears the default block color back to the current theme's color
  function clearDefaultColor() {
    app.level.defaultBlockColor = null;
    const theme = app.level.getTheme(app.level.theme);
    app.level.entityFactory.color = theme.color;
    defaultColor.value = theme.color;
    app.levelHistory.save('Cleared default block color');
  }

  // Level Properties popup: sets the level's zoom
  function updateZoom(e) {
    const value = parseInt(e.target.value) || 180;
    zoomValue.value = value;
    app.level.zoom = value;
    app.levelHistory.save('Updated zoom');
  }

  // Level Properties popup: clears zoom back to the default (180)
  function clearZoom() {
    app.level.zoom = undefined;
    zoomValue.value = 180;
    app.levelHistory.save('Cleared zoom');
  }

  // Level Properties popup: toggles whether manual checkpoint respawn (C key/button) is disabled
  function updateDisableManualCheckpointRespawn(e) {
    app.level.disableManualCheckpointRespawn = e.target.checked;
    disableManualCheckpointRespawnValue.value = e.target.checked;
    app.levelHistory.save('Updated manual checkpoint respawn setting');
  }

  // Level Properties popup: clears manual checkpoint respawn back to the default (false, i.e. enabled)
  function clearDisableManualCheckpointRespawn() {
    app.level.disableManualCheckpointRespawn = false;
    disableManualCheckpointRespawnValue.value = false;
    app.levelHistory.save('Cleared manual checkpoint respawn setting');
  }

  // Level Properties popup: updates the level's overlay text (rendered via innerHTML, HTML tags allowed intentionally)
  function updateLevelUIText(e) {
    const text = e.target.value;
    app.level.levelUIText = text;
    levelUITextValue.value = text;
    if (app.levelUIText) app.levelUIText.innerHTML = sanitizeLevelHtml(text); // Same cleaning as when the level loads
    app.levelHistory.save('Updated level UI text');
  }

  // Level Properties popup: clears the level's overlay text
  function clearLevelUIText() {
    app.level.levelUIText = '';
    levelUITextValue.value = '';
    if (app.levelUIText) app.levelUIText.innerHTML = '';
    app.levelHistory.save('Cleared level UI text');
  }

  // Level Properties popup: sets the level's author, which overrides the level pack's author
  function updateAuthor(e) {
    app.level.author = e.target.value;
    authorValue.value = e.target.value;
    app.levelHistory.save('Updated author');
  }

  // Level Properties popup: clears the author so the level pack's author is used again
  function clearAuthor() {
    app.level.author = '';
    authorValue.value = '';
    app.levelHistory.save('Cleared author');
  }

  // Level Properties popup: sets the level's 3D physics mode and rebuilds which blocks collide
  function updatePhysics3d(e) {
    app.level.physics3d = e.target.value;
    physics3dValue.value = e.target.value;
    app.physicsLayers.sync(true);
    app.levelHistory.save('Updated 3D physics');
  }

  // Level Properties popup: clears the 3D physics mode back to the default (2D physics)
  function clearPhysics3d() {
    app.level.physics3d = '2d';
    physics3dValue.value = '2d';
    app.physicsLayers.sync(true);
    app.levelHistory.save('Cleared 3D physics');
  }

  // Level Properties popup: sets the level's gravity strength multiplier
  function updateGravity(e) {
    const value = parseFloat(e.target.value);
    gravityValue.value = value;
    app.level.setGravity(value);
    app.levelHistory.save('Updated gravity', 'level-gravity'); // One undo step per slider drag
  }

  // Level Properties popup: clears gravity back to the default (1)
  function clearGravity() {
    gravityValue.value = 1;
    app.level.setGravity(1);
    app.levelHistory.save('Cleared gravity');
  }

  // Whether the selection is a multiselection, which edits through the gizmo instead
  function isGroupSelection() {
    return toRaw(selectedObject.value)?.isMultiselection === true;
  }

  // Block Properties popup: opens the property list for the selected block
  function openBlockPropertiesPopup() {
    blockPropertiesPopupVisible.value = true;
  }

  // Block Properties popup: the selected block's position, rotation (degrees) or scale on one axis
  function getTransformValue(property, axis) {
    propertyRevision.value;
    var value = toRaw(selectedObject.value)[property][axis];
    if (property === 'rotation') value = value * 180 / Math.PI;
    return Math.round(value * 10000) / 10000;
  }

  // Block Properties popup: applies a typed axis value, an invalid number puts the current value back
  function updateTransform(property, axis, e) {
    var value = parseFloat(e.target.value);
    if (!Number.isFinite(value) || (property === 'scale' && value <= 0)) {
      e.target.value = getTransformValue(property, axis);
      return;
    }
    if (property === 'rotation') value = value * Math.PI / 180;
    app.levelEditor.setObjectTransform(toRaw(selectedObject.value), property, axis, value);
  }

  // Block Properties popup: applies the selected Gravity block's gravity strength
  function updateGravityStrength(e) {
    toRaw(selectedObject.value).setGravityStrength(e.target.value);
    savePropertyEdit('Updated gravity strength');
  }

  // Left bar slider: the selected Control block's Platformer Friction, rounded for display
  function getControlFrictionValue() {
    propertyRevision.value;
    var value = controlFrictionPreview.value != null ? controlFrictionPreview.value : toRaw(selectedObject.value).getControlFriction();
    return Math.round(value * 100) / 100;
  }

  // Applies the selected Control block's Platformer Friction (left bar slider and Block Properties popup)
  function updateControlFriction(e) {
    toRaw(selectedObject.value).setControlFriction(e.target.value);
    controlFrictionPreview.value = null;
    savePropertyEdit('Updated platformer friction');
  }

  // Block Properties popup: applies the selected Direction block's Speed Cap
  function updateSpeedCap(e) {
    toRaw(selectedObject.value).setSpeedCap(e.target.value);
    savePropertyEdit('Updated speed cap');
  }

  // Block Properties popup: applies the selected Direction block's Force Multiplier
  function updateForceMultiplier(e) {
    toRaw(selectedObject.value).setForceMultiplier(e.target.value);
    savePropertyEdit('Updated force multiplier');
  }

  // Block Properties popup: the selected block's friction, rounded for display
  function getFrictionValue() {
    propertyRevision.value;
    var value = frictionPreview.value != null ? frictionPreview.value : toRaw(selectedObject.value).getFriction();
    return Math.round(value * 100) / 100;
  }

  // Block Properties popup: the selected block's exact value from a getter like 'getFriction', for its textbox
  // `source`: the block to read instead of the selection itself, for properties a multiselection delegates to its blocks
  function getExactValue(getter, source = null) {
    propertyRevision.value;
    return toRaw(source != null ? source : selectedObject.value)[getter]();
  }

  // Block Properties popup textboxes: any real number goes to `apply`, an invalid one puts the current value back
  function applyTypedNumber(e, getter, apply, source = null) {
    var text = e.target.value.trim();
    var value = Number(text);
    if (text === '' || !Number.isFinite(value)) {
      e.target.value = getExactValue(getter, source);
      return;
    }
    e.target.value = value; // Normalised, since the setters parse with parseFloat
    apply(e);
  }

  // Reset block properties popup: toggles a single reset flag for the selected reset block
  function updateResetConfig(key, e) {
    selectedObject.value.setResetConfig({ [key]: e.target.checked });
    app.levelHistory.save('Updated reset block properties');
  }

  // Level Properties popup: clears theme back to the default ('classic')
  function clearTheme() {
    app.level.theme = undefined;
    selectedTheme.value = 'classic';
    app.levelHistory.save('Cleared theme');
  }

  // Keeps the default-color swatch synced when a theme switch changes the effective default
  function onThemeSelected(e) {
    defaultColor.value = app.level.defaultBlockColor || e.detail.color;
  }

  function changeText() {
    // Dispatch new popup from event
    window.dispatchEvent(new CustomEvent('openPopup', {
      detail: {
        class: 'editor',
        text: 'Edit',
        inputs: [
          { value: app.selectedObject.text, type: 'text', class: 'small-text', callback: updateText },
          { value: 'Cancel', type: 'button' },
          { value: 'Close', type: 'button' }
        ]
      }
    }));
  }

  // "]" popup: type an exact camera X/Y; each input applies immediately on change, no confirm step needed.
  function openSetCameraPositionPopup() {
    window.dispatchEvent(new CustomEvent('openPopup', {
      detail: {
        class: 'editor',
        text: 'Set Camera Position',
        inputs: [
          { label: 'X', type: 'text', class: 'half-width', value: Math.round(app.camera.position.x), callback: (e) => app.levelEditor.setCameraX(e.target.value) },
          { label: 'Y', type: 'text', class: 'half-width', value: Math.round(app.camera.position.y), callback: (e) => app.levelEditor.setCameraY(e.target.value) },
          { value: 'Close', type: 'button' }
        ]
      }
    }));
  }

  // "Set Editor Snap" palette popup: OK (or Enter) applies the typed snap (0 is free placement), Cancel keeps the current one
  function openSetSnapPopup() {
    var snap = app.storage.readSettings().levelEditor.snap;
    window.dispatchEvent(new CustomEvent('openPopup', {
      detail: {
        class: 'editor',
        text: 'Set Editor Snap',
        inputs: [
          { label: 'Snap', type: 'text', class: 'half-width', value: snap, autofocus: true, callback: (e) => snap = e.target.value },
          { value: 'Cancel', type: 'button', cancel: true },
          { value: 'OK', type: 'button', confirm: true, callback: () => {
            var value = parseFloat(snap);
            if (Number.isFinite(value) && value >= 0) {
              var settings = app.storage.getSettings();
              settings.levelEditor.snap = value;
              app.updateSettings(settings);
            }
            window.dispatchEvent(new CustomEvent('closePopup'));
          }}
        ]
      }
    }));
  }

  function duplicateSelectedObject() {
    app.levelEditor.duplicateSelectedObject(app.levelEditor.duplicateOffset);
    setSelectedObject({ detail: app.selectedObject });
    window.dispatchEvent(new CustomEvent('setSelectedObject', { detail: app.selectedObject }));
  }

  function deleteSelectedObject() {
    app.levelEditor.deleteSelectedObject();
  }

  function updateText(e) {
    app.selectedObject.setText(e.target.value);
    app.levelHistory.save('Updated tip');
  }

  function pointerdown(e) {
    // Make sure popup is closed
    if (isClosed.value == true || isClosing.value === true) {
      // Enable input immediately
      isInputEnabled.value = true;
    }
  }

  function settingsOpened() {
    isSettingsOpen.value = true;
    app.levelEditor.clearKeys(); // Its keys stop reaching the editor, so none of them may stay "held"

    // Freeze a running playtest while settings is open, same as campaign
    isPausedBySettings = app.play == true;
    if (isPausedBySettings) app.pauseLevel();
  }

  // Theme preset change: leave a playtest for edit mode (closing settings must not resume it), then exit to the main menu keeping the checkpoint
  function hardExit() {
    if (isPausedBySettings || app.play == true) pauseLevel();
    isPausedBySettings = false;
    app.levelEditor.exitLevel('home', true);
  }

  function settingsClosing() {
    if (isPausedBySettings) app.resumeLevel();
    isPausedBySettings = false;
  }

  // Cleared after the close finishes so the key that closed settings (Escape/E) isn't also handled here
  function settingsClosed() {
    isSettingsOpen.value = false;
    app.levelEditor.resolveEditorState('settingsClosed');
  }

  function keydown(e) {
    // Track key state for editor transforms (Shift-duplicate) and putty lock.
    app.levelEditor.keys[e.code] = true;
    if (keybinds.matchesCode(e, 'editorShiftModifier')) app.levelEditor.controlsPutty.lockRotation = true;
    if (isSettingsOpen.value == true) return;
    if (commandPaletteVisible.value == true) return; // The palette handles its own keys
    if (savedGroupsVisible.value == true) return;
    if (layersVisible.value == true) return;

    // Ignore keyboard shortcuts when typing in an input field
    const targetTagName = e?.target?.tagName;
    if (targetTagName === 'INPUT' || targetTagName === 'TEXTAREA') return;

    // Make sure popup is closed
    if (isClosed.value == true || isClosing.value === true) {
      // Hold to drag-move blocks directly (works while playing and editing)
      if (keybinds.matchesCode(e, 'editorDragMove')) app.levelEditor.enableDragMove();

      if (app.play == true) {
        // Exit Level also pauses here, since leaving a playtest returns to the editor
        gameplayKeydown(e, { pause: pauseLevel, exit: e => { e.preventDefault(); pauseLevel(); }, isInputEnabled });
      }
      else {
        var action = null;
        var isFlipCancelled = false;

        // A pending flip takes the next key: a flip key picks the plane, any other key lapses it and is handled normally
        if (app.levelEditor.chordPending !== null) {
          action = keybinds.findMatch(e, EDITOR_CHORD_ACTIONS);
          app.levelEditor.clearFlipChord();
          isFlipCancelled = action == null && keybinds.findMatch(e, EDITOR_KEYDOWN_ACTIONS) === 'editorCancel'; // Cancel only lapses the flip
        }
        if (action == null && isFlipCancelled == false) action = keybinds.findMatch(e, EDITOR_KEYDOWN_ACTIONS);

        if (action != null && (e.repeat !== true || NO_REPEAT_ACTIONS.includes(action) == false)) {
          e.preventDefault(); // Ex: Ctrl+S saving the page, or the palette key being typed into its search
          EDITOR_ACTIONS[action]();
        }
      }
    }

    app.levelEditor.updateRender();
  }

  function keyup(e) {
    // Clear key state and release the editor's Shift-driven modes.
    app.levelEditor.keys[e.code] = false;
    if (keybinds.matchesCode(e, 'editorShiftModifier')) app.levelEditor.controlsPutty.lockRotation = false;
    if (keybinds.matchesCode(e, 'editorDragMove')) app.levelEditor.disableDragMove();

    // Ends a snap 0 arrow key glide
    if (keybinds.matchesCode(e, 'editorNudgeLeft')) app.levelEditor.releaseNudge(-1, 0);
    if (keybinds.matchesCode(e, 'editorNudgeRight')) app.levelEditor.releaseNudge(1, 0);
    if (keybinds.matchesCode(e, 'editorNudgeUp')) app.levelEditor.releaseNudge(0, 1);
    if (keybinds.matchesCode(e, 'editorNudgeDown')) app.levelEditor.releaseNudge(0, -1);

    // Ends held camera keys; letting go of a modifier stops them all, since the arrow alone means something else
    CAMERA_KEY_RELEASES.forEach(([id, kind, x, y]) => { if (keybinds.matchesCode(e, id)) app.levelEditor.releaseCameraKey(kind, x, y); });
    if (/^(Shift|Control|Alt|Meta)(Left|Right)$/.test(e.code)) app.levelEditor.stopCameraKeys();

    // Releasing the picker key commits the block-type picker's currently hovered tile.
    if (keybinds.matchesCode(e, 'editorBlockTypePicker') && app.levelEditor.exclusiveAction?.name === 'select-block-type') {
      app.levelEditor.exitSelectBlockTypeMode();
    }

    // Stop player movement (during play).
    gameplayKeyup(e);

    app.levelEditor.updateRender();
  }

  onMounted(function() {
    // Run function after being mounted (visible)
    app.canvas.classList.remove('hidden');
    addEventListeners();
    lastAutosaveTime = Date.now();
    autosaveInterval = setInterval(checkAutosave, 10000);
    onArrowMode3dChanged({ detail: { is3d: app.levelEditor.arrowMode3d } }); // Tab's state outlives the page
    onSnapModeChanged({ detail: { mode: app.levelEditor.snapMode } }); // "," outlives the page too, so the row must announce it on mount
    if (app.levelEditor.forceBuildEnabled) onForceBuildEnabled(); // Same for "N"'s state

    // Dispatch ready event to listeners
    window.dispatchEvent(new CustomEvent('pageMounted', { detail: 'level-editor' }));
  })

  onUnmounted(function() {
    // Run function after being unmounted (removed);
    app.canvas.classList.add('hidden');
    app.levelEditor.clearKeys(); // The page's keyup listeners are going, so held keys can't be released later
    removeEventListeners();
    clearInterval(autosaveInterval);
    app.savedGroups.forgetEditing();
  });
</script>

<template>
  <div class="level-editor">
    <div class="row top">
      <div class="col options-level">
        <a class="item" :class="{ selected: drawMode == 'draw' }" @click="setDrawMode('draw')" action="draw" title="Draw cubes"><ThemedIcon src="./svg/pencil.svg" /></a>
        <a class="item" :class="{ selected: drawMode == 'erase' }" @click="setDrawMode('erase')" action="erase" title="Erase cubes"><ThemedIcon src="./svg/eraser.svg" /></a>
        <a class="item" @click="exitLevel" title="Exit level editor (ESC)"><ThemedIcon src="./svg/home.svg" /></a>
        <a class="item" @click="saveLevel" title="Save level (Ctrl + S)"><ThemedIcon src="./svg/save.svg" /></a>
        <a class="item" @click="saveThumbnail" title="Save Screenshot"><ThemedIcon src="./svg/eye.svg" /></a>
        <a class="item" @click="undo" title="Undo edit (Ctrl + Z)"><ThemedIcon src="./svg/undo.svg" /></a>
        <a class="item" @click="redo" title="Redo edit (Ctrl + Shift + Z)"><ThemedIcon src="./svg/redo.svg" /></a>
        <a class="item" @click="rewind" title="Restart level"><ThemedIcon src="./svg/rewind.svg" /></a>
        <a class="item" @click="pauseLevel" title="Pause level"><ThemedIcon src="./svg/pause.svg" /></a>
        <a class="item" @click="playCurrentLevel" title="Play level"><ThemedIcon src="./svg/play.svg" /></a>
        <a class="item auto" title="Play level" v-if="selectedObject">
          <input class="coordinates"
            v-model="coordinates"
            v-on:keyup.enter="$event.target.blur()"
            @change="updatePositionFromEvent($event)"
          >
        </a>
        <a class="item auto" title="Current Z (new blocks spawn here; &quot;0&quot; resets selection here)">
          <input class="current-z"
            v-model="currentZ"
            v-on:keyup.enter="$event.target.blur()"
            @change="updateCurrentZFromEvent($event)"
          >
        </a>
        <a class="item last" :class="{ selected: levelPropertiesPopupVisible == true }" @click="levelPropertiesPopupVisible = !levelPropertiesPopupVisible" title="Level Properties"><ThemedIcon src="./svg/control.svg" /></a>
        <ButtonSettings class="item" />
      </div>
      <div class="text-overlay" ref="textOverlay"></div>
    </div>
    <div class="row left" v-if="drawMode == 'draw' && objectTypeVisible == true">
      <div class="col object-type">
        <a class="item" :class="{ selected: objectType == 'cube' }" @click="selectObjectType({ detail: { type: 'cube' }})" title="Basic cube"><ThemedIcon src="./svg/cube.svg" /></a>
        <a class="item" :class="{ selected: objectType == 'tip' }" @click="selectObjectType({ detail: { type: 'tip' }})" title="Tip cube"><ThemedIcon src="./svg/tip.svg" /></a>
        <a class="item" :class="{ selected: objectType == 'bounce' }" @click="selectObjectType({ detail: { type: 'bounce' }})" title="Bounce cube"><ThemedIcon src="./svg/bounce.svg" /></a>
        <a class="item" :class="{ selected: objectType == 'checkpoint' }" @click="selectObjectType({ detail: { type: 'checkpoint' }})" title="Checkpoint cube"><ThemedIcon src="./svg/checkpoint.svg" /></a>
        <a class="item" :class="{ selected: objectType == 'spike' }" @click="selectObjectType({ detail: { type: 'spike' }})" title="Spike cube"><ThemedIcon src="./svg/spike.svg" /></a>
        <a class="item" :class="{ selected: objectType == 'resize' }" @click="selectObjectType({ detail: { type: 'resize' }})" title="Resize cube"><ThemedIcon src="./svg/resize.svg" /></a>
        <a class="item" :class="{ selected: objectType == 'direction' }" @click="selectObjectType({ detail: { type: 'direction' }})" title="Direction cube"><ThemedIcon src="./svg/direction.svg" /></a>
        <a class="item" :class="{ selected: objectType == 'gravity' }" @click="selectObjectType({ detail: { type: 'gravity' }})" title="Gravity cube"><ThemedIcon src="./svg/gravity.svg" /></a>
        <a class="item" :class="{ selected: objectType == 'grapple' }" @click="selectObjectType({ detail: { type: 'grapple' }})" title="Grapple cube"><ThemedIcon src="./svg/grapple.svg" /></a>
        <a class="item" :class="{ selected: objectType == 'finish' }" @click="selectObjectType({ detail: { type: 'finish' }})" title="Finish cube"><ThemedIcon src="./svg/finish.svg" /></a>
        <a class="item" :class="{ selected: objectType == 'reset' }" @click="selectObjectType({ detail: { type: 'reset' }})" title="Reset cube"><ThemedIcon src="./svg/reset.svg" /></a>
        <a class="item" :class="{ selected: objectType == 'shrink' }" @click="selectObjectType({ detail: { type: 'shrink' }})" title="Shrink cube"><ThemedIcon src="./svg/shrink.svg" /></a>
        <a class="item" :class="{ selected: objectType == 'grow' }" @click="selectObjectType({ detail: { type: 'grow' }})" title="Grow cube"><ThemedIcon src="./svg/grow.svg" /></a>
        <a class="item" :class="{ selected: objectType == 'control' }" @click="selectObjectType({ detail: { type: 'control' }})" title="Control cube"><ThemedIcon src="./svg/control.svg" /></a>
        <a class="item" :class="{ selected: objectType == 'power' }" @click="selectObjectType({ detail: { type: 'power' }})" title="Power cube"><ThemedIcon src="./svg/power.svg" /></a>
        <a class="item" :class="{ selected: objectType == 'teleport' }" @click="selectObjectType({ detail: { type: 'teleport' }})" title="Teleport cube"><ThemedIcon src="./svg/teleport.svg" /></a>
      </div>
      <div class="col object-options" v-if="selectedObject != null">
        <div class="properties-section">
          <a
            v-if="isPropertyEnabled(selectedObject.getClass(), 'static')"
            class="item"
            :class="{ selected: selectedObject.isStatic() }"
            @click="toggleSelectedObjectStaticState"
            title="Pin"
          ><ThemedIcon src="./svg/pin.svg" /></a>
          <div v-if="getPropertySource('color')" class="item">
            <label title="Color">
              <input name="color" type="color" :value="getPropertySource('color').color" @change="updateColor($event)">
            </label>
          </div>
          <div
            v-if="isPropertyEnabled(selectedObject.getClass(), 'friction')"
            class="item"
            :class="{ disabled: selectedObject.isStatic() }"
          >
            <a action="friction" title="Friction"><ThemedIcon class="icon-medium" src="./svg/friction.svg" /></a>
            <div class="slider"><input name="friction" type="range" min="-1" max="2" step="0.1" :value="getFrictionValue()" @input="frictionPreview = parseFloat($event.target.value)" @change="updateFriction($event)"><span class="value">{{ getFrictionValue() }}</span></div>
          </div>
          <div v-if="isPropertyEnabled(selectedObject.getClass(), 'controlFriction')" class="item">
            <a action="controlFriction" title="Platformer Friction"><ThemedIcon class="icon-medium" src="./svg/friction.svg" /></a>
            <div class="slider"><input name="controlFriction" type="range" min="0" max="1" step="0.1" :value="getControlFrictionValue()" @input="controlFrictionPreview = parseFloat($event.target.value)" @change="updateControlFriction($event)"><span class="value">{{ getControlFrictionValue() }}</span></div>
          </div>
          <div v-if="getPropertySource('opacity')" class="item item-medium">
            <a action="opacity" title="Opacity"><ThemedIcon class="icon-medium" src="./svg/opacity.svg" /></a>
            <div class="slider"><input name="opacity" type="range" min="0" max="1" step="0.01" :value="getPropertySource('opacity').getOpacity()" @change="updateOpacity($event)"></div>
          </div>
          <a
            v-if="isPropertyEnabled(selectedObject.getClass(), 'text')"
            class="item"
            :class="{ disabled: selectedObject.textEnabled === false }"
            @click="changeText"
            title="Text"
          ><ThemedIcon src="./svg/type.svg" /></a>
          <a v-if="selectedObject.getClass() === 'checkpoint'" class="item" @click="setTempSpawnFromCheckpoint" title="Set as start position (temporary, for playtesting only)"><ThemedIcon src="./svg/play.svg" /></a>
          <a
            v-if="getPropertySource('deathBlock')"
            class="item item-medium"
            :class="{ selected: isGroupDeathBlock() }"
            @click="toggleDeathBlock"
            title="Death Block (instant kill on touch)"
          ><ThemedIcon class="icon-medium" src="./svg/skull.svg" /></a>
          <a
            v-if="getPropertySource('intangible')"
            class="item"
            :class="{ selected: isGroupIntangible() }"
            @click="toggleIntangible"
            title="Intangible (K)"
          ><ThemedIcon src="./svg/intangible.svg" /></a>
          <a v-if="!isGroupSelection()" class="item" @click="openBlockPropertiesPopup" title="Block Properties"><ThemedIcon src="./svg/gear.svg" /></a>
        </div>
        <div class="properties-separator"></div>
        <div class="operations-section">
          <a class="item" :class="{ selected: selectedMode == 'translate'}" @click="setTransformMode({ detail: 'translate' })" title="Move (T or G)"><ThemedIcon src="./svg/move.svg" /></a>
          <a class="item" :class="{ selected: selectedMode == 'scale'}" @click="setTransformMode({ detail: 'scale' })" title="Scale (S)"><ThemedIcon src="./svg/scale-out-x.svg" /></a>
          <a class="item" :class="{ selected: selectedMode == 'rotate'}" @click="EDITOR_ACTIONS.editorRotateTool()" title="Rotate (R)"><ThemedIcon src="./svg/rotate-clockwise.svg" /></a>
          <a class="item" :class="{ selected: selectedMode == 'putty'}" @click="EDITOR_ACTIONS.editorPuttyTool()" title="Putty (F)"><ThemedIcon src="./svg/putty.svg" /></a>
          <a class="item" @click="duplicateSelectedObject" title="Duplicate (D)"><ThemedIcon src="./svg/duplicate.svg" /></a>
          <a class="item" @click="deleteSelectedObject" title="Delete (X)"><ThemedIcon src="./svg/trash.svg" /></a>
        </div>
      </div>
    </div>
    <FancyPopup v-model="blockTypePickerVisible" :on-close="closeBlockTypePicker">
      <div class="grid" @mouseleave="hoverBlockType(null)">
        <div
          v-for="(entry, i) in BLOCK_TYPE_GRID"
          :key="i"
          class="tile"
          :class="{ filled: entry != null, hovered: entry != null && hoveredBlockType == entry.type }"
          @mouseenter="hoverBlockType(entry ? entry.type : null)"
        >
          <template v-if="entry != null">
            <ThemedIcon :src="'./svg/' + entry.icon" />
            <span>{{ entry.label }}</span>
          </template>
        </div>
      </div>
    </FancyPopup>
    <PopupCommandPalette v-model="commandPaletteVisible" :commands="PALETTE_COMMANDS" />
    <PopupSavedGroups v-model="savedGroupsVisible" />
    <PopupLayers v-model="layersVisible" />
    <FancyPopup v-model="levelPropertiesPopupVisible" title="Level Properties" class="level-properties-popup">
      <div class="level-properties">
        <div class="property-row">
          <span class="label">Zoom</span>
          <input type="range" min="80" max="1000" step="20" :value="zoomValue" @input="updateZoom($event)">
          <span class="value">{{ zoomValue }}</span>
          <a class="delete" @click="clearZoom" title="Reset to default"><ThemedIcon src="./svg/trash.svg" /></a>
        </div>
        <div class="property-row">
          <span class="label">Theme</span>
          <select :value="selectedTheme" @change="selectTheme($event.target.value)">
            <option v-for="(theme, name) in themes" :key="name" :value="name">{{ name }}</option>
          </select>
          <a class="delete" @click="clearTheme" title="Reset to default"><ThemedIcon src="./svg/trash.svg" /></a>
        </div>
        <div class="property-row">
          <span class="label">Default Block Color</span>
          <input type="color" :value="defaultColor" @change="updateDefaultColor($event)">
          <a class="delete" @click="clearDefaultColor" title="Reset to default"><ThemedIcon src="./svg/trash.svg" /></a>
        </div>
        <div class="property-row">
          <span class="label">Disable Manual Respawn</span>
          <input type="checkbox" :checked="disableManualCheckpointRespawnValue" @change="updateDisableManualCheckpointRespawn($event)">
          <a class="delete" @click="clearDisableManualCheckpointRespawn" title="Reset to default"><ThemedIcon src="./svg/trash.svg" /></a>
        </div>
        <div class="property-row">
          <span class="label">Level UI Text</span>
          <textarea :value="levelUITextValue" @change="updateLevelUIText($event)"></textarea>
          <a class="delete" @click="clearLevelUIText" title="Clear"><ThemedIcon src="./svg/trash.svg" /></a>
        </div>
        <div class="property-row">
          <span class="label">Author</span>
          <input type="text" :value="authorValue" @change="updateAuthor($event)">
          <a class="delete" @click="clearAuthor" title="Clear"><ThemedIcon src="./svg/trash.svg" /></a>
        </div>
        <div class="property-row">
          <span class="label">3D Physics</span>
          <select :value="physics3dValue" @change="updatePhysics3d($event)">
            <option value="2d">2D Physics</option>
            <option value="multi-layer">Multi-layer</option>
            <option value="intersecting multi-layer">Intersecting Multi-layer</option>
            <option value="true 3d" disabled>True 3D</option>
          </select>
          <a class="delete" @click="clearPhysics3d" title="Reset to default"><ThemedIcon src="./svg/trash.svg" /></a>
        </div>
        <div class="property-row">
          <span class="label">Gravity</span>
          <input type="range" min="-1" max="5" step="0.1" :value="gravityValue" @input="updateGravity($event)">
          <span class="value">{{ gravityValue }}</span>
          <a class="delete" @click="clearGravity" title="Reset to default"><ThemedIcon src="./svg/trash.svg" /></a>
        </div>
      </div>
    </FancyPopup>
    <FancyPopup v-model="blockPropertiesPopupVisible" title="Block Properties" class="block-properties-popup" v-if="selectedObject">
      <div class="level-properties">
        <div class="property-row" v-for="property in ['position', 'rotation', 'scale']" :key="property">
          <span class="label">{{ property === 'rotation' ? 'Rotation (degrees)' : property.charAt(0).toUpperCase() + property.slice(1) }}</span>
          <div class="xyz">
            <input v-for="axis in ['x', 'y', 'z']" :key="axis" type="text" :title="axis.toUpperCase()" :value="getTransformValue(property, axis)" v-on:keyup.enter="$event.target.blur()" @change="updateTransform(property, axis, $event)">
          </div>
        </div>
        <div class="property-row" v-if="getPropertySource('color')">
          <span class="label">Color</span>
          <input type="color" :value="getPropertySource('color').color" @change="updateColor($event)">
        </div>
        <div class="property-row" v-if="isPropertyEnabled(selectedObject.getClass(), 'static')">
          <span class="label">Static</span>
          <input type="checkbox" :checked="selectedObject.isStatic()" @change="toggleSelectedObjectStaticState">
        </div>
        <div class="property-row" v-if="isPropertyEnabled(selectedObject.getClass(), 'friction')">
          <span class="label">Friction</span>
          <input type="text" :value="getExactValue('getFriction')" :disabled="selectedObject.isStatic()" v-on:keyup.enter="$event.target.blur()" @change="applyTypedNumber($event, 'getFriction', updateFriction)">
        </div>
        <div class="property-row" v-if="selectedObject.getClass() === 'control'">
          <span class="label">Platformer Friction</span>
          <input type="text" :value="getExactValue('getControlFriction')" v-on:keyup.enter="$event.target.blur()" @change="applyTypedNumber($event, 'getControlFriction', updateControlFriction)">
        </div>
        <div class="property-row" v-if="getPropertySource('opacity')">
          <span class="label">Opacity</span>
          <input type="text" :value="getExactValue('getOpacity', getPropertySource('opacity'))" v-on:keyup.enter="$event.target.blur()" @change="applyTypedNumber($event, 'getOpacity', updateOpacity, getPropertySource('opacity'))">
        </div>
        <div class="property-row" v-if="selectedObject.getClass() === 'direction'">
          <span class="label">Speed Cap</span>
          <input type="text" :value="getExactValue('getSpeedCap')" v-on:keyup.enter="$event.target.blur()" @change="applyTypedNumber($event, 'getSpeedCap', updateSpeedCap)">
        </div>
        <div class="property-row" v-if="selectedObject.getClass() === 'direction'">
          <span class="label">Force Multiplier</span>
          <input type="text" :value="getExactValue('getForceMultiplier')" v-on:keyup.enter="$event.target.blur()" @change="applyTypedNumber($event, 'getForceMultiplier', updateForceMultiplier)">
        </div>
        <div class="property-row" v-if="selectedObject.getClass() === 'gravity'">
          <span class="label">Gravity Strength</span>
          <input type="text" :value="getExactValue('getGravityStrength')" v-on:keyup.enter="$event.target.blur()" @change="applyTypedNumber($event, 'getGravityStrength', updateGravityStrength)">
        </div>
        <div class="property-row" v-if="getPropertySource('deathBlock')">
          <span class="label">Death Block</span>
          <input type="checkbox" :checked="isGroupDeathBlock()" @change="toggleDeathBlock">
        </div>
        <div class="property-row" v-if="getPropertySource('intangible')">
          <span class="label">Intangible</span>
          <input type="checkbox" :checked="isGroupIntangible()" @change="toggleIntangible">
        </div>
        <div class="property-row" v-if="isPropertyEnabled(selectedObject.getClass(), 'text')">
          <span class="label">Text</span>
          <input type="text" :value="selectedObject.getText()" :disabled="selectedObject.textEnabled === false" v-on:keyup.enter="$event.target.blur()" @change="updateText($event)">
        </div>
      </div>
      <div class="title" v-if="selectedObject.getClass() === 'reset'">Reset Block Properties</div>
      <div class="level-properties reset-properties" v-if="selectedObject.getClass() === 'reset'">
        <div class="property-row">
          <span class="label">Size</span>
          <input type="checkbox" :checked="selectedObject.getResetConfig().resetSize" @change="updateResetConfig('resetSize', $event)">
        </div>
        <div class="property-row">
          <span class="label">Player Mode</span>
          <input type="checkbox" :checked="selectedObject.getResetConfig().resetPlayerMode" @change="updateResetConfig('resetPlayerMode', $event)">
        </div>
        <div class="property-row">
          <span class="label">Force</span>
          <input type="checkbox" :checked="selectedObject.getResetConfig().resetForce" @change="updateResetConfig('resetForce', $event)">
        </div>
        <div class="property-row">
          <span class="label">Rotation (Z only)</span>
          <input type="checkbox" :checked="selectedObject.getResetConfig().resetRotation" @change="updateResetConfig('resetRotation', $event)">
        </div>
        <div class="property-row">
          <span class="label">Velocity</span>
          <input type="checkbox" :checked="selectedObject.getResetConfig().resetVelocity" @change="updateResetConfig('resetVelocity', $event)">
        </div>
        <div class="property-row">
          <span class="label">Angular Velocity</span>
          <input type="checkbox" :checked="selectedObject.getResetConfig().resetAngularVelocity" @change="updateResetConfig('resetAngularVelocity', $event)">
        </div>
        <div class="property-row">
          <span class="label">Player Checkpoint</span>
          <input type="checkbox" :checked="selectedObject.getResetConfig().resetPlayerCheckpoint" @change="updateResetConfig('resetPlayerCheckpoint', $event)">
        </div>
        <div class="property-row">
          <span class="label">Infinite Jump Mode</span>
          <input type="checkbox" :checked="selectedObject.getResetConfig().resetInfiniteJumpMode" @change="updateResetConfig('resetInfiniteJumpMode', $event)">
        </div>
        <div class="property-row">
          <span class="label">Gravity</span>
          <input type="checkbox" :checked="selectedObject.getResetConfig().resetGravity" @change="updateResetConfig('resetGravity', $event)">
        </div>
        <div class="property-row">
          <span class="label">Camera Rotation Animation</span>
          <input type="checkbox" :checked="selectedObject.getResetConfig().resetCameraRotationAnimation" @change="updateResetConfig('resetCameraRotationAnimation', $event)">
        </div>
      </div>
    </FancyPopup>
    <div class="footer">
      <Controls />
    </div>
  </div>
</template>