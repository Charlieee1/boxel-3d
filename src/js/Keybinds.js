// Every rebindable action; `defaults` is the two keybind slots, a binding is a KeyboardEvent.code (or "Shift" for either Shift) with optional "Ctrl+"/"Alt+"/"Meta+"/"Shift+" prefixes
export const KEYBIND_ACTIONS = [
  // Gameplay (campaign and level editor playtesting)
  { id: 'moveLeft', section: 'gameplay', label: 'Move Left', defaults: ['KeyA', 'ArrowLeft'] },
  { id: 'moveRight', section: 'gameplay', label: 'Move Right', defaults: ['KeyD', 'ArrowRight'] },
  { id: 'jump', section: 'gameplay', label: 'Jump', defaults: ['Space', 'KeyW'] },
  { id: 'jumpAlt', section: 'gameplay', label: 'Jump (Alternate)', defaults: ['ArrowUp', 'Enter'] },
  { id: 'retry', section: 'gameplay', label: 'Retry Level', defaults: ['KeyR', null] },
  { id: 'respawn', section: 'gameplay', label: 'Respawn at Checkpoint', defaults: ['KeyC', null] },
  { id: 'pause', section: 'gameplay', label: 'Pause', defaults: ['Escape', null] },
  { id: 'exitLevel', section: 'gameplay', label: 'Exit Level', defaults: ['KeyE', null] },

  // Menu navigation
  { id: 'menuBack', section: 'menu', label: 'Back / Close', defaults: ['Escape', 'KeyE'] },
  { id: 'menuConfirm', section: 'menu', label: 'Select / Confirm', defaults: ['Space', 'Enter'] },
  { id: 'menuCarouselSelect', section: 'menu', label: 'Select (Level & Skin Carousels Only)', defaults: ['KeyW', 'ArrowUp'] }, // Popups don't close on these
  { id: 'menuPrevious', section: 'menu', label: 'Previous', defaults: ['KeyA', 'ArrowLeft'] },
  { id: 'menuNext', section: 'menu', label: 'Next', defaults: ['KeyD', 'ArrowRight'] },

  // Level editor (`palette` lists it in the "P" command palette with `description` as its hover text, `shorthand` is an exact palette search, or a list of them, that ranks it first)
  { id: 'editorExit', section: 'editor', label: 'Exit Level Editor', defaults: ['Escape', 'KeyE'] },
  { id: 'editorSave', section: 'editor', label: 'Save Level', defaults: ['Ctrl+KeyS', null] },
  { id: 'editorUndo', section: 'editor', label: 'Undo', defaults: ['Ctrl+KeyZ', null] },
  { id: 'editorRedo', section: 'editor', label: 'Redo', defaults: ['Ctrl+Shift+KeyZ', null] },
  { id: 'editorMoveTool', section: 'editor', label: 'Move Gizmo', defaults: ['KeyG', 'KeyT'] },
  { id: 'editorScaleTool', section: 'editor', label: 'Scale Gizmo', defaults: ['KeyS', null] },
  { id: 'editorRotateTool', section: 'editor', label: 'Rotate Gizmo', defaults: ['KeyR', null] },
  { id: 'editorPuttyTool', section: 'editor', label: 'Putty Gizmo', defaults: ['KeyF', null] },
  { id: 'editorNudgeLeft', section: 'editor', label: 'Left', defaults: ['ArrowLeft', null] },
  { id: 'editorNudgeRight', section: 'editor', label: 'Right', defaults: ['ArrowRight', null] },
  { id: 'editorNudgeUp', section: 'editor', label: 'Up', defaults: ['ArrowUp', null] },
  { id: 'editorNudgeDown', section: 'editor', label: 'Down', defaults: ['ArrowDown', null] },
  { id: 'editorArrowMode', section: 'editor', label: 'Toggle 2D/3D Arrow Keys', defaults: ['Tab', null] },
  { id: 'editorSwitchPuttyNode', section: 'editor', label: 'Switch Putty Node', defaults: ['Shift+Tab', null] },
  { id: 'editorPanLeft', section: 'editor', label: 'Pan Camera Left', defaults: ['Shift+ArrowLeft', null] },
  { id: 'editorPanRight', section: 'editor', label: 'Pan Camera Right', defaults: ['Shift+ArrowRight', null] },
  { id: 'editorPanUp', section: 'editor', label: 'Pan Camera Up', defaults: ['Shift+ArrowUp', null] },
  { id: 'editorPanDown', section: 'editor', label: 'Pan Camera Down', defaults: ['Shift+ArrowDown', null] },
  { id: 'editorOrbitLeft', section: 'editor', label: 'Rotate Camera Left', defaults: ['Ctrl+ArrowLeft', null] },
  { id: 'editorOrbitRight', section: 'editor', label: 'Rotate Camera Right', defaults: ['Ctrl+ArrowRight', null] },
  { id: 'editorOrbitUp', section: 'editor', label: 'Rotate Camera Up', defaults: ['Ctrl+ArrowUp', null] },
  { id: 'editorOrbitDown', section: 'editor', label: 'Rotate Camera Down', defaults: ['Ctrl+ArrowDown', null] },
  { id: 'editorZoomIn', section: 'editor', label: 'Zoom Camera In', defaults: ['Alt+ArrowUp', null] },
  { id: 'editorZoomOut', section: 'editor', label: 'Zoom Camera Out', defaults: ['Alt+ArrowDown', null] },
  { id: 'editorDuplicate', section: 'editor', label: 'Duplicate', defaults: ['KeyD', null], palette: true, description: 'Copy the selected block or multiselection' },
  { id: 'editorDelete', section: 'editor', label: 'Delete', defaults: ['KeyX', null] },
  { id: 'editorCopyGroup', section: 'editor', label: 'Copy to Saved Groups', defaults: ['Ctrl+Alt+KeyC', null], palette: true, description: 'Save the selection to Saved Groups, kept between levels' },
  { id: 'editorPasteGroup', section: 'editor', label: 'Paste from Saved Groups', defaults: ['Ctrl+Shift+KeyV', null], palette: true, description: 'Pick a saved group to paste at the camera centre' },
  { id: 'editorPasteLastGroup', section: 'editor', label: 'Paste Latest Saved Group', defaults: ['Ctrl+Alt+KeyV', null], palette: true, description: 'Paste the most recently saved group at the camera centre' },
  { id: 'editorGroup', section: 'editor', label: 'Group', defaults: ['Ctrl+KeyG', null], palette: true, description: 'Turn the multiselection into a stored group, saved with the level' },
  { id: 'editorUngroup', section: 'editor', label: 'Ungroup', defaults: ['Ctrl+Shift+KeyG', null], palette: true, description: 'Split the selected group one level, its members stay selected' },
  { id: 'editorMoveToCurrentZ', section: 'editor', label: 'Move to Current Z', defaults: ['Digit0', null], palette: true, description: 'Move the selected block to the Current Z value' },
  { id: 'editorToggleIntangibility', section: 'editor', label: 'Toggle Intangibility', defaults: ['KeyK', null], palette: true, description: 'Make the selection collide with nothing, or solid again' },
  { id: 'editorConfirm', section: 'editor', label: 'Confirm', defaults: ['KeyC', null] },
  { id: 'editorCancel', section: 'editor', label: 'Cancel', defaults: ['KeyV', null] },
  { id: 'editorBlockTypePicker', section: 'editor', label: 'Block Type Picker (Hold)', defaults: ['KeyA', null], held: true },
  { id: 'editorDragMove', section: 'editor', label: 'Drag Move (Hold)', defaults: ['KeyQ', null], held: true },
  { id: 'editorShiftModifier', section: 'editor', label: 'Lock Putty Angle / Duplicate While Dragging / Copy Colour On Click (Hold)', defaults: ['Shift', null], held: true },
  { id: 'editorToggleMultiselect', section: 'editor', label: 'Toggle Multiselect', defaults: ['KeyM', null], palette: true, description: 'Drag a box to select many blocks at once' },
  { id: 'editorFlipStart', section: 'editor', label: 'Start Flip', defaults: ['KeyB', null] },
  { id: 'editorFlipVertical', section: 'editor', label: 'Flip Vertical', settingsLabel: 'Flip Vertical (After Start Flip)', defaults: ['KeyB', null], palette: true, description: 'Flip the selection upside down', chord: true },
  { id: 'editorFlipHorizontal', section: 'editor', label: 'Flip Horizontal', settingsLabel: 'Flip Horizontal (After Start Flip)', defaults: ['KeyN', null], palette: true, description: 'Mirror the selection left to right', chord: true },
  { id: 'editorToggleForceBuild', section: 'editor', label: 'Toggle Force Build', defaults: ['KeyN', null], palette: true, description: 'Clicking a block places a new block instead of selecting it' },
  { id: 'editorDeselect', section: 'editor', label: 'Deselect', defaults: ['Shift+KeyN', null], palette: true, description: 'Deselect the selected block or multiselection' },
  { id: 'editorResetCamera', section: 'editor', label: 'Reset Camera', defaults: ['BracketLeft', null], palette: true, description: 'Move the camera back onto its orbit point at Z = 0, unrotated' },
  { id: 'editorSetCameraPosition', section: 'editor', label: 'Set Camera Position', defaults: ['BracketRight', null], palette: true, description: 'Type an exact camera X/Y position' },
  { id: 'editorCycleSnapMode', section: 'editor', label: 'Cycle Snap Mode', defaults: ['Comma', null], palette: true, description: 'Cycle snapping: grid, vertex, centre, then vertex-edge' },
  { id: 'editorPlacePivot', section: 'editor', label: 'Place Rotation Pivot', defaults: ['Period', null], palette: true, description: 'Click to set a custom point the selection rotates around' },
  { id: 'editorCommandPalette', section: 'editor', label: 'Command Palette', defaults: ['KeyP', null] },
  { id: 'editorToggleFastBuild', section: 'editor', label: 'Toggle Fast Build: Full', defaults: [null, null], palette: true, description: 'Click to place, then click through scale, rotate and move for each block', shorthand: 'fd' },
  { id: 'editorToggleThinBuild', section: 'editor', label: 'Toggle Fast Build: Thin', defaults: [null, null], palette: true, description: 'Right-drag to draw a thin strip, one per drag', shorthand: 'tn' },
  { id: 'editorToggleDrawBuild', section: 'editor', label: 'Toggle Fast Build: Draw', defaults: [null, null], palette: true, description: 'Right-drag freehand to lay a chain of thin strips', shorthand: 'dw' },
  { id: 'editorToggleHoverPreview', section: 'editor', label: 'Toggle Hover Preview', defaults: [null, null], palette: true, description: 'Show the gizmo on whatever block is under the cursor', shorthand: 'hp' },
  { id: 'editorCutOut', section: 'editor', label: 'Cut Out', defaults: [null, null], palette: true, description: 'Cut the clicked block out of the selected block', shorthand: 'co' },
  { id: 'editorChain', section: 'editor', label: 'Chain', defaults: [null, null], palette: true, description: 'Link touching block ends into a hanging chain and let it settle', shorthand: 'ch' },
  { id: 'editorToggleArrowFineControl', section: 'editor', label: 'Toggle Arrow Keys Fine Control', defaults: [null, null], palette: true, description: 'Arrow keys step 1 unit (1°) instead of following the snap', shorthand: 'afc' },
  { id: 'editorToggleGrid', section: 'editor', label: 'Toggle Grid', defaults: [null, null], palette: true, description: 'Show or hide the visual grid', shorthand: 'tgd' },
  { id: 'editorToggleDebugMode', section: 'editor', label: 'Toggle Debug Mode', defaults: [null, null], palette: true, description: 'Show or hide hitboxes (runs stop counting as verified)', shorthand: 'tdm' },
  { id: 'editorSetSnap', section: 'editor', label: 'Set Editor Snap', defaults: [null, null], palette: true, description: 'Type an exact snap size for the editor', shorthand: ['ses', 'snap'] }, // "snap" finds this before "Cycle Snap Mode"
  { id: 'editorManageLayers', section: 'editor', label: 'Manage Layers', defaults: [null, null], palette: true, description: 'Show or hide blocks by Z range', shorthand: 'ml' },
  { id: 'editorToggleTeleportVisualizer', section: 'editor', label: 'Toggle Teleport Block Visualizer', defaults: [null, null], palette: true, description: 'Show or hide lines from teleport blocks to their destinations, while editing only', shorthand: 'ttv' },
  { id: 'editorTogglePlayerRoute', section: 'editor', label: 'Toggle Player Route', defaults: [null, null], palette: true, description: 'Draw a thin line through the player\'s position on every physics tick of the current attempt', shorthand: 'tpr' },
  { id: 'editorPlayWithoutCameraLock', section: 'editor', label: 'Play Without Camera Lock', defaults: [null, null], palette: true, description: 'Playtest keeping the editor camera, with the mouse on the camera instead of the player', shorthand: 'pwc' },
  { id: 'editorResetState', section: 'editor', label: 'Reset Editor State', defaults: [null, null], palette: true, description: 'Put every editor tool, mode and toggle back to how entering the level leaves them', shorthand: 'res' }
];

const ACTIONS_BY_ID = Object.fromEntries(KEYBIND_ACTIONS.map(action => [action.id, action]));
const MODIFIER_PREFIXES = ['Ctrl', 'Alt', 'Meta', 'Shift'];
const SHIFT_CODES = ['ShiftLeft', 'ShiftRight']; // Both bind as "Shift", left and right aren't distinguished

// Default "keybinds" settings object: action id -> [slot 1, slot 2]
export function getDefaultKeybinds() {
  return Object.fromEntries(KEYBIND_ACTIONS.map(action => [action.id, [...action.defaults]]));
}

// The action's two current bindings, from settings or its defaults
export function getBindings(id) {
  return app.storage.readSettings().keybinds?.[id] || ACTIONS_BY_ID[id]?.defaults || [];
}

// The KeyboardEvent.code part of a binding, without modifiers
export function getBindingCode(binding) {
  if (!binding) return null;
  var code = binding.split('+').pop();
  return SHIFT_CODES.includes(code) ? 'Shift' : code; // Older saves stored ShiftLeft/ShiftRight
}

// Whether a KeyboardEvent.code is the binding's key
function codeMatches(eventCode, bindingCode) {
  return bindingCode === 'Shift' ? SHIFT_CODES.includes(eventCode) : eventCode === bindingCode;
}

// Listed modifiers must be held, unlisted Ctrl/Alt/Meta must not be, unlisted Shift is ignored
export function matchesBinding(e, binding) {
  if (!binding) return false;
  var parts = binding.split('+');
  parts.pop();
  if (!codeMatches(e.code, getBindingCode(binding))) return false;
  var held = { Ctrl: !!e.ctrlKey, Alt: !!e.altKey, Meta: !!e.metaKey, Shift: !!e.shiftKey };
  var self = { ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt', MetaLeft: 'Meta', MetaRight: 'Meta' }[e.code]; // A lone modifier key sets its own flag
  return MODIFIER_PREFIXES.every(mod => {
    if (parts.includes(mod)) return held[mod];
    return mod === 'Shift' || mod === self || held[mod] === false;
  });
}

// Whether a key event triggers the action
export function matches(e, id) {
  return getBindings(id).some(binding => matchesBinding(e, binding));
}

// The action a key event triggers out of `ids`; the binding with the most modifiers wins (Shift+N over N), then list order
export function findMatch(e, ids) {
  var best = null, bestMods = -1;
  ids.forEach(id => getBindings(id).forEach(binding => {
    if (!matchesBinding(e, binding)) return;
    var mods = binding.split('+').length - 1;
    if (mods > bestMods) { best = id; bestMods = mods; }
  }));
  return best;
}

// Code-only match, for releasing held actions regardless of modifiers
export function matchesCode(e, id) {
  return getBindings(id).some(binding => binding != null && codeMatches(e.code, getBindingCode(binding)));
}

// Whether any key bound to the action is down in a { code: true } map
export function isHeld(id, keys) {
  return getBindings(id).some(binding => {
    var code = getBindingCode(binding);
    return code != null && (code === 'Shift' ? SHIFT_CODES.some(shift => keys[shift] === true) : keys[code] === true);
  });
}

// Builds a binding string from a key event
export function bindingFromEvent(e) {
  var code = e.code;
  var isModifierKey = /^(Control|Alt|Meta|Shift)(Left|Right)$/.test(code);
  if (isModifierKey) return SHIFT_CODES.includes(code) ? 'Shift' : code; // A modifier pressed on its own binds as itself
  var mods = [];
  if (e.ctrlKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.metaKey) mods.push('Meta');
  if (e.shiftKey) mods.push('Shift');
  return [...mods, code].join('+');
}

const KEY_NAMES = {
  Space: 'Space', Enter: 'Enter', Escape: 'Esc', Backspace: 'Backspace', Tab: 'Tab',
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
  BracketLeft: '[', BracketRight: ']', Comma: ',', Period: '.', Slash: '/', Backslash: '\\',
  Semicolon: ';', Quote: "'", Backquote: '`', Minus: '-', Equal: '=',
  Shift: 'Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl',
  AltLeft: 'Left Alt', AltRight: 'Right Alt', MetaLeft: 'Left Meta', MetaRight: 'Right Meta'
};

// Human-readable binding, e.g. "Ctrl+Shift+Z"
export function formatBinding(binding) {
  if (!binding) return '';
  var parts = binding.split('+');
  parts.pop();
  var code = getBindingCode(binding);
  var name = KEY_NAMES[code] || code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ');
  return [...parts, name].join('+');
}

export function getAction(id) {
  return ACTIONS_BY_ID[id];
}

// Set while the keybinds settings tab waits for a new key, so menu keys don't also close settings
let capturing = false;

export function setCapturing(value) {
  capturing = value;
}

export function isCapturing() {
  return capturing;
}
