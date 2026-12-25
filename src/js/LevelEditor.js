import { Color, Euler, Matrix4, Mesh, MeshBasicMaterial, Object3D, Plane, Quaternion, Raycaster, SphereGeometry, Spherical, Vector2, Vector3 } from 'three';
import { Body, Composite, Engine, World } from 'matter-js';
import { PuttyControls } from './PuttyControls';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import * as keybinds from './Keybinds.js';
import { Multiselection } from './Multiselection.js';
import { getVisibleZ, hasHiddenLayers, isZHidden } from './EditorLayers.js';

// Scratch vector reused for world -> screen projection (multiselect marquee).
const _screenVec = new Vector3();
const _boxMatrix = new Matrix4();

// Faces of a unit box as indices into its 8 corners (bit 0 = +x, bit 1 = +y, bit 2 = +z)
const BOX_FACES = [[0, 2, 6, 4], [1, 3, 7, 5], [0, 1, 5, 4], [2, 3, 7, 6], [0, 1, 3, 2], [4, 5, 7, 6]];

// Tuning for "P" chain physics' invisible settle simulation (see LevelEditor.settleChainAndBake) - a
// one-time level-authoring aid, not a live gameplay loop, so these are UX-tuning constants rather than
// physics-accuracy ones:
// - timestep matches the main loop's fixed engine step (see App.js updateEngine/interval.add).
// - totalSteps is a safety cap of 5 simulated seconds - plenty of time for a chain to hang/sag out.
// - speedThreshold/stableFramesNeeded let the settle stop early once the chain has visibly stopped moving.
const CHAIN_SETTLE_TUNING = {
  timestep: 1000 / 60,
  totalSteps: 3600, // 60 simulated seconds at 60 steps/sec
  speedThreshold: 0.01,
  stableFramesNeeded: 10
};

// Running counter so each chain settle gets its own negative collisionFilter.group - Matter treats any
// pair of bodies sharing the same negative group as never-colliding, regardless of category/mask.
var chainSettleGroupCounter = 0;

// Snap 0 arrow key glide, runs once per frame at a constant speed
const FREE_NUDGE_STEP = 1 / 32; // Units per step, glided positions stay on this grid
const FREE_NUDGE_SPEED = 16; // Units per second

// Shift/Ctrl/Alt + arrow camera keys, run once per frame while held
const CAMERA_KEY_PAN_SPEED = 1; // Distances to the orbit target per second, so panning feels the same at any zoom
const CAMERA_KEY_ORBIT_SPEED = Math.PI / 2; // Radians per second
const CAMERA_KEY_ZOOM_SPEED = 1; // Distance scales by e per second
const _cameraOffset = new Vector3();
const _cameraPan = new Vector3();
const _cameraPanUp = new Vector3();
const _cameraUpQuat = new Quaternion();
const _cameraSpherical = new Spherical();
const _worldUp = new Vector3(0, 1, 0);
const _vectorCross = new Vector3(); // Scratch for the rotate snap's signed-angle test

class LevelEditor {
  constructor(camera, domElement) {
    // Set initial variables
    this.selectedObjectType = 'cube';

    // Add controls with camera and active canvas
    this.controlsPutty = new PuttyControls(camera, domElement);
    this.controlsPutty.threshold = 0.02; // Default 0.01
    this.controlsPutty.setKeyboardPoint(this.controlsPutty.pointB); // Matches puttyArrowPoint
    this.controlsTransform = new TransformControls(camera, domElement);
    this.controlsTransform.showZ = true;
    this.controlsTransform.space = 'world';
    this.controlsTransform.showAll = false;
    this.duplicateOffset = new Vector3(0, 16, 0);
    this.controlsOrbit = new OrbitControls(camera, domElement);
    this.controlsOrbit.enabled = false; // Default disabled for campaign
    this.controlsOrbit.mouseButtons = { LEFT: 2, MIDDLE: 2, RIGHT: 0 }; // 0 = Left/Rotate, 1 = Middle/Dolly, 2 = Right/Pan
    this.controlsOrbit.touches = { ONE: 1, TWO: 3 }; // 0 = Rotate, 1 = Pan, 2 = Dolly pan, 3 = Dolly rotate
    this.controlsOrbit.zoomSpeed = 3;
    this.controlsOrbit.minDistance = 10;
    this.controlsOrbit.maxDistance = 5000;
    this.controlsOrbit.rotateSpeed = 0.5 // Default 1;
		this.controlsOrbit.rotateSpeedDefault = 0.5 // Default 1;
    this.controlsOrbit.panSpeed = 1;
		this.controlsOrbit.panSpeedDefault = 1;
    this.down = new Vector2();
    this.move = new Vector2();
    this.up = new Vector2();
    this.drag = false;
    this.snap = 16;
    this.keys = {};
    this.selectedMode = 'translate';
    this.pausedRunRestored = null; // Set of objects put back at their start during a paused playtest, null when no run is paused
    this.currentZ = 0; // editor-wide "current Z" (textbox): new blocks spawn here, "0" resets the selection here
    this.puttyAxes = ['X', 'Y', 'Z'];

    // Drag-to-move (hold Q): grab a block under the cursor and slide it; not gated by `exclusiveAction` below.
    this.dragMove = {
      enabled: false,        // true while Q is held
      state: 'static',       // 'static' | 'moving'
      offset: { x: 0, y: 0 }, // grab point relative to the block origin (unsnapped)
      moved: false           // true once the grabbed block has actually been repositioned
    };

    // The one editor action allowed to run at a time; null when idle, else { name, confirm(), cancel() }.
    this.exclusiveAction = null;

    // "N" toggle (when no "B" chord pending): clicking on top of a block always builds instead of selecting it.
    this.forceBuildEnabled = false;

    // "H" toggle: hovering an object shows the active tool's gizmo without clicking to select first.
    this.hoverPreviewEnabled = false;
    this.hoverPreviewObject = null; // object currently gizmo-attached via hover only, not a real selection
    this.lastPointer = null; // Last canvas pointer position { clientX, clientY }, hover preview ignores moves that don't change it
    this.hoverDragActive = false; // true while a drag borrows app.selectedObject from a hover-only attach
    this.hoverDragRestoreTo = null; // app.selectedObject value to restore once that borrowed drag ends
    this.puttyDragging = false; // DragControls exposes no public dragging flag, so track it ourselves
    this.puttyHovering = false; // Tracked from PuttyControls' hoveron/hoveroff, DragControls exposes no public getter
    this.puttyLine = null; // World-space line a Shift-held (lockRotation) putty drag is confined to, captured at dragstart

    // "B,B"/"B,N" chord: flip the selection. First "B" arms indefinitely; a following B or N completes it.
    this.chordPending = null; // 'flip' while armed, else null

    // ",": cycles vertex/end snapping mode ('normal' -> 'vertex' -> 'centre' -> 'normal'), overrides plain grid snap while not 'normal' (see keybinds.md).
    this.snapMode = 'normal';

    // Scale lock for single blocks, cycled by S in scale mode ('free' | 'xy-locked' | 'xyz-locked')
    this.blockScaleMode = 'free';

    // Snap 0 arrow keys: held directions glide the target until released (see holdFreeNudge)
    this.freeNudge = { held: {}, active: false, edit: null, moved: false, carry: 0 };
    this.freeNudgeLoop = null; // Its app.interval loop index, added on first use so it never becomes the base loop

    // Tab: 3D arrow keys (move/scale/putty use z, rotate uses x/y); Shift+Tab: which putty node the arrows move
    this.arrowMode3d = false;
    this.puttyArrowPoint = 'B';

    // Held camera keys by kind, each a map of held directions (see holdCameraKey)
    this.cameraKeys = { pan: {}, orbit: {}, zoom: {} };
    this.cameraKeysActive = false;
    this.cameraKeyLoop = null; // app.interval loop index, added on first use like freeNudgeLoop

    // ".": arm/set a custom rotation pivot point, overriding single/group rotation center until cleared.
    this.customPivot = null; // { x, y, z } while set, else null
    this.customPivotOwner = null; // The block it was placed on, so deleting that block clears the pivot too
    this.pivotMarkerMesh = null;
    this.pivotProxy = null; // invisible Object3D the gizmo attaches to (in rotate mode) instead of the real object
    this.pivotProxyTarget = null; // the real object being remapped through the proxy
    this.pivotProxySnapshot = null; // pivotProxyTarget's position/rotation at the start of the current drag
    this.rotationDragStart = null; // the gizmo object's orientation at the start of a rotate drag, for rotate snapping

    // "Play Without Camera Lock": the playtest keeps the editor camera and the mouse never reaches the player
    this.cameraUnlocked = false;

    // "P" chain: true only while the invisible settle simulation runs, an input to the orbit policy (see getOrbitPolicy)
    this.chainSettling = false;
    this.resolvingEditorState = false; // Re-entrancy guard for resolveEditorState()

    // Session-only "Set as start position" playtest override (checkpoint property panel button, see OriginPageLevelEditor.vue).
    this.tempSpawnPosition = null;
    this.tempSpawnRotation = null;

    // Initialize helper visibility from current mode.
    this.applyControlsModeState();

    // Putty constrols events
    this.controlsPutty.addEventListener('dragstart', () => { this.controlsOrbit.enabled = false; this.puttyDragging = true; this.beginHoverDrag(); this.saveSelectedObject(); this.puttyPivot = this.getPuttyPivot(this.controlsPutty.activePoint); this.puttyLine = this.getPuttyDragLine(this.controlsPutty.activePoint); });
    this.controlsPutty.addEventListener('dragend', () => {
      this.controlsOrbit.enabled = true;
      this.puttyDragging = false;
      this.puttyPivot = null;
      this.puttyLine = null;
      // Putty is a non-rotate transform - an actual drag clears the custom pivot (see keybinds.md "." details).
      if (this.controlsPutty.moved) this.clearCustomPivot();
      // During a group transform the attached object is the control block, not a real object - skip body-sync/save.
      if (this.isMultiselectTransform()) { this.endHoverDrag(); return; }
      this.updateSelectedObject();
      this.endHoverDrag();
    });
    this.controlsPutty.addEventListener('objectChange', () => {
      this.controlsPutty.moved = true;
      // Remap the whole selection as the group control block is putty-dragged.
      if (this.isMultiselectTransform()) this.updateGroupTransform();
      // Vertex/end snapping overrides putty's own built-in grid snap (see mouseDown() and applyVertexSnapToPutty()).
      else if (this.snapMode !== 'normal' && app.selectedObject) this.applyVertexSnapToPutty();
      if (app.selectedObject) app.selectedObject.updateHelper(); // Hitbox follows the drag in real time
      window.dispatchEvent(new CustomEvent('objectChange', { detail: app.selectedObject }));
    });
    this.controlsPutty.addEventListener('hoveron', () => { this.puttyHovering = true; });
    this.controlsPutty.addEventListener('hoveroff', () => { this.puttyHovering = false; });

    // Transform controls events
    this.controlsTransform.addEventListener('mouseDown', () => { this.controlsOrbit.enabled = false; this.beginHoverDrag(); this.saveSelectedObject(); this.rotationDragStart = this.controlsTransform.object ? this.controlsTransform.object.quaternion.clone() : null; });
    this.controlsTransform.addEventListener('mouseUp', () => {
      this.controlsOrbit.enabled = true;
      this.rotationDragStart = null;
      // A completed translate/scale drag (not rotate), single object or group, clears the custom pivot (see keybinds.md "." details).
      if (this.selectedMode !== 'rotate' && this.controlsTransform.moved) this.clearCustomPivot();
      // During a group transform the attached object is the control block, not a real object - skip body-sync/save.
      if (this.isMultiselectTransform()) { this.endHoverDrag(); return; }
      this.snapshotPivotProxy();
      this.updateSelectedObject();
      this.endHoverDrag();
    });
    this.controlsTransform.addEventListener('objectChange', () => {
      this.controlsTransform.moved = true;
      if (this.isMultiselectTransform() && this.selectedMode === 'translate') this.applyLayerSnap(this.controlsTransform.object); // Before the group follows it
      // Remap the whole selection as the group control block is dragged.
      if (this.isMultiselectTransform()) this.updateGroupTransform();
      // Rotating a single object around a custom pivot remaps it through the invisible pivot proxy instead.
      else if (this.pivotProxyTarget) this.updatePivotRotation();
      // Vertex/end snapping overrides the gizmo's built-in grid snap for a plain translate drag.
      else if (this.snapMode !== 'normal' && this.selectedMode === 'translate' && app.selectedObject) this.applyVertexSnapToSelection();
      // Same, for a scale drag - corrects scale (not position) since scale is symmetric about the object center.
      else if (this.snapMode !== 'normal' && this.selectedMode === 'scale' && app.selectedObject) this.applyVertexSnapToScale(app.selectedObject);
      // Same, for a rotate drag - turns the block the extra angle that lands a matched point on its target, after any pivot remap above.
      if (this.snapMode !== 'normal' && this.selectedMode === 'rotate' && app.selectedObject) this.applyVertexSnapToRotation();
      // Same, for a multiselection transform - corrects the group control block once its members are placed.
      if (this.snapMode !== 'normal' && this.isMultiselectTransform()) this.applyVertexSnapToGroup();
      if (this.isMultiselectTransform() == false && this.selectedMode === 'translate' && app.selectedObject) this.applyLayerSnap(app.selectedObject); // After vertex snap, which may move z
      if (this.selectedMode === 'scale') this.applyBlockScaleLock(this.controlsTransform.object);
      if (app.selectedObject) app.selectedObject.updateHelper(); // Hitbox follows the drag in real time
      window.dispatchEvent(new CustomEvent('objectChange', { detail: app.selectedObject }));
    });

    // Orbit controls events
    this.controlsOrbit.addEventListener('start', () => { this.controlsOrbit.moved = false; })
    this.controlsOrbit.addEventListener('change', () => { this.controlsOrbit.moved = true; })

    // Add render listeners
    this.boundUpdateRender = this.updateRender.bind(this);
    domElement.addEventListener('pointerdown', this.pointerDown.bind(this));
    domElement.addEventListener('pointermove', this.pointerMove.bind(this));
    domElement.addEventListener('pointerup', this.pointerUp.bind(this));
    domElement.addEventListener('wheel', this.boundUpdateRender);
    window.addEventListener('resize', this.boundUpdateRender);
    window.addEventListener('setSelectedObject', this.boundUpdateRender);
    window.addEventListener('setSelectedObject', () => { if (this.getGizmoObject() == null) this.setArrowMode3d(false); }); // Deselecting everything turns 3D arrow keys off
    window.addEventListener('setSelectedMode', this.boundUpdateRender);
    window.addEventListener('themeSelected', this.boundUpdateRender);
    window.addEventListener('updateScale', this.boundUpdateRender); // Fires on every settings save - lets the visual grid toggle apply immediately
    window.addEventListener('blur', this.clearKeys.bind(this)); // Losing focus mid-keypress (e.g. alt-tab) can skip the keyup, so drop any tracked keys
  }

  // Releases all tracked key state - guards against a modifier (e.g. Shift) getting stuck "held" after a missed keyup
  clearKeys() {
    for (const code in this.keys) this.keys[code] = false;
    this.stopFreeNudge(); // Its arrow keyups may be skipped too
    this.stopCameraKeys();
    this.disableDragMove(); // A skipped "Q" keyup would keep taking every pointer event (ex: the marquee)
    this.controlsPutty.lockRotation = false; // A skipped Shift keyup would line-lock every later putty drag
    if (app.state == 'level-editor' && app.play == true) { // A skipped movement keyup would leave the playtest player walking
      app.player.setControls('left', 0);
      app.player.setControls('right', 0);
    }
    this.resolveEditorState('clearKeys');
  }

  // Whether the pointer-driven editor tools may act: only while editing, so an action still holding the slot
  // can't fire mid-playtest. Drag-move ("Q") is the documented exception and is checked by its callers instead.
  areToolsLive() {
    return this.isEditorPaused();
  }

  pointerDown(e) {
    this.down.set(e.clientX, e.clientY);
    this.drag = true;
    this.controlsOrbit.rotateSpeed = 0; // Deactivate camera by default
    this.controlsOrbit.panSpeed = 0;
    if (this.dragMove.enabled) this.dragMoveDown(e);
    else if (this.areToolsLive()) {
      if (this.isMultiselectSelectionStage()) this.multiselectPointerDown(e);
      else if (this.exclusiveAction?.name === 'thin-build') this.thinBuildPointerDown(e);
      else if (this.exclusiveAction?.name === 'draw-build') this.drawBuildPointerDown(e);
    }
    this.updateRender();
  }

  pointerMove(e) {
    this.move.set(e.clientX, e.clientY);

    if (this.dragMove.enabled) {
      this.dragMoveMove(e);
      return;
    }

    if (this.areToolsLive()) {
      if (this.isMultiselectSelectionStage()) this.multiselectPointerMove(e);
      else if (this.exclusiveAction?.name === 'fast-build') this.fastBuildPointerMove(e);
      else if (this.exclusiveAction?.name === 'thin-build') this.thinBuildPointerMove(e);
      else if (this.exclusiveAction?.name === 'draw-build') this.drawBuildPointerMove(e);
    }

    // Restore orbit camera speeds once the drag passes the click threshold.
    if (this.isSnapped() == false) {
      this.controlsOrbit.rotateSpeed = this.controlsOrbit.rotateSpeedDefault;
      this.controlsOrbit.panSpeed = this.controlsOrbit.panSpeedDefault;
    }
    this.updateRender();
  }

  pointerUp(e) {
    this.up.set(e.clientX, e.clientY);
    this.drag = false;
    if (this.dragMove.enabled) this.dragMoveUp();
    else if (this.areToolsLive()) {
      if (this.isMultiselectSelectionStage()) this.multiselectPointerUp(e);
      else if (this.isFastBuildActive() && e.button === 0 && keybinds.isHeld('editorDelete', this.keys)) this.buildDeleteClick(e);
      else if (this.exclusiveAction?.name === 'fast-build') this.fastBuildPointerUp(e);
      else if (this.exclusiveAction?.name === 'thin-build') this.thinBuildPointerUp(e);
      else if (this.exclusiveAction?.name === 'draw-build') this.drawBuildPointerUp(e);
      else if (this.exclusiveAction?.name === 'cut-out') this.cutOutPointerUp(e);
      else if (this.isPivotArmed()) this.resolveCustomPivotClick(e);
      else if (this.isChainAnchorStage()) this.chainAnchorPointerUp(e);
    }
    this.updateRender();
  }

  // Whether an editor mode (drag-move, fast/thin/draw build, multiselect marquee/anchor, cut-out, set-pivot) suppresses vanilla clicking; transform stage is not suppressed.
  isVanillaClickingSuppressed() {
    if (this.dragMove.enabled) return true; // Drag-move is the one tool that also works during a playtest
    if (this.areToolsLive() == false) return false; // An action still holding the slot mustn't swallow gameplay clicks
    return this.exclusiveAction?.name === 'fast-build'
      || this.exclusiveAction?.name === 'thin-build'
      || this.exclusiveAction?.name === 'draw-build'
      || this.exclusiveAction?.name === 'cut-out'
      || this.isPivotArmed()
      || this.isChainAnchorStage()
      || this.isMultiselectSelectionStage();
  }

  isMultiselectMarquee() {
    return this.exclusiveAction?.name === 'multiselect' && this.exclusiveAction.stage === 'marquee';
  }

  // The selection stage (marquee) drives the pointer handlers; transform is driven by the gizmo instead.
  isMultiselectSelectionStage() {
    return this.isMultiselectMarquee();
  }

  isMultiselectTransform() {
    return this.exclusiveAction?.name === 'multiselect' && this.exclusiveAction.stage === 'transform';
  }

  // Enable/disable orbit pan/rotate/zoom so pointer-driven editor modes can manipulate blocks instead.
  setOrbitInteractionEnabled(enabled) {
    this.controlsOrbit.enablePan = enabled;
    this.controlsOrbit.enableRotate = enabled;
    this.controlsOrbit.enableZoom = enabled;
  }

  // Enable/disable just the LEFT orbit button (pan); marquee stage disables it to draw instead.
  setOrbitLeftEnabled(enabled) {
    this.controlsOrbit.mouseButtons.LEFT = enabled ? 2 : null; // 2 = pan
  }

  // Enable/disable just the RIGHT orbit button (rotate); thin build disables it to draw instead.
  setOrbitRightEnabled(enabled) {
    this.controlsOrbit.mouseButtons.RIGHT = enabled ? 0 : null; // 0 = rotate
  }

  // Drag-to-move (hold Q): grab whatever block is under the pointer and slide it, offset-locked to the grab point.
  enableDragMove() {
    if (this.dragMove.enabled) return;
    this.dragMove.enabled = true;
    this.setOrbitInteractionEnabled(false); // stop the camera moving while dragging
  }

  disableDragMove() {
    if (this.dragMove.enabled == false) return;
    if (this.dragMove.state == 'moving') this.dragMoveUp();
    this.setOrbitInteractionEnabled(true);
    this.dragMove.enabled = false;
  }

  dragMoveDown(e) {
    if (this.dragMove.state == 'moving') return;
    // In multiselect transform, Q grabs the multiselection so the whole selection moves together.
    var object = this.isMultiselectTransform() ? this.exclusiveAction.group : app.mouse.clickObject(e);
    if (object == null) return;
    // A grouped block grabs its outermost group while editing
    var outerGroup = this.isEditorPaused() == false ? null : app.level.getOuterGroup(object);
    if (outerGroup != null && this.selectMultiselection(outerGroup)) object = outerGroup;

    this.restoreFromPausedRun([object]); // Before the grab point is measured
    this.dragMove.state = 'moving';
    this.dragMove.moved = false;
    app.selectedObject = object;

    // Snap the grab point (vertex/end snap if active, else the plain grid), then store its offset from the block origin
    var point = app.mouse.getPositionOnPlane(e, object.position.z);
    var grab = point ? this.snapPoint({ x: point.x, y: point.y, z: object.position.z }, object) : { x: object.position.x, y: object.position.y };
    this.dragMove.offset.x = grab.x - object.position.x;
    this.dragMove.offset.y = grab.y - object.position.y;
  }

  dragMoveMove(e) {
    if (this.dragMove.state == 'static') return;
    if (app.selectedObject == null) return;

    var object = app.selectedObject;
    var point = app.mouse.getPositionOnPlane(e, object.position.z);
    if (point == null) return;

    if (this.snapMode !== 'normal') {
      // Move to the raw (unsnapped) cursor-tracked position first so the object's own vertices reflect the live
      // drag, then correct via closest-pair vertex/end-centre snap across every vertex/end-centre (see applyClosestVertexSnap).
      object.setPosition({
        x: point.x - this.dragMove.offset.x,
        y: point.y - this.dragMove.offset.y,
        z: object.position.z
      });
      this.applyClosestVertexSnap(object);
    }
    else {
      var snapped = this.snapPoint({ x: point.x, y: point.y, z: object.position.z }, object);
      object.setPosition({
        x: snapped.x - this.dragMove.offset.x,
        y: snapped.y - this.dragMove.offset.y,
        z: object.position.z
      });
    }
    this.dragMove.moved = true;

    // If the grabbed object is the multiselection, remap its blocks.
    if (this.isMultiselectTransform() && object === this.exclusiveAction.group) {
      this.updateGroupTransform();
    }

    this.updateRender();
  }

  dragMoveUp() {
    if (this.dragMove.state == 'static') return;
    this.dragMove.state = 'static';
    var isGroupMove = this.isMultiselectTransform() && app.selectedObject === this.exclusiveAction.group;
    // Outside multiselect, save one entry per move; inside a group transform it's folded into the transform's entry instead.
    if (this.dragMove.moved && isGroupMove == false) app.levelHistory.save('Moved object', this.getTranslateHistoryKey(app.selectedObject));
    // Drag-to-move is a translate action - an actual move (single object or group) clears the custom pivot (see keybinds.md "." details).
    if (this.dragMove.moved) this.clearCustomPivot();
    // Keep the multiselection selected (gizmo stays) if Q moved the group; otherwise clear the transient selection.
    app.selectedObject = isGroupMove ? this.exclusiveAction.group : null;
  }

  // Fast build: click-place, drag-scale, drag-rotate, drag-move, click to finalize and start the next block.
  toggleFastBuild() {
    // Running it again while active cancels it
    if (this.exclusiveAction?.name === 'fast-build') {
      this.endFastBuild();
      return;
    }
    if (this.canPerformEditorAction() == false) return;

    var action = this.startExclusiveAction('fast-build', {
      confirm: function() {}, // "C" does nothing during fast build
      cancel: () => this.fastBuildCancel()
    });
    this.setExclusiveActionStage('create');
    action.block = null;
    action.origin = null;
    action.stepBackArmed = false;
    // Camera stays movable while building - the stages track free mouse movement so orbit doesn't conflict.
  }

  // "V" steps back one stage, a second "V" with no click in between cancels fast build
  fastBuildCancel() {
    var action = this.exclusiveAction;
    if (action.stepBackArmed) {
      this.endFastBuild();
      return;
    }
    this.fastBuildStepBack();
    action.stepBackArmed = true;
  }

  fastBuildStepBack() {
    var action = this.exclusiveAction;

    // No block mid-placement -> disables fast build entirely.
    if (action.stage == 'create' || action.block == null) {
      this.endFastBuild();
      return;
    }

    // Otherwise walk back one stage; stepping out of 'scale' discards the just-placed block.
    if (action.stage == 'scale') {
      app.level.removeObject(action.block, true);
      action.block = null;
      action.origin = null;
      this.setExclusiveActionStage('create');
    }
    else if (action.stage == 'rotate') {
      this.setExclusiveActionStage('scale');
    }
    else if (action.stage == 'move') {
      this.setExclusiveActionStage('rotate');
    }
  }

  // Fast, thin or draw build is on
  isFastBuildActive() {
    return ['fast-build', 'thin-build', 'draw-build'].includes(this.exclusiveAction?.name);
  }

  // Fast, thin or draw build: holding the delete key and left-clicking erases the clicked block (not one still being placed)
  buildDeleteClick(e) {
    if (this.controlsOrbit.moved || this.isSnapped() == false) return; // A camera drag, not a click
    var action = this.exclusiveAction;
    var target = app.mouse.clickObject(e);
    if (target == null || target === action.block || action.blocks?.includes(target)) return;
    if (this.eraseTarget(e) == false) return;
    this.detachControls();
    app.levelHistory.save('Deleted object');
    window.dispatchEvent(new CustomEvent('setSelectedObject'));
  }

  endFastBuild() {
    // Discard whatever's mid-placement (a block only exists once past 'create')
    if (this.exclusiveAction?.block) app.level.removeObject(this.exclusiveAction.block, true);
    this.endExclusiveAction();
  }

  fastBuildPointerUp(e) {
    // A "click" (not a camera drag) advances to the next stage, using isSnapped() as the click-vs-drag tolerance.
    if (this.controlsOrbit.moved || this.isSnapped() == false) return;

    var action = this.exclusiveAction;
    action.stepBackArmed = false; // A click in between means the next "V" steps back again
    if (action.stage == 'create') {
      this.fastBuildCreateBlock(e);
      this.setExclusiveActionStage('scale');
    }
    else if (action.stage == 'scale') {
      this.setExclusiveActionStage('rotate');
    }
    else if (action.stage == 'rotate') {
      this.setExclusiveActionStage('move');
    }
    else if (action.stage == 'move') {
      // Finalize this block (one history entry per completed block, not per stage) and start the next one.
      app.levelHistory.save('Added ' + action.block.getClass());
      action.block = null;
      action.origin = null;
      this.setExclusiveActionStage('create');
    }
  }

  fastBuildCreateBlock(e) {
    var action = this.exclusiveAction;
    var raw = app.mouse.getPosition(e);
    var pos = this.snapPoint({ x: raw.x, y: raw.y, z: this.currentZ }, null);

    var type = this.selectedObjectType;
    var block = app.level.entityFactory.createObject(type);
    app.level.setObjectProperties(block, {
      class: type,
      isStatic: true,
      position: { x: pos.x, y: pos.y, z: this.currentZ },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: app.BOX_SIZE, y: app.BOX_SIZE, z: app.BOX_SIZE }
    });
    app.level.addObject(block);

    action.block = block;
    action.origin = pos;
  }

  fastBuildPointerMove(e) {
    var action = this.exclusiveAction;
    if (action.block == null) return; // still in 'create': nothing to preview yet

    if (action.stage == 'scale') {
      var raw2 = app.mouse.getPosition(e);
      var pos2 = this.snapPoint({ x: raw2.x, y: raw2.y, z: this.currentZ }, action.block);
      var origin = action.origin;
      var minSize = this.getMinBuildSize();

      app.level.setObjectProperties(action.block, {
        position: { x: 0.5 * (origin.x + pos2.x), y: 0.5 * (origin.y + pos2.y), z: this.currentZ },
        rotation: { x: 0, y: 0, z: 0 },
        scale: {
          x: Math.max(Math.abs(origin.x - pos2.x), minSize),
          y: Math.max(Math.abs(origin.y - pos2.y), minSize),
          z: app.BOX_SIZE
        }
      });
    }
    else if (action.stage == 'rotate') {
      // Unsnapped position: it's the resulting angle that gets snapped below.
      var pos = app.mouse.getPosition(e);
      var origin = action.block.position;
      var angle = Math.atan2(pos.y - origin.y, pos.x - origin.x);
      if (app.mouse.snap > 1) angle = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12); // 15 degree steps
      action.block.setRotation({ x: 0, y: 0, z: angle });
    }
    else if (action.stage == 'move') {
      var raw = app.mouse.getPosition(e);
      var pos = this.snapPoint({ x: raw.x, y: raw.y, z: action.block.position.z }, action.block);
      action.block.setPosition({ x: pos.x, y: pos.y, z: action.block.position.z });
    }

    action.block.updateMatrixWorld();
    action.block.updateHelper();
  }

  // Thin build (press L): right-drag draws a 1-block-wide strip in one continuous gesture, then starts the next one.
  toggleThinBuild() {
    if (this.exclusiveAction?.name === 'thin-build') {
      this.endThinBuild();
      return;
    }
    if (this.canPerformEditorAction() == false) return;

    var action = this.startExclusiveAction('thin-build', {
      confirm: function() {}, // "C" does nothing during thin build
      cancel: () => this.endThinBuild()
    });
    action.block = null;
    action.origin = null;
    this.setOrbitRightEnabled(false); // right-drag draws; left/middle/wheel still orbit (pan/zoom, no rotate)
  }

  endThinBuild() {
    // Discard whatever's mid-drag (a block only exists between pointerdown and pointerup)
    if (this.exclusiveAction?.block) app.level.removeObject(this.exclusiveAction.block, true);
    this.setOrbitRightEnabled(true);
    this.endExclusiveAction();
  }

  thinBuildPointerDown(e) {
    if (e.button !== 2) return; // only the right button draws; left/middle still orbit
    var action = this.exclusiveAction;
    if (action.block != null) return; // already dragging one out

    var raw = app.mouse.getPositionOnPlane(e, this.currentZ);
    if (raw == null) return;
    var pos = this.snapPoint({ x: raw.x, y: raw.y, z: this.currentZ }, null);

    var type = this.selectedObjectType;
    var block = app.level.entityFactory.createObject(type);
    app.level.setObjectProperties(block, {
      class: type,
      isStatic: true,
      position: { x: pos.x, y: pos.y, z: this.currentZ },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: app.BOX_SIZE, y: app.storage.readSettings().levelEditor.thinBuildThickness, z: app.BOX_SIZE }
    });
    app.level.addObject(block);

    action.block = block;
    action.origin = pos;
  }

  thinBuildPointerMove(e) {
    var action = this.exclusiveAction;
    if (action.block == null) return; // no block yet: still waiting for pointerdown

    var raw = app.mouse.getPositionOnPlane(e, this.currentZ);
    if (raw == null) return;
    var end = this.thinStripEnd(action.origin, raw, action.block);
    this.setThinStrip(action.block, action.origin, end);
  }

  // Snapped far end of a thin strip dragged from `origin` to the raw cursor point; `exclude` is the strip itself.
  thinStripEnd(origin, raw, exclude) {
    var endX, endY;

    if (this.snapMode === 'centre') {
      // The far end is the strip's end-centre (see setThinStrip), so it snaps onto end-centres like chain links them
      var near = this.snapToNearestVertex({ x: raw.x, y: raw.y, z: this.currentZ }, exclude, true);
      return near ? { x: near.x, y: near.y } : { x: raw.x, y: raw.y };
    }
    if (this.snapMode === 'vertex' || this.snapMode === 'vertex-edge') {
      // Vertex-snap fully replaces grid-snap here: start from the raw endpoint, then type-match the strip's
      // own far end (the end actually being dragged) against other blocks' vertices (or edges in 'vertex-edge').
      endX = raw.x;
      endY = raw.y;
      var delta = this.closestTypedFarEndSnap(origin.x, origin.y, endX, endY, this.currentZ, app.storage.readSettings().levelEditor.thinBuildThickness, exclude);
      if (delta) { endX += delta.x; endY += delta.y; }
    }
    else {
      endX = app.mouse.snapToValue(raw.x, app.mouse.snap);
      endY = app.mouse.snapToValue(raw.y, app.mouse.snap);
    }
    return { x: endX, y: endY };
  }

  // Smallest size a built block may have: a zero-size body collapses and can never be scaled back; under vertex snap, a short-but-real snapped size is honored
  getMinBuildSize() {
    return this.snapMode !== 'normal' ? 0.001 : (app.mouse.snap || 0.001);
  }

  // Shapes `block` into a thin strip from `origin` to `end` at the current Z; under centre snap they are its end-centres, so strips sharing a point link as a chain
  setThinStrip(block, origin, end) {
    var width = app.storage.readSettings().levelEditor.thinBuildThickness;
    var span = Math.hypot(end.x - origin.x, end.y - origin.y);
    var angle = Math.atan2(end.y - origin.y, end.x - origin.x);
    span = Math.max(span, this.getMinBuildSize());
    var length = this.snapMode === 'centre' ? span + width : span; // Each end reaches half a width past its end-centre

    app.level.setObjectProperties(block, {
      position: { x: origin.x + 0.5 * Math.cos(angle) * span, y: origin.y + 0.5 * Math.sin(angle) * span, z: this.currentZ },
      rotation: { x: 0, y: 0, z: angle },
      scale: { x: length, y: width, z: app.BOX_SIZE }
    });

    block.updateMatrixWorld();
    block.updateHelper();
  }

  thinBuildPointerUp(e) {
    if (e.button !== 2) return;
    var action = this.exclusiveAction;
    if (action.block == null) return; // no in-progress block (e.g. a right/middle click)

    // Finalize this block (one history entry per completed block) and start the next one.
    app.levelHistory.save('Added ' + action.block.getClass());
    action.block = null;
    action.origin = null;
  }

  // Draw build: right-drag lays thin-build strips between cursor positions sampled every Nth pointer move (drawBuildDensity), one history entry per stroke.
  toggleDrawBuild() {
    if (this.exclusiveAction?.name === 'draw-build') {
      this.endDrawBuild();
      return;
    }
    if (this.canPerformEditorAction() == false) return;

    var action = this.startExclusiveAction('draw-build', {
      confirm: function() {}, // "C" does nothing during draw build
      cancel: () => this.endDrawBuild()
    });
    action.blocks = null; // strips placed by the current stroke, null when not drawing
    action.moves = 0;
    action.origin = null; // where the next strip starts (the previous strip's far end)
    this.setOrbitRightEnabled(false); // right-drag draws; left/middle/wheel still orbit (pan/zoom, no rotate)
  }

  endDrawBuild() {
    // Discard an unfinished stroke (its strips aren't in history yet)
    this.exclusiveAction?.blocks?.forEach(block => app.level.removeObject(block, true));
    this.setOrbitRightEnabled(true);
    this.endExclusiveAction();
  }

  // Lays one strip from the stroke's last point to the cursor, skipped if the snapped end hasn't moved.
  drawBuildSegment(e) {
    var action = this.exclusiveAction;
    var raw = app.mouse.getPositionOnPlane(e, this.currentZ);
    if (raw == null) return;
    var origin = action.origin;
    var end = this.thinStripEnd(origin, raw, null);
    if (end.x == origin.x && end.y == origin.y) return;

    var type = this.selectedObjectType;
    var block = app.level.entityFactory.createObject(type);
    app.level.setObjectProperties(block, {
      class: type,
      isStatic: true,
      position: { x: origin.x, y: origin.y, z: this.currentZ },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: app.BOX_SIZE, y: app.BOX_SIZE, z: app.BOX_SIZE }
    });
    app.level.addObject(block);
    this.setThinStrip(block, origin, end);

    action.blocks.push(block);
    action.origin = end;
  }

  drawBuildPointerDown(e) {
    if (e.button !== 2) return; // only the right button draws; left/middle still orbit
    var action = this.exclusiveAction;
    if (action.blocks != null) return; // already mid-stroke

    var raw = app.mouse.getPositionOnPlane(e, this.currentZ);
    if (raw == null) return;
    action.origin = this.snapPoint({ x: raw.x, y: raw.y, z: this.currentZ }, null);
    action.blocks = [];
    action.moves = 0;
  }

  drawBuildPointerMove(e) {
    var action = this.exclusiveAction;
    if (action.blocks == null) return; // not drawing

    action.moves++;
    if (action.moves % app.storage.readSettings().levelEditor.drawBuildDensity == 0) this.drawBuildSegment(e);
  }

  drawBuildPointerUp(e) {
    if (e.button !== 2) return;
    var action = this.exclusiveAction;
    if (action.blocks == null) return;

    // Close the stroke at the release point, then save it as one history entry.
    this.drawBuildSegment(e);
    if (action.blocks.length > 0) app.levelHistory.save('Added ' + action.blocks[0].getClass());
    action.blocks = null;
    action.origin = null;
  }

  // ============================== Multiselect: box-select blocks into a multiselection, then transform them together ==============================

  toggleMultiselect() {
    if (this.exclusiveAction?.name === 'multiselect') {
      // A selected multiselection is deselected (its blocks keep their edits), then a new box select starts
      if (this.isMultiselectTransform() && this.exclusiveAction.purpose !== 'chain') this.confirmMultiselectTransform();
      else {
        this.cancelAction();
        return;
      }
    }
    if (this.canPerformEditorAction() == false) return;
    this.startMultiselect();
  }

  // `purpose`: null for plain "M" multiselect, or 'chain' when reused by "P" (see armChainMode()).
  startMultiselect(purpose = null) {
    if (this.hoverPreviewObject?.isStoredGroup) this.clearHoverPreview(); // A hovered group can't be picked up during the box select
    var action = this.startExclusiveAction('multiselect', {
      confirm: () => this.finishMarquee(),
      cancel: () => this.cleanupMultiselect(),
      purpose: purpose
    });
    this.setExclusiveActionStage('marquee');
    action.selected = [];
    action.marquee = { active: false, dragged: false, x1: 0, y1: 0, x2: 0, y2: 0 };
    action.group = new Multiselection(); // Outlines the box selection while dragging
    action.group.showOutlines(app.scene, false);
    action.originalStats = null;
    action.groupBox = null;
    action.groupRotations = null; // Remembered rotations of the stored groups inside the selection, at the start
    action.historyIndex = null;
    action.dataSnapshot = null; // Exported blocks at the start, to tell whether confirming changed anything
    action.changed = false;
    action.scaleMode = 'free'; // 'free' | 'xy-locked' | 'xyz-locked'
    action.anchors = new Set(); // chain purpose only: blocks flagged static in the anchor stage (see enterChainAnchorStage)
    this.setOrbitLeftEnabled(false); // left = marquee; middle/right/wheel = camera
  }

  // Ends the box select: plain multiselect goes straight to transforming the multiselection, chain to marking anchors
  finishMarquee() {
    var action = this.exclusiveAction;
    if (action.stage !== 'marquee' || action.selected.length === 0) return; // nothing captured: stay put
    this.hideMarquee();
    if (action.purpose === 'chain') {
      this.enterChainAnchorStage();
      return;
    }
    this.enterMultiselectTransform(action.group); // Boxing one group or block selects it itself
  }

  // Selects a multiselection for transforming, as if it had just been box selected
  selectMultiselection(group) {
    if (this.canPerformEditorAction() == false) return false;
    this.startMultiselect();
    this.enterMultiselectTransform(group);
    return true;
  }

  // Shared teardown for every exit path (cancel, group delete, editor-exit safety net).
  cleanupMultiselect() {
    var action = this.exclusiveAction;
    if (action == null || action.name !== 'multiselect') return;

    action.selected.forEach(obj => this.unhighlightObject(obj)); // Chain anchor colours
    if (action.group) {
      action.group.hideOutlines();
      action.group.removeFromParent();
      action.group = null;
    }
    this.hideMarquee();
    app.level.deselectLevel();
    this.detachControls();
    this.setHoverPreviewObject(null); // A hover attach from picking the group ends with it
    app.selectedObject = null;
    this.clearCustomPivot(); // deselecting the group clears any custom pivot (see keybinds.md "." details)
    this.setOrbitLeftEnabled(true);        // restore left-button pan
    this.setOrbitInteractionEnabled(true); // in case Q was used mid-action
    this.endExclusiveAction();
    this.resolveEditorState('cleanupMultiselect');
    window.dispatchEvent(new CustomEvent('setSelectedObject'));
    this.updateRender();
  }

  // ----- Marquee stage: pointer handling -----

  multiselectPointerDown(e) {
    if (e.button !== 0) return; // only the left button selects; middle/right pan/rotate
    if (this.isMouseOverGizmo()) return; // A hover preview gizmo takes the press, no box select
    var m = this.exclusiveAction.marquee;
    m.active = true;
    m.dragged = false;
    m.x1 = m.x2 = e.clientX;
    m.y1 = m.y2 = e.clientY;
  }

  multiselectPointerMove(e) {
    var m = this.exclusiveAction.marquee;
    if (m.active == false) return;
    m.x2 = e.clientX;
    m.y2 = e.clientY;

    // Distinguish a drag from a click
    if (m.dragged == false && (Math.abs(m.x2 - m.x1) + Math.abs(m.y2 - m.y1)) <= 4) return;
    m.dragged = true;
    this.updateMarqueeRect(m.x1, m.y1, m.x2, m.y2);
    this.setMultiselectSelection(this.objectsInScreenRect(m.x1, m.y1, m.x2, m.y2));
  }

  multiselectPointerUp(e) {
    var m = this.exclusiveAction.marquee;
    if (m.active == false) return;
    m.active = false;
    this.hideMarquee();
    // Only a drag selects; a plain click does nothing
    if (m.dragged == false) return;
    e.editorClickHandled = true; // The box ends the drag, so Mouse.mouseUp mustn't also click whatever is under the cursor
    this.setMultiselectSelection(this.objectsInScreenRect(m.x1, m.y1, e.clientX, e.clientY));
    this.finishMarquee();
  }

  // Every non-player level block whose projected center lies inside the rect.
  objectsInScreenRect(x1, y1, x2, y2) {
    var left = Math.min(x1, x2), right = Math.max(x1, x2);
    var top = Math.min(y1, y2), bottom = Math.max(y1, y2);
    app.camera.updateMatrixWorld();

    var result = [];
    var children = app.level.children;
    for (var i = 0; i < children.length; i++) {
      var obj = children[i];
      if (obj.isCube !== true || obj === app.player || this.isLayerHidden(obj)) continue;
      var corners = this.getScreenCorners(obj);
      // Any covered part of the block selects it; fall back to its centre if part of it is behind the camera
      if (corners == null) {
        var s = this.projectToScreen(obj.position);
        if (s.x >= left && s.x <= right && s.y >= top && s.y <= bottom) result.push(obj);
      }
      else if (BOX_FACES.some(face => this.polygonIntersectsRect(face.map(i => corners[i]), left, top, right, bottom))) result.push(obj);
    }
    return result;
  }

  // Project a block's 8 box corners (rotation and negative scale included) to screen space, or null if any is behind the camera
  getScreenCorners(obj) {
    _boxMatrix.compose(obj.position, obj.quaternion, obj.scale);
    var corners = [];
    for (var i = 0; i < 8; i++) {
      var corner = new Vector3(i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, i & 4 ? 0.5 : -0.5).applyMatrix4(_boxMatrix);
      var s = this.projectToScreen(corner);
      if (s.z > 1) return null;
      corners.push(s);
    }
    return corners;
  }

  // Separating axis test between a convex screen polygon and an axis-aligned screen rect
  polygonIntersectsRect(points, left, top, right, bottom) {
    var rect = [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
    var axes = [{ x: 1, y: 0 }, { x: 0, y: 1 }];
    for (var i = 0; i < points.length; i++) {
      var a = points[i], b = points[(i + 1) % points.length];
      if (a.x !== b.x || a.y !== b.y) axes.push({ x: a.y - b.y, y: b.x - a.x });
    }
    var project = (list, axis) => {
      var min = Infinity, max = -Infinity;
      list.forEach(p => { var d = p.x * axis.x + p.y * axis.y; min = Math.min(min, d); max = Math.max(max, d); });
      return { min, max };
    };
    return axes.every(axis => {
      var p = project(points, axis), r = project(rect, axis);
      return p.max >= r.min && r.max >= p.min;
    });
  }

  // Project a world position to 2D screen (client) coordinates, with NDC depth (z > 1 means behind the camera).
  projectToScreen(position) {
    _screenVec.set(position.x, position.y, position.z).project(app.camera);
    return {
      x: (_screenVec.x * 0.5 + 0.5) * app.window.innerWidth,
      y: (-_screenVec.y * 0.5 + 0.5) * app.window.innerHeight,
      z: _screenVec.z
    };
  }

  // Sets the box selection to exactly `objects`, plain multiselect takes the outermost group of grouped blocks instead
  setMultiselectSelection(objects) {
    var action = this.exclusiveAction;
    var isChain = action.purpose === 'chain';
    action.group.members = isChain ? objects.slice() : app.level.getOuterMembers(objects);
    action.selected = isChain ? objects : action.group.getBlocks();
    action.group.updateOutlines();
  }

  unhighlightObject(obj) {
    if (obj._msOriginalColor == null) return;
    obj.setColors(obj._msOriginalColor);
    obj.updateMatrixWorld();
    delete obj._msOriginalColor;
  }

  // ----- Marquee overlay (drawn by LevelEditorOverlay.vue) -----

  updateMarqueeRect(x1, y1, x2, y2) {
    this.marqueeVisible = true;
    window.dispatchEvent(new CustomEvent('setMarquee', { detail: { x1, y1, x2, y2 } }));
  }

  hideMarquee() {
    if (this.marqueeVisible != true) return;
    this.marqueeVisible = false;
    window.dispatchEvent(new CustomEvent('setMarquee', { detail: null }));
  }

  // ----- Ctrl+click: add or remove blocks -----

  // Ctrl+click: toggles a block (or its outermost group) in or out of the selected multiselection, starting one if needed
  toggleMultiselectMember(target) {
    if (target == null || target.isCube !== true || target === app.player) return;
    var group;
    if (this.isMultiselectTransform() && this.exclusiveAction.purpose !== 'chain') {
      group = this.exclusiveAction.group;
      this.confirmMultiselectTransform();
      // A selected stored group acts as a selection of its members, so the toggle never edits the group itself
      if (group.isStoredGroup) {
        var stored = group;
        group = new Multiselection();
        stored.members.forEach(member => group.addMember(member));
      }
    }
    else {
      if (this.canPerformEditorAction() == false) return;
      group = new Multiselection();
      var selected = app.selectedObject;
      if (selected != null && selected.isCube === true && selected !== app.player) group.addMember(selected);
    }

    // The member holding the block leaves (the block itself, or its nested multiselection)
    var member = group.members.find(m => m === target || (m.isMultiselection && m.getBlocks().includes(target)));
    if (member != null) group.removeMember(member);
    else {
      // An outside block joins with its largest group that holds nothing already selected
      var selected = new Set(group.getBlocks());
      var picked = target;
      while (picked.parentGroup != null && picked.parentGroup.getBlocks().some(block => selected.has(block)) == false) picked = picked.parentGroup;
      group.addMember(picked);
    }
    app.level.deselectLevel();
    this.detachControls();
    this.clearCustomPivot(); // switching selection clears any custom pivot
    if (group.getBlocks().length === 0) {
      window.dispatchEvent(new CustomEvent('setSelectedObject'));
      return;
    }
    this.selectMultiselection(group);
  }

  // ----- Stored groups (Ctrl+G / Ctrl+Shift+G) -----

  // Ctrl+G: the selected multiselection becomes a stored group, saved in the level file
  groupSelection() {
    if (this.isMultiselectTransform() == false || this.exclusiveAction.purpose === 'chain') return;
    var selection = this.exclusiveAction.group;
    if (selection.isStoredGroup || selection.members.length < 2) return;
    var members = selection.members.slice();
    this.confirmMultiselectTransform(); // Its edits so far are their own undo step
    var group = app.level.createGroup(members);
    app.levelHistory.save('Grouped objects');
    this.selectMultiselection(group);
  }

  // Ctrl+Shift+G: splits the selected group, or the groups in the selection, one level; their members stay selected
  ungroupSelection() {
    if (this.isMultiselectTransform() == false || this.exclusiveAction.purpose === 'chain') return;
    var selection = this.exclusiveAction.group;
    var groups = selection.isStoredGroup ? [selection] : selection.members.filter(member => member.isStoredGroup);
    if (groups.length === 0) return;
    var members = selection.isStoredGroup ? selection.members.slice() : selection.members.flatMap(member => member.isStoredGroup ? member.members.slice() : [member]);
    this.confirmMultiselectTransform();
    groups.forEach(group => app.level.ungroup(group));
    app.levelHistory.save('Ungrouped objects');
    var next = new Multiselection();
    members.forEach(member => next.addMember(member));
    this.selectMultiselection(next);
  }

  // ----- Transform stage: outlined multiselection + proportional remap -----

  enterMultiselectTransform(group) {
    var action = this.exclusiveAction;
    if (group.isStoredGroup !== true && group.members.length === 1) { // A selection of one member is that member
      var only = group.members[0];
      if (only.isStoredGroup) group = only;
      else return this.selectSingleBlock(only);
    }
    var blocks = group.getBlocks();
    if (blocks.length === 0) return; // nothing captured: stay put
    this.restoreFromPausedRun(blocks); // Before the transform snapshot below

    if (action.group && action.group !== group) {
      action.group.hideOutlines();
      action.group.removeFromParent();
    }
    action.group = group;
    action.selected = blocks;
    this.hideMarquee();

    // Snapshot each object's transform and compute the group's bounding box
    action.originalStats = action.selected.map(obj => ({
      x: obj.position.x, y: obj.position.y, z: obj.position.z,
      rx: obj.rotation.x, ry: obj.rotation.y, rz: obj.rotation.z,
      sx: obj.scale.x, sy: obj.scale.y, sz: obj.scale.z,
      color: obj.color, opacity: obj.getOpacity(), isDeathBlock: obj.getDeathBlock() // Restored on cancel
    }));
    action.groupBox = this.getGroupBox(blocks, group.boxRotation || 0);
    // Nested stored groups turn with the selection too
    action.groupRotations = this.collectNestedStoredGroups(group).map(member => ({ group: member, rotation: member.boxRotation || 0 }));

    // Preserve the pre-transform history point so confirm/cancel always resolve to one clean entry.
    if (action.historyIndex == null) action.historyIndex = app.levelHistory.historyIndex;
    if (action.dataSnapshot == null) action.dataSnapshot = { blocks: blocks, data: blocks.map(obj => JSON.stringify(obj.toJSON())) };

    this.placeGroupOnBox(group, action.groupBox);

    // Advance the stage before attaching so attachControls() correctly treats this as the selected multiselection
    // (isMultiselectTransform() must already be true here, or a custom pivot would wrongly route it through the pivot proxy).
    this.setExclusiveActionStage('transform');
    action.confirm = () => this.confirmMultiselectTransform();
    action.cancel = () => this.cancelMultiselectTransform();

    // Select it so the transform gizmo attaches.
    this.setHoverPreviewObject(null); // The group's gizmo replaces any hover attach
    app.level.deselectLevel();
    app.selectedObject = group;
    this.attachControls(group);
    this.setOrbitLeftEnabled(true); // left-drag pans; the gizmo captures its handles

    window.dispatchEvent(new CustomEvent('setSelectedObject', { detail: group }));
    this.updateRender();
  }

  // Ends the multiselect and selects one block on its own
  selectSingleBlock(block) {
    this.confirmMultiselectTransform();
    app.selectedObject = block;
    block.select(true);
    this.attachControls(block);
    window.dispatchEvent(new CustomEvent('setSelectedObject', { detail: block }));
  }

  // Bounding box of blocks, measured in the frame `rotation` turns, centred on the custom pivot if one is set
  getGroupBox(blocks, rotation = 0) {
    var cos = Math.cos(rotation), sin = Math.sin(rotation);
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    blocks.forEach(obj => {
      // Block extents stay the block's own: members turned with the group are axis-aligned in this frame
      var x = rotation === 0 ? obj.position.x : cos * obj.position.x + sin * obj.position.y;
      var y = rotation === 0 ? obj.position.y : cos * obj.position.y - sin * obj.position.x;
      minX = Math.min(minX, x - 0.5 * Math.abs(obj.scale.x));
      maxX = Math.max(maxX, x + 0.5 * Math.abs(obj.scale.x));
      minY = Math.min(minY, y - 0.5 * Math.abs(obj.scale.y));
      maxY = Math.max(maxY, y + 0.5 * Math.abs(obj.scale.y));
      minZ = Math.min(minZ, obj.position.z - 0.5 * Math.abs(obj.scale.z));
      maxZ = Math.max(maxZ, obj.position.z + 0.5 * Math.abs(obj.scale.z));
    });
    var box = {
      midX: 0.5 * (minX + maxX), midY: 0.5 * (minY + maxY), midZ: 0.5 * (minZ + maxZ),
      boxX: (maxX - minX) || app.BOX_SIZE, boxY: (maxY - minY) || app.BOX_SIZE, boxZ: (maxZ - minZ) || app.BOX_SIZE,
      rotation: rotation // Where the box (and so every member's own rotation) already stands before this session turns it
    };

    // The centre goes back to world space, since that is where the gizmo sits
    if (rotation !== 0) {
      var worldX = cos * box.midX - sin * box.midY;
      box.midY = sin * box.midX + cos * box.midY;
      box.midX = worldX;
    }

    // A custom pivot (".") overrides the group's rotation center by moving the multiselection itself there -
    // scale/translate for this transform session become relative to it too (documented tradeoff, see keybinds.md "." details).
    if (this.customPivot != null) {
      box.midX = this.customPivot.x;
      box.midY = this.customPivot.y;
      box.midZ = this.customPivot.z;
    }
    return box;
  }

  // Puts a multiselection's gizmo transform on its box and outlines it
  placeGroupOnBox(group, box) {
    group.position.set(box.midX, box.midY, box.midZ);
    group.rotation.set(0, 0, box.rotation || 0); // A stored group comes back turned the way it was left
    group.scale.set(box.boxX, box.boxY, box.boxZ);
    app.scene.add(group);
    group.updateMatrixWorld();
    group.showOutlines(app.scene);
  }

  // Remap every selected object from the multiselection's transform: scale by box factors, rotate, then translate.
  updateGroupTransform() {
    var action = this.exclusiveAction;
    if (this.isMultiselectTransform() == false) return;
    var ctrl = action.group;
    if (ctrl == null) return;
    var box = action.groupBox;

    var scaleMode = action.scaleMode || 'free';
    var factors = this.lockScaleFactors({ x: ctrl.scale.x / box.boxX, y: ctrl.scale.y / box.boxY, z: ctrl.scale.z / box.boxZ }, scaleMode, this.getDraggedScaleHandle());
    var factorX = factors.x, factorY = factors.y, factorZ = factors.z;

    // Keep the selection box's own displayed scale in sync with the locked factors, not just the raw drag.
    if (scaleMode !== 'free') {
      ctrl.setScale({ x: box.boxX * factorX, y: box.boxY * factorY, z: box.boxZ * factorZ });
      ctrl.updateMatrixWorld();
    }

    // Only this session's turn past where the box already stood, so a remembered rotation is never applied twice
    var spin = { x: ctrl.rotation.x, y: ctrl.rotation.y, z: ctrl.rotation.z - box.rotation };
    if (ctrl.isStoredGroup) ctrl.boxRotation = ctrl.rotation.z; // The group remembers the rotation it is left at
    if (action.groupRotations) action.groupRotations.forEach(entry => entry.group.boxRotation = entry.rotation + spin.z);

    for (var i = 0; i < action.selected.length; i++) {
      var obj = action.selected[i];
      var o = action.originalStats[i];

      var baseX = o.x - box.midX, baseY = o.y - box.midY, baseZ = o.z - box.midZ;
      var scaled = this.scaleGroupOffset(baseX, baseY, baseZ, factors, box.rotation);
      var rel = this.rotatePointForGroup(scaled[0], scaled[1], scaled[2], spin);
      // A flipped block's local Z is mirrored, so the group's Z rotation has to turn it the other way (see applyFlip)
      var spinZ = this.isFlipMirrored(o.rx, o.ry) ? -spin.z : spin.z;

      obj.setScale({ x: o.sx * factorX, y: o.sy * factorY, z: o.sz * factorZ }, true);
      obj.setRotation({ x: o.rx + spin.x, y: o.ry + spin.y, z: o.rz + spinZ }, true);
      obj.setPosition({
        x: this.groupTransformedCoord(o.x, baseX, rel[0], ctrl.position.x - box.midX),
        y: this.groupTransformedCoord(o.y, baseY, rel[1], ctrl.position.y - box.midY),
        z: this.groupTransformedCoord(o.z, baseZ, rel[2], ctrl.position.z - box.midZ)
      }, true);
      obj.updateMatrixWorld();
      obj.updateHelper();
    }
    this.updateRender();
  }

  // Restore every selected object to its snapshot (used on cancel).
  revertGroupTransform() {
    var action = this.exclusiveAction;
    if (action == null || action.originalStats == null) return;
    // Back to the rotations they were selected at
    if (action.group?.isStoredGroup && action.groupBox) action.group.boxRotation = action.groupBox.rotation;
    if (action.groupRotations) action.groupRotations.forEach(entry => entry.group.boxRotation = entry.rotation);
    for (var i = 0; i < action.selected.length; i++) {
      var obj = action.selected[i];
      var o = action.originalStats[i];
      obj.setScale({ x: o.sx, y: o.sy, z: o.sz }, true);
      obj.setRotation({ x: o.rx, y: o.ry, z: o.rz }, true);
      obj.setPosition({ x: o.x, y: o.y, z: o.z }, true);
      if (obj.color !== o.color) obj.setColors(o.color);
      if (obj.getOpacity() !== o.opacity) obj.setOpacity(o.opacity);
      if (obj.getDeathBlock() !== o.isDeathBlock) obj.setDeathBlock(o.isDeathBlock);
      obj.updateMatrixWorld();
      obj.updateHelper();
    }
  }

  // Rotate a point by the given Euler angles: apply Z, then Y, then X.
  rotatePointForGroup(x, y, z, rotation) {
    var cos, sin, nx, ny, nz;
    cos = Math.cos(rotation.z); sin = Math.sin(rotation.z);
    nx = cos * x - sin * y; ny = sin * x + cos * y; x = nx; y = ny;
    cos = Math.cos(rotation.y); sin = Math.sin(rotation.y);
    nx = cos * x + sin * z; nz = -sin * x + cos * z; x = nx; z = nz;
    cos = Math.cos(rotation.x); sin = Math.sin(rotation.x);
    ny = cos * y - sin * z; nz = sin * y + cos * z; y = ny; z = nz;
    return [x, y, z];
  }

  // Every stored group nested inside a selection, so a turn on the whole reaches their remembered rotation
  collectNestedStoredGroups(group) {
    var found = [];
    var visit = member => member.members.forEach(child => {
      if (child.isMultiselection !== true) return;
      if (child.isStoredGroup) found.push(child);
      visit(child);
    });
    visit(group);
    return found;
  }

  // Scales a box-relative offset along the group's own axes; an untouched scale returns the offset unchanged
  scaleGroupOffset(x, y, z, factors, rotation) {
    if (factors.x === 1 && factors.y === 1 && factors.z === 1) return [x, y, z];
    if (!rotation) return [factors.x * x, factors.y * y, factors.z * z];
    var local = this.rotatePointForGroup(x, y, z, { x: 0, y: 0, z: -rotation });
    return this.rotatePointForGroup(factors.x * local[0], factors.y * local[1], factors.z * local[2], { x: 0, y: 0, z: rotation });
  }

  // A block coordinate under the group's transform: adding the net change keeps untouched axes bit-exact
  groupTransformedCoord(original, base, rotated, delta) {
    var change = rotated - base + delta;
    return change === 0 ? original : original + change;
  }

  // Whether a block's flips mirror its local Z, reversing a Z rotation applied on top of them (see applyFlip)
  isFlipMirrored(rotationX, rotationY) {
    return (Math.cos(rotationX) < 0) !== (Math.cos(rotationY) < 0);
  }

  // Whether the session edited its blocks
  hasMultiselectChanged(action) {
    if (action.changed) return true;
    var snapshot = action.dataSnapshot;
    if (snapshot == null) return false;
    return snapshot.blocks.some((obj, i) => JSON.stringify(obj.toJSON()) !== snapshot.data[i]);
  }

  confirmMultiselectTransform() {
    // Objects are already at their transformed positions - remove the multiselection, leaving its blocks as they are, and collapse history into one entry.
    var action = this.exclusiveAction;
    var idx = action.historyIndex;
    var changed = this.hasMultiselectChanged(action);
    this.cleanupMultiselect();
    if (idx != null) {
      this.truncateHistory(idx);
      if (changed) app.levelHistory.save('Multiselect transform');
    }
  }

  // A starting playtest ends any multiselect: a transformed selection keeps its edits, a box select or chain staging is dropped
  endMultiselectForPlaytest() {
    if (this.exclusiveAction?.name !== 'multiselect') return;
    if (this.isMultiselectTransform() && this.exclusiveAction.purpose !== 'chain') this.confirmMultiselectTransform();
    else this.cancelAction();
  }

  cancelMultiselectTransform() {
    var action = this.exclusiveAction;
    var idx = action.historyIndex;
    this.revertGroupTransform();
    this.cleanupMultiselect();
    if (idx != null) this.truncateHistory(idx); // back to the pre-transform state
  }

  // Scale lock in use: the multiselection's, a single block's, or null during other actions
  getScaleMode() {
    if (this.isMultiselectTransform()) return this.exclusiveAction.scaleMode || 'free';
    return this.exclusiveAction == null ? this.blockScaleMode : null;
  }

  // S again in scale mode: cycles the scale lock of the multiselection or of single blocks
  cycleScaleMode() {
    var mode = this.getScaleMode();
    if (mode == null) return;
    var modes = ['free', 'xy-locked', 'xyz-locked'];
    var next = modes[(modes.indexOf(mode) + 1) % modes.length];
    if (this.isMultiselectTransform()) {
      this.exclusiveAction.scaleMode = next;
      this.updateGroupTransform();
    }
    else this.blockScaleMode = next;
  }

  // The gizmo handle a scale drag is holding, null when nothing is being dragged (`axis` is also set on plain hover)
  getDraggedScaleHandle() {
    return this.controlsTransform.dragging ? (this.controlsTransform.axis || null) : null;
  }

  // Scale factors under a lock: the dragged axis drives the locked ones, taken from the gizmo handle (see drivingScaleFactor)
  lockScaleFactors(factors, mode, handle = null) {
    var { x, y, z } = factors;
    if (mode === 'xy-locked') {
      var xy = this.drivingScaleFactor([[x, 'X'], [y, 'Y']], handle);
      return { x: xy, y: xy, z };
    }
    if (mode === 'xyz-locked') {
      var drive = this.drivingScaleFactor([[x, 'X'], [y, 'Y'], [z, 'Z']], handle);
      return { x: drive, y: drive, z: drive };
    }
    return { x, y, z };
  }

  // The factor a lock follows: among the handle's own axes, the one furthest from 1
  drivingScaleFactor(entries, handle) {
    var dragged = handle == null ? [] : entries.filter(entry => handle.includes(entry[1]));
    var pool = dragged.length > 0 ? dragged : entries;
    var best = pool[0][0];
    for (var i = 1; i < pool.length; i++) {
      if (Math.abs(pool[i][0] - 1) > Math.abs(best - 1)) best = pool[i][0];
    }
    return best;
  }

  // Applies the single-block scale lock to a scale drag or arrow step, relative to the size at its start
  applyBlockScaleLock(object) {
    var start = object?.scale0;
    if (this.blockScaleMode === 'free' || this.exclusiveAction != null || start == null || object.isMultiselection) return;
    var factors = this.lockScaleFactors({ x: object.scale.x / start.x, y: object.scale.y / start.y, z: object.scale.z / start.z }, this.blockScaleMode, this.getDraggedScaleHandle());
    object.scale.set(start.x * factors.x, start.y * factors.y, start.z * factors.z);
    object.updateMatrixWorld();
  }

  deleteMultiselectGroup() {
    var action = this.exclusiveAction;
    var idx = action.historyIndex;
    action.selected.forEach(obj => app.level.removeObject(obj, true));
    action.selected = [];
    action.originalStats = null;
    action.group.members = [];
    this.cleanupMultiselect();
    if (idx != null) {
      this.truncateHistory(idx);
      app.levelHistory.save('Deleted group');
    }
  }

  duplicateMultiselectGroup() {
    var action = this.exclusiveAction;

    // Duplicate each selected object; the offset copies, grouped like the originals, become a multiselection of their own with a fresh transform stage.
    var copies = action.selected.map(obj => app.level.duplicateObject(obj));
    var copyGroup = app.level.copyGroups(action.group, new Map(action.selected.map((obj, i) => [obj, copies[i]])));
    copies.forEach(copy => {
      copy.setPosition({
        x: copy.position.x + this.duplicateOffset.x,
        y: copy.position.y + this.duplicateOffset.y,
        z: copy.position.z
      }, true);
      copy.updateMatrixWorld();
      copy.updateHelper();
    });
    action.changed = true;
    app.level.deselectLevel();
    this.enterMultiselectTransform(copyGroup);
  }

  // "D" held mid-drag: stamp a duplicate at the current location without interrupting the live drag or applying an offset.
  stampMultiselectGroupDuplicate() {
    var action = this.exclusiveAction;
    var copies = action.selected.map(obj => app.level.duplicateObject(obj));
    app.level.copyGroups(action.group, new Map(action.selected.map((obj, i) => [obj, copies[i]]))); // Stamped copies keep the grouping
    action.changed = true;
    this.updateRender();
  }

  truncateHistory(index) {
    app.levelHistory.history.length = index + 1;
    app.levelHistory.historyIndex = index;
  }

  isSnapped() {
    var distance = this.down.distanceTo(this.move);
    return distance < this.snap;
  }

  // ============================== "," Vertex/end snapping ==============================

  // ",": cycles vertex/end snapping mode 'normal' -> 'vertex' -> 'centre' -> 'vertex-edge' -> 'normal' (see keybinds.md).
  // 'vertex': only vertex-vertex matching. 'centre': only end-centre-to-end-centre matching. 'vertex-edge': vertices
  // onto other blocks' edges (a vertex is just an edge endpoint, with no preference) and onto the custom pivot. Never two at once.
  cycleSnapMode() {
    this.setSnapMode(this.snapMode === 'normal' ? 'vertex' : this.snapMode === 'vertex' ? 'centre' : this.snapMode === 'centre' ? 'vertex-edge' : 'normal');
  }

  setSnapMode(mode) {
    this.snapMode = mode;
    window.dispatchEvent(new CustomEvent('snapModeChanged', { detail: { mode: this.snapMode } }));
  }

  // ============================== Movement constraints for snapping ==============================
  // A constraint is { axes: 'X'|'XY'|... } for a gizmo handle, or { direction } for a Shift-locked putty drag; null is free.

  // The axes a translate gizmo drag can move along, or null when the free (centre) handle is dragged
  getTranslateAxes() {
    var axis = this.controlsTransform.axis;
    return axis == null || axis === 'XYZ' ? null : { axes: axis };
  }

  // The world-space line a Shift-held (lockRotation) putty drag is confined to - PuttyControls anchors a line drag on pointA
  getPuttyDragLine(pointObj) {
    var putty = this.controlsPutty;
    if (pointObj == null || putty.object == null) return null;
    var a = putty.pointA.getWorldPosition(new Vector3());
    var b = putty.pointB.getWorldPosition(new Vector3());
    var direction = b.clone().sub(a);
    if (direction.lengthSq() < 1e-12) return null;
    return { direction: direction.normalize(), anchor: pointObj === putty.pointA ? b : a };
  }

  // The constraint currently limiting a putty drag, or null while rotation is free
  getPuttyConstraint() {
    return this.controlsPutty.lockRotation ? this.puttyLine : null;
  }

  // Distance between two points measured only along what the drag can move, so a candidate that's only near on a frozen axis doesn't win
  constrainedDistance(from, to, constraint) {
    var dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    if (constraint == null) return Math.hypot(dx, dy, dz);
    if (constraint.direction) return Math.abs(dx * constraint.direction.x + dy * constraint.direction.y + dz * constraint.direction.z);
    return Math.hypot(constraint.axes.includes('X') ? dx : 0, constraint.axes.includes('Y') ? dy : 0, constraint.axes.includes('Z') ? dz : 0);
  }

  // `to` pulled back to what the drag can actually reach from `from`: frozen axes keep `from`'s value, a locked putty drag stays on its line
  constrainPoint(from, to, constraint) {
    var delta = new Vector3(to.x - from.x, to.y - from.y, to.z - from.z);
    if (constraint != null) {
      if (constraint.direction) { var along = delta.dot(constraint.direction); delta.copy(constraint.direction).multiplyScalar(along); }
      else delta.set(constraint.axes.includes('X') ? delta.x : 0, constraint.axes.includes('Y') ? delta.y : 0, constraint.axes.includes('Z') ? delta.z : 0);
    }
    return new Vector3(from.x + delta.x, from.y + delta.y, from.z + delta.z);
  }

  // Nearest vertex/end-center among every other block, within a tolerance relative to grid size; null if none in range.
  // Candidates are restricted to `this.snapMode`: only vertices when 'vertex', only end-candidates when 'centre',
  // the closest point on each edge (plus the custom pivot) when 'vertex-edge'.
  // ignoreZ: exclude Z from the distance/tolerance check (for callers that don't want the matched Z, e.g. snapPoint
  // with snapZ=false) - otherwise a fixed build-height point would consume the whole tolerance in Z alone.
  // constraint: limits which coordinates the caller can move, so the nearest candidate is ranked along those only.
  snapToNearestVertex(point, exclude, ignoreZ = false, constraint = null) {
    var tolerance = app.BOX_SIZE * 0.5; // reasonable snap radius relative to the grid unit
    var best = null, bestDist = tolerance;
    var children = app.level.children;
    for (var i = 0; i < children.length; i++) {
      var obj = children[i];
      if (obj.isCube !== true || obj === app.player || obj === exclude) continue;
      var candidates;
      if (this.snapMode === 'vertex') candidates = app.util.getBlockEndPoints(obj).vertices;
      else if (this.snapMode === 'centre') candidates = app.util.getBlockEndCandidates(obj).points;
      else if (this.snapMode === 'vertex-edge') candidates = app.util.getBlockEdges(obj).map(e => this.closestPointOnSegmentForDrag(point, e[0], e[1], ignoreZ, constraint));
      else candidates = [];
      for (var j = 0; j < candidates.length; j++) {
        var c = candidates[j];
        var d = ignoreZ ? Math.hypot(point.x - c.x, point.y - c.y) : Math.hypot(point.x - c.x, point.y - c.y, point.z - c.z);
        var rank = constraint == null ? d : this.constrainedDistance(point, c, constraint); // A constrained drag ranks along what it can move
        if (rank < bestDist && this.isSnapInReach(d, tolerance, constraint)) { bestDist = rank; best = c; }
      }
    }
    // The custom pivot counts as a vertex in vertex-edge mode
    if (this.snapMode === 'vertex-edge' && this.customPivot != null) {
      var pivot = new Vector3(this.customPivot.x, this.customPivot.y, this.customPivot.z);
      var dp = ignoreZ ? Math.hypot(point.x - pivot.x, point.y - pivot.y) : Math.hypot(point.x - pivot.x, point.y - pivot.y, point.z - pivot.z);
      var rankp = constraint == null ? dp : this.constrainedDistance(point, pivot, constraint);
      if (rankp < bestDist && this.isSnapInReach(dp, tolerance, constraint)) { bestDist = rankp; best = pivot; }
    }
    return best;
  }

  // Closest point on the segment a-b to `point`; ignoreZ solves it in the XY plane and keeps the point's own z
  // The spot on edge a-b a line-locked drag can actually reach: the point on the segment closest to the line the
  // drag is confined to (through `point`), not the one closest to where the block sits now. Falls back to the plain
  // nearest point when there is no line constraint, or the edge runs parallel to it.
  closestPointOnSegmentForDrag(point, a, b, ignoreZ, constraint) {
    if (constraint == null || constraint.direction == null) return this.closestPointOnSegment(point, a, b, ignoreZ);
    var dir = constraint.direction;
    var edge = new Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
    var from = new Vector3(point.x - a.x, point.y - a.y, point.z - a.z);
    var denominator = Math.pow(edge.dot(dir), 2) - edge.lengthSq();
    if (Math.abs(denominator) < 1e-9) return this.closestPointOnSegment(point, a, b, ignoreZ);
    var t = (from.dot(dir) * edge.dot(dir) - from.dot(edge)) / denominator;
    t = Math.min(1, Math.max(0, t));
    return new Vector3(a.x + edge.x * t, a.y + edge.y * t, a.z + edge.z * t);
  }

  // Whether a candidate is close enough to snap to. A line-locked drag can never close the gap perpendicular to its
  // line, so only how far it must travel along the line counts (that is the rank) - every other drag uses full distance.
  isSnapInReach(distance, tolerance, constraint) {
    if (constraint != null && constraint.direction != null) return true;
    return distance < tolerance;
  }

  closestPointOnSegment(point, a, b, ignoreZ = false) {
    var abx = b.x - a.x, aby = b.y - a.y, abz = ignoreZ ? 0 : b.z - a.z;
    var lengthSq = abx * abx + aby * aby + abz * abz;
    if (lengthSq < 1e-12) return new Vector3(a.x, a.y, ignoreZ ? point.z : a.z);
    var t = (point.x - a.x) * abx + (point.y - a.y) * aby + (ignoreZ ? 0 : (point.z - a.z) * abz);
    t = Math.min(1, Math.max(0, t / lengthSq));
    return new Vector3(a.x + abx * t, a.y + aby * t, ignoreZ ? point.z : a.z + abz * t);
  }

  // Closest vertex/end-centre PAIR between `obj`'s own 8 vertices/6 end-centres and every other block's -
  // restricted to the current `this.snapMode`: only the vertex-vertex pass runs in 'vertex' mode, only the
  // centre-centre pass runs in 'centre' mode (never both), within a tolerance relative to grid size; null if
  // none in range. Shared by translate/Q-drag/scale vertex snapping (see keybinds.md ",").
  // constraint: limits which coordinates the caller can move, so the closest pair is ranked along those only.
  closestVertexSnapMatch(obj, constraint = null) {
    var tolerance = app.BOX_SIZE * 0.5; // reasonable snap radius relative to the grid unit
    var matchVertices = this.snapMode === 'vertex';
    var matchCentres = this.snapMode === 'centre';
    var matchEdges = this.snapMode === 'vertex-edge'; // The block's vertices against other blocks' edges
    var moving = matchVertices || matchEdges ? app.util.getBlockEndPoints(obj) : null;
    var movingEnds = matchCentres ? app.util.getBlockEndCandidates(obj) : null;
    var movingVertices = matchVertices || matchEdges ? moving.vertices.map((p, i) => ({ point: p, local: moving.localVertices[i] })) : [];
    var movingCentres = matchCentres ? movingEnds.points.map((p, i) => ({ point: p, local: movingEnds.locals[i] })) : [];
    var movingEdges = matchEdges ? app.util.getBlockEdges(obj) : []; // The block's own edges, against other blocks' vertices
    var movingInverse = matchEdges ? obj.quaternion.clone().invert() : null; // Back into the local point scale snapping needs

    var best = null, bestDist = tolerance;
    var children = app.level.children;
    for (var i = 0; i < children.length; i++) {
      var other = children[i];
      if (other.isCube !== true || other === app.player || other === obj) continue;

      if (matchEdges) {
        var edges = app.util.getBlockEdges(other);
        for (var e = 0; e < edges.length; e++) {
          for (var mv = 0; mv < movingVertices.length; mv++) {
            var mvc = movingVertices[mv];
            var ep = this.closestPointOnSegmentForDrag(mvc.point, edges[e][0], edges[e][1], false, constraint);
            var de = Math.hypot(mvc.point.x - ep.x, mvc.point.y - ep.y, mvc.point.z - ep.z);
            var rankE = constraint == null ? de : this.constrainedDistance(mvc.point, ep, constraint);
            if (rankE < bestDist && this.isSnapInReach(de, tolerance, constraint)) { bestDist = rankE; best = { moving: mvc.point, local: mvc.local, target: ep }; }
          }
        }
        // The other way round: one of this block's own edges onto one of the other block's vertices
        var corners = app.util.getBlockEndPoints(other).vertices;
        for (var me = 0; me < movingEdges.length; me++) {
          for (var tv = 0; tv < corners.length; tv++) {
            var mep = this.closestPointOnSegment(corners[tv], movingEdges[me][0], movingEdges[me][1]);
            var dv = Math.hypot(mep.x - corners[tv].x, mep.y - corners[tv].y, mep.z - corners[tv].z);
            var rankV = constraint == null ? dv : this.constrainedDistance(mep, corners[tv], constraint);
            if (rankV < bestDist && this.isSnapInReach(dv, tolerance, constraint)) {
              bestDist = rankV;
              best = { moving: mep, local: new Vector3(mep.x - obj.position.x, mep.y - obj.position.y, mep.z - obj.position.z).applyQuaternion(movingInverse), target: corners[tv] };
            }
          }
        }
      }
      if (matchVertices) {
        var points = app.util.getBlockEndPoints(other);
        for (var m = 0; m < movingVertices.length; m++) {
          var mc = movingVertices[m];
          for (var t = 0; t < points.vertices.length; t++) {
            var tp = points.vertices[t];
            var d = Math.hypot(mc.point.x - tp.x, mc.point.y - tp.y, mc.point.z - tp.z);
            var rank = constraint == null ? d : this.constrainedDistance(mc.point, tp, constraint); // A constrained drag ranks along what it can move
            if (rank < bestDist && this.isSnapInReach(d, tolerance, constraint)) { bestDist = rank; best = { moving: mc.point, local: mc.local, target: tp }; }
          }
        }
      }
      if (matchCentres) {
        var otherEnds = app.util.getBlockEndCandidates(other);
        for (var c = 0; c < movingCentres.length; c++) {
          var mcc = movingCentres[c];
          for (var t2 = 0; t2 < otherEnds.points.length; t2++) {
            var tp2 = otherEnds.points[t2];
            var d2 = Math.hypot(mcc.point.x - tp2.x, mcc.point.y - tp2.y, mcc.point.z - tp2.z);
            var rank2 = constraint == null ? d2 : this.constrainedDistance(mcc.point, tp2, constraint);
            if (rank2 < bestDist && this.isSnapInReach(d2, tolerance, constraint)) { bestDist = rank2; best = { moving: mcc.point, local: mcc.local, target: tp2 }; }
          }
        }
      }
    }
    // The custom pivot counts as a vertex in vertex-edge mode
    if (matchEdges && this.customPivot != null) {
      var pivotPoint = new Vector3(this.customPivot.x, this.customPivot.y, this.customPivot.z);
      for (var p = 0; p < movingVertices.length; p++) {
        var mp = movingVertices[p];
        var dp = Math.hypot(mp.point.x - pivotPoint.x, mp.point.y - pivotPoint.y, mp.point.z - pivotPoint.z);
        var rankP = constraint == null ? dp : this.constrainedDistance(mp.point, pivotPoint, constraint);
        if (rankP < bestDist && this.isSnapInReach(dp, tolerance, constraint)) { bestDist = rankP; best = { moving: mp.point, local: mp.local, target: pivotPoint }; }
      }
    }
    return best;
  }

  // Vertex snap for the FAR end of an in-progress thin-build strip (centre snap is handled in thinStripEnd).
  // Builds a virtual block descriptor for what the strip would look like at the given origin/end, considers
  // only its far-end vertices (local x > 0 - the end actually being dragged, not the fixed origin end), and
  // returns the world-space delta needed to align the closest vertex match, or null if none in range.
  closestTypedFarEndSnap(originX, originY, endX, endY, z, width, exclude) {
    var length = Math.hypot(endX - originX, endY - originY);
    var angle = Math.atan2(endY - originY, endX - originX);
    var centerX = 0.5 * (originX + endX), centerY = 0.5 * (originY + endY);

    var virtual = {
      position: new Vector3(centerX, centerY, z),
      scale: { x: length, y: width, z: width },
      rotation: new Euler(0, 0, angle, 'XYZ')
    };
    var vPoints = app.util.getBlockEndPoints(virtual);
    var farVertices = vPoints.vertices.filter((p, i) => vPoints.localVertices[i].x > 0);

    var tolerance = app.BOX_SIZE * 0.5;
    var best = null, bestDist = tolerance;
    var children = app.level.children;
    for (var i = 0; i < children.length; i++) {
      var other = children[i];
      if (other.isCube !== true || other === app.player || other === exclude) continue;

      // 'vertex-edge' matches the same far-end vertices against the other block's edges instead of its vertices
      var targets = this.snapMode === 'vertex-edge' ? app.util.getBlockEdges(other) : app.util.getBlockEndPoints(other).vertices;
      for (var v = 0; v < farVertices.length; v++) {
        for (var t = 0; t < targets.length; t++) {
          var target = Array.isArray(targets[t]) ? this.closestPointOnSegment(farVertices[v], targets[t][0], targets[t][1]) : targets[t];
          var d = farVertices[v].distanceTo(target);
          if (d < bestDist) { bestDist = d; best = target.clone().sub(farVertices[v]); }
        }
      }
    }
    // The custom pivot counts as a vertex in vertex-edge mode
    if (this.snapMode === 'vertex-edge' && this.customPivot != null) {
      var pivotPoint = new Vector3(this.customPivot.x, this.customPivot.y, this.customPivot.z);
      for (var p = 0; p < farVertices.length; p++) {
        var dp = farVertices[p].distanceTo(pivotPoint);
        if (dp < bestDist) { bestDist = dp; best = pivotPoint.clone().sub(farVertices[p]); }
      }
    }
    return best; // a Vector3 delta, or null
  }

  // Vertex/end-centre snap for a rigid translate (position only, no scale/rotation change) - considers every one of
  // `obj`'s own vertices/end-centres against every other block's, and snaps to whichever pair is closest.
  // Shared by the translate gizmo and Q drag-to-move (see keybinds.md ",").
  // constraint: an axis-limited gizmo handle or Shift-locked putty line only moves the block along what it allows.
  applyClosestVertexSnap(obj, constraint = null) {
    var match = this.closestVertexSnapMatch(obj, constraint);
    if (match == null) return;
    var moved = this.constrainPoint(obj.position, {
      x: obj.position.x + (match.target.x - match.moving.x),
      y: obj.position.y + (match.target.y - match.moving.y),
      z: obj.position.z + (match.target.z - match.moving.z)
    }, constraint);
    obj.setPosition({ x: moved.x, y: moved.y, z: moved.z });
    obj.updateMatrixWorld();
    obj.updateHelper();
  }

  // Vertex/end-centre snap for a scale drag: TransformControls scale is symmetric about the object's own center, so a
  // matched vertex/end-centre is corrected by adjusting scale (not position), doubled since both sides of center move
  // oppositely, along whichever local axes the matched point actually extends along, gated to the axis/axes of the
  // active gizmo handle so snapping doesn't touch axes the user isn't dragging (see keybinds.md ",").
  applyVertexSnapToScale(obj) {
    var match = this.closestVertexSnapMatch(obj);
    if (match == null) return;

    var deltaWorld = new Vector3(match.target.x - match.moving.x, match.target.y - match.moving.y, match.target.z - match.moving.z);
    var deltaLocal = deltaWorld.applyQuaternion(obj.quaternion.clone().invert());
    var local = match.local;
    var axis = this.controlsTransform.axis || 'XYZ';

    if (local.x !== 0 && axis.includes('X')) obj.scale.x += 2 * deltaLocal.x * Math.sign(local.x);
    if (local.y !== 0 && axis.includes('Y')) obj.scale.y += 2 * deltaLocal.y * Math.sign(local.y);
    if (local.z !== 0 && axis.includes('Z')) obj.scale.z += 2 * deltaLocal.z * Math.sign(local.z);

    obj.updateMatrixWorld();
    obj.updateHelper();
  }

  // The world axis a rotate gizmo drag turns around, or null for the screen-space handles ('E'/'XYZE'), which have no fixed one
  getRotationAxis() {
    var axis = this.controlsTransform.axis;
    if (axis === 'X') return new Vector3(1, 0, 0);
    if (axis === 'Y') return new Vector3(0, 1, 0);
    if (axis === 'Z') return new Vector3(0, 0, 1);
    return null;
  }

  // How far the current rotate drag has turned the gizmo object around `axis` since the drag started
  rotationDragAngle(axis) {
    var object = this.controlsTransform.object;
    if (object == null || this.rotationDragStart == null) return 0;
    var delta = object.quaternion.clone().multiply(this.rotationDragStart.clone().invert());
    return 2 * Math.atan2(new Vector3(delta.x, delta.y, delta.z).dot(axis), delta.w); // The drag only turns around `axis`
  }

  // Turn around `axis` through `centre` that brings `moving` onto `target`, or null when a rotation can't reach it:
  // it cannot slide a point along the axis, nor change how far it sits from the centre (tolerance allows a near miss).
  rotationAngleToPoint(moving, target, centre, axis, tolerance) {
    var from = new Vector3(moving.x - centre.x, moving.y - centre.y, moving.z - centre.z);
    var to = new Vector3(target.x - centre.x, target.y - centre.y, target.z - centre.z);
    if (Math.abs(from.dot(axis) - to.dot(axis)) > tolerance) return null;
    var fromFlat = from.projectOnPlane(axis), toFlat = to.projectOnPlane(axis);
    if (Math.abs(fromFlat.length() - toFlat.length()) > tolerance) return null;
    if (fromFlat.lengthSq() < 1e-9 || toFlat.lengthSq() < 1e-9) return null;
    var angle = fromFlat.angleTo(toFlat);
    return _vectorCross.crossVectors(fromFlat, toFlat).dot(axis) < 0 ? -angle : angle;
  }

  // Turns that land `moving` on the segment a-b: the point sweeps a circle around the axis, so the landing spots are
  // where that circle crosses the segment - a quadratic in the segment parameter, each root checked like a point.
  rotationAnglesToSegment(moving, a, b, centre, axis, tolerance) {
    var radius = new Vector3(moving.x - centre.x, moving.y - centre.y, moving.z - centre.z).projectOnPlane(axis).length();
    var dir = new Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
    var dirFlat = dir.clone().projectOnPlane(axis);
    var startFlat = new Vector3(a.x - centre.x, a.y - centre.y, a.z - centre.z).projectOnPlane(axis);
    var qa = dirFlat.lengthSq();
    if (qa < 1e-9) return []; // An edge parallel to the axis is covered by its endpoints
    var qb = 2 * startFlat.dot(dirFlat), qc = startFlat.lengthSq() - radius * radius;
    var disc = qb * qb - 4 * qa * qc;
    if (disc < 0) return []; // The circle misses the segment's line entirely
    var root = Math.sqrt(disc);
    var angles = [];
    for (var s = -1; s <= 1; s += 2) {
      var t = (-qb + s * root) / (2 * qa);
      if (t < 0 || t > 1) continue;
      var angle = this.rotationAngleToPoint(moving, { x: a.x + dir.x * t, y: a.y + dir.y * t, z: a.z + dir.z * t }, centre, axis, tolerance);
      if (angle != null) angles.push(angle);
    }
    return angles;
  }

  // Keeps whichever turn is smaller, dropping ones out of angular reach and the one that only undoes the drag
  betterRotationSnap(best, angle, reach, dragged) {
    if (angle == null || Math.abs(angle) > reach) return best;
    if (Math.abs(angle + dragged) < 1e-4) return best; // Would put it back where the drag started - never stick there
    if (best != null && Math.abs(best) <= Math.abs(angle)) return best;
    return angle;
  }

  // Smallest turn around `axis` through `centre` that lands one of `movingPoints` on a snap target of the current
  // mode, within the gizmo's own angular step - so the block turns freely and only snaps once an alignment is in
  // reach, however far away the other block is. Targets are vertices ('vertex'), end-centres ('centre'), or edges
  // and their endpoints ('vertex-edge'); `exclude` are the blocks doing the moving (see keybinds.md ",").
  closestRotationSnapAngle(movingPoints, exclude, centre, axis, dragged) {
    var tolerance = app.BOX_SIZE * 0.5; // reasonable snap radius relative to the grid unit
    var reach = this.getRotationStep(); // the angular step the grid mode would have used
    var matchCentres = this.snapMode === 'centre';
    var matchEdges = this.snapMode === 'vertex-edge';
    var best = null;
    var children = app.level.children;
    for (var i = 0; i < children.length; i++) {
      var other = children[i];
      if (other.isCube !== true || other === app.player || exclude.has(other)) continue;
      var points = matchCentres ? app.util.getBlockEndCandidates(other).points : app.util.getBlockEndPoints(other).vertices;
      var edges = matchEdges ? app.util.getBlockEdges(other) : [];
      for (var m = 0; m < movingPoints.length; m++) {
        for (var t = 0; t < points.length; t++) best = this.betterRotationSnap(best, this.rotationAngleToPoint(movingPoints[m], points[t], centre, axis, tolerance), reach, dragged);
        for (var e = 0; e < edges.length; e++) {
          var angles = this.rotationAnglesToSegment(movingPoints[m], edges[e][0], edges[e][1], centre, axis, tolerance);
          for (var g = 0; g < angles.length; g++) best = this.betterRotationSnap(best, angles[g], reach, dragged);
        }
      }
    }
    // The custom pivot counts as a vertex in vertex-edge mode
    if (matchEdges && this.customPivot != null) {
      for (var p = 0; p < movingPoints.length; p++) best = this.betterRotationSnap(best, this.rotationAngleToPoint(movingPoints[p], this.customPivot, centre, axis, tolerance), reach, dragged);
    }
    return best;
  }

  // Adds a world-space turn around `axis` to an object's own rotation, keeping its Euler (and its body) in step
  turnAroundAxis(object, axis, angle) {
    var quaternion = new Quaternion().setFromAxisAngle(axis, angle).multiply(object.quaternion);
    var euler = new Euler().setFromQuaternion(quaternion, object.rotation.order);
    if (object.setRotation) object.setRotation({ x: euler.x, y: euler.y, z: euler.z });
    else object.rotation.copy(euler);
    object.updateMatrixWorld();
  }

  // Vertex/end-centre/edge snap for a rotate drag: the block turns freely with the pointer and snaps on once an
  // alignment comes within the angular reach (see keybinds.md ",").
  // Rotating around a custom pivot turns the pivot proxy instead, so the object keeps orbiting the marker.
  applyVertexSnapToRotation() {
    var obj = app.selectedObject;
    if (obj == null || obj.isMultiselection === true) return; // Handled by applyVertexSnapToGroup instead
    var axis = this.getRotationAxis();
    if (axis == null) return;
    var usesPivot = this.pivotProxyTarget != null && this.customPivot != null;
    var centre = usesPivot ? new Vector3(this.customPivot.x, this.customPivot.y, this.customPivot.z) : obj.position.clone();
    var moving = this.snapMode === 'centre' ? app.util.getBlockEndCandidates(obj).points : app.util.getBlockEndPoints(obj).vertices;
    var angle = this.closestRotationSnapAngle(moving, new Set([obj]), centre, axis, this.rotationDragAngle(axis));
    if (angle == null) return;
    if (usesPivot) {
      this.turnAroundAxis(this.pivotProxy, axis, angle);
      this.updatePivotRotation();
      return;
    }
    this.turnAroundAxis(obj, axis, angle);
    obj.updateHelper();
  }

  // Closest vertex/end-centre/edge pair between a multiselection's own members and every block outside it, within the
  // same tolerance as the single-object pass (see keybinds.md ","). Members are never targets for one another.
  closestGroupSnapMatch(selected, constraint = null) {
    var tolerance = app.BOX_SIZE * 0.5; // reasonable snap radius relative to the grid unit
    var matchVertices = this.snapMode === 'vertex';
    var matchCentres = this.snapMode === 'centre';
    var matchEdges = this.snapMode === 'vertex-edge';
    if (matchVertices == false && matchCentres == false && matchEdges == false) return null;

    var members = new Set(selected);
    var moving = [];
    var movingEdges = []; // The members' own edges, against every outside block's vertices
    for (var m = 0; m < selected.length; m++) {
      if (selected[m].isCube !== true) continue;
      var points = matchCentres ? app.util.getBlockEndCandidates(selected[m]).points : app.util.getBlockEndPoints(selected[m]).vertices;
      for (var q = 0; q < points.length; q++) moving.push(points[q]);
      if (matchEdges) movingEdges.push(...app.util.getBlockEdges(selected[m]));
    }

    var best = null, bestDist = tolerance;
    var children = app.level.children;
    for (var i = 0; i < children.length; i++) {
      var other = children[i];
      if (other.isCube !== true || other === app.player || members.has(other)) continue;
      var targets = matchEdges ? app.util.getBlockEdges(other) : (matchVertices ? app.util.getBlockEndPoints(other).vertices : app.util.getBlockEndCandidates(other).points);
      for (var j = 0; j < moving.length; j++) {
        var mp = moving[j];
        for (var t = 0; t < targets.length; t++) {
          var tp = matchEdges ? this.closestPointOnSegment(mp, targets[t][0], targets[t][1]) : targets[t];
          var d = Math.hypot(mp.x - tp.x, mp.y - tp.y, mp.z - tp.z);
          var rank = constraint == null ? d : this.constrainedDistance(mp, tp, constraint); // A constrained drag ranks along what it can move
          if (rank < bestDist && d < tolerance) { bestDist = rank; best = { moving: mp, target: tp }; }
        }
      }
      // The other way round: one of the members' own edges onto one of this block's vertices
      if (matchEdges) {
        var corners = app.util.getBlockEndPoints(other).vertices;
        for (var me = 0; me < movingEdges.length; me++) {
          for (var tv = 0; tv < corners.length; tv++) {
            var mep = this.closestPointOnSegment(corners[tv], movingEdges[me][0], movingEdges[me][1]);
            var dv = Math.hypot(mep.x - corners[tv].x, mep.y - corners[tv].y, mep.z - corners[tv].z);
            var rankV = constraint == null ? dv : this.constrainedDistance(mep, corners[tv], constraint);
            if (rankV < bestDist && dv < tolerance) { bestDist = rankV; best = { moving: mep, target: corners[tv] }; }
          }
        }
      }
    }
    // The custom pivot counts as a vertex in vertex-edge mode
    if (matchEdges && this.customPivot != null) {
      var pivotPoint = new Vector3(this.customPivot.x, this.customPivot.y, this.customPivot.z);
      for (var p = 0; p < moving.length; p++) {
        var dp = Math.hypot(moving[p].x - pivotPoint.x, moving[p].y - pivotPoint.y, moving[p].z - pivotPoint.z);
        var rankP = constraint == null ? dp : this.constrainedDistance(moving[p], pivotPoint, constraint);
        if (rankP < bestDist && dp < tolerance) { bestDist = rankP; best = { moving: moving[p], target: pivotPoint }; }
      }
    }
    return best;
  }

  // Every snap point a multiselection's members offer in the current mode - vertices, or end-centres in 'centre' mode
  groupSnapPoints(selected) {
    var points = [];
    for (var m = 0; m < selected.length; m++) {
      if (selected[m].isCube !== true) continue;
      var own = this.snapMode === 'centre' ? app.util.getBlockEndCandidates(selected[m]).points : app.util.getBlockEndPoints(selected[m]).vertices;
      for (var q = 0; q < own.length; q++) points.push(own[q]);
    }
    return points;
  }

  // Vertex/end-centre/edge snap for a multiselection transform: corrects the group control block the same way the
  // single-object passes correct a block - position for a translate, angle for a rotate, box scale for a scale -
  // then remaps the members from it again. Group rotation turns around the box centre (no custom pivot for groups).
  applyVertexSnapToGroup() {
    var action = this.exclusiveAction;
    if (this.isMultiselectTransform() == false || action.group == null) return;
    var ctrl = action.group;
    var mode = this.selectedMode;
    var constraint = mode === 'translate' ? this.getTranslateAxes() : null;
    // A rotate drag snaps on an angle instead of a position, so it uses the rotate pass rather than a closest pair.
    if (mode === 'rotate') {
      var rotateAxis = this.getRotationAxis();
      if (rotateAxis == null) return;
      var rotateAngle = this.closestRotationSnapAngle(this.groupSnapPoints(action.selected), new Set(action.selected), ctrl.position, rotateAxis, this.rotationDragAngle(rotateAxis));
      if (rotateAngle == null) return;
      this.turnAroundAxis(ctrl, rotateAxis, rotateAngle);
      ctrl.updateMatrixWorld();
      this.updateGroupTransform();
      return;
    }
    var match = this.closestGroupSnapMatch(action.selected, constraint);
    if (match == null) return;

    if (mode === 'translate') {
      var moved = this.constrainPoint(ctrl.position, {
        x: ctrl.position.x + (match.target.x - match.moving.x),
        y: ctrl.position.y + (match.target.y - match.moving.y),
        z: ctrl.position.z + (match.target.z - match.moving.z)
      }, constraint);
      ctrl.position.copy(moved);
    }
    else if (mode === 'scale') {
      var handle = this.controlsTransform.axis || 'XYZ';
      var delta = new Vector3(match.target.x - match.moving.x, match.target.y - match.moving.y, match.target.z - match.moving.z).applyQuaternion(ctrl.quaternion.clone().invert());
      var side = ctrl.worldToLocal(new Vector3(match.moving.x, match.moving.y, match.moving.z)); // Box-local, only its sign matters
      var scale = { x: ctrl.scale.x, y: ctrl.scale.y, z: ctrl.scale.z };
      if (side.x !== 0 && handle.includes('X')) scale.x += 2 * delta.x * Math.sign(side.x);
      if (side.y !== 0 && handle.includes('Y')) scale.y += 2 * delta.y * Math.sign(side.y);
      if (side.z !== 0 && handle.includes('Z')) scale.z += 2 * delta.z * Math.sign(side.z);
      ctrl.setScale(scale);
    }
    else return;
    ctrl.updateMatrixWorld();
    this.updateGroupTransform();
  }

  // Vertex/end-centre snap for a putty drag. Dragging the line moves both endpoints together (a rigid translate,
  // same closest-pair-of-all-vertices logic as the translate gizmo/Q-drag); dragging a single point only moves that
  // one face-centre, so it alone is compared against every other block's vertices/end-centres (see keybinds.md ",").
  applyVertexSnapToPutty() {
    var putty = this.controlsPutty;
    var pointObj = putty.activePoint;
    var obj = app.selectedObject;
    if (pointObj == null || obj == null) return;

    var constraint = this.getPuttyConstraint(); // Shift (lockRotation) keeps the drag on its line, snapping must too

    if (pointObj.isLine) {
      this.applyClosestVertexSnap(obj, constraint);
      putty.updateHelper(); // re-derive pointA/pointB from the corrected object position
      return;
    }

    var world = new Vector3();
    pointObj.getWorldPosition(world);
    // Centre snap always matches end-centres, so derive the pivot here too when no drag set it (arrow-key moves have no dragstart)
    var pivot = this.puttyPivot != null ? this.puttyPivot : this.getPuttyPivot(pointObj);
    if (pivot != null) return this.alignPuttyToPivot(pointObj, world, pivot, true, constraint);
    var near = this.snapToNearestVertex(world, obj, false, constraint);
    if (near == null) return;
    this.placePuttyPoint(pointObj, this.constrainPoint(world, near, constraint));
    putty.updateLineFromPoints();
    putty.updateObjectFromPoints();
  }

  // Centre snap, one putty point moving: the other end's end-centre (half a width in from its point), so its chain joint can stay put; null otherwise
  getPuttyPivot(pointObj) {
    var putty = this.controlsPutty;
    if (this.snapMode !== 'centre' || pointObj == null || pointObj.isLine || putty.object == null || putty.getAxisSettings().scaleKey === 'z') return null;
    var fixed = (pointObj === putty.pointA ? putty.pointB : putty.pointA).getWorldPosition(new Vector3());
    var moving = pointObj.getWorldPosition(new Vector3());
    return fixed.addScaledVector(moving.sub(fixed).normalize(), this.getPuttyHalfWidth());
  }

  // Half the putty block's width, the distance from an end point to its end-centre
  getPuttyHalfWidth() {
    var putty = this.controlsPutty;
    return 0.5 * Math.abs(putty.object.scale[putty.getAxisSettings().scaleKey === 'x' ? 'y' : 'x']);
  }

  // Reshapes the putty block so the other end's end-centre stays on `pivot` and the moved end follows `world`; `snap` snaps the moved end's end-centre like chain links it
  alignPuttyToPivot(pointObj, world, pivot, snap, constraint = null) {
    var putty = this.controlsPutty;
    var halfWidth = this.getPuttyHalfWidth();
    var end = world.clone().addScaledVector(world.clone().sub(pivot).normalize(), -halfWidth); // The moved end's end-centre
    var near = snap ? this.snapToNearestVertex(end, putty.object, false, constraint) : null;
    if (near != null) end = this.constrainPoint(end, near, constraint);
    var dir = end.clone().sub(pivot);
    if (dir.lengthSq() < 1e-12) return; // Both end-centres together would collapse the block
    dir.normalize();
    this.placePuttyPoint(pointObj === putty.pointA ? putty.pointB : putty.pointA, pivot.clone().addScaledVector(dir, -halfWidth));
    this.placePuttyPoint(pointObj, end.addScaledVector(dir, halfWidth));
    putty.updateLineFromPoints();
    putty.updateObjectFromPoints();
  }

  // Puts a putty point at a world position, the caller reshapes the block after
  placePuttyPoint(pointObj, world) {
    var local = new Vector3(world.x, world.y, world.z);
    pointObj.parent.worldToLocal(local);
    pointObj.position.copy(local);
  }

  // Snaps a placement/drag point to the nearest vertex/end-center (if vertex-snap is on and one's in range),
  // else falls back to the plain grid snap - z is only ever moved by an actual vertex match (`snapZ`), never grid-snapped.
  // When vertex-snap is on with no match, the point is used raw - grid-snap never runs as a fallback.
  snapPoint(point, exclude, snapZ = false) {
    if (this.snapMode !== 'normal') {
      var near = this.snapToNearestVertex(point, exclude, !snapZ);
      if (near) return { x: near.x, y: near.y, z: snapZ ? near.z : point.z };
      return { x: point.x, y: point.y, z: point.z };
    }
    return {
      x: app.mouse.snapToValue(point.x, app.mouse.snap),
      y: app.mouse.snapToValue(point.y, app.mouse.snap),
      z: point.z
    };
  }

  // Vertex-snaps the current selection's position after a translate gizmo drag (overrides its built-in grid snap).
  applyVertexSnapToSelection() {
    this.applyClosestVertexSnap(app.selectedObject, this.getTranslateAxes()); // A single/plane handle drag must not snap off its axes
  }

  // ============================== "." Custom rotation pivot ==============================

  // ".": arms custom-pivot placement; the next click resolves a 3D point which becomes the pivot (see keybinds.md).
  armCustomPivot() {
    // A selected multiselection keeps its own action slot, so the arming lives on it as a flag instead (see isPivotArmed)
    if (this.isMultiselectTransform() && this.exclusiveAction.purpose !== 'chain') {
      this.exclusiveAction.pivotArmed = true;
      return;
    }
    if (this.canPerformEditorAction() == false) return;
    this.startExclusiveAction('set-pivot', { cancel: () => this.endExclusiveAction() });
  }

  // Whether the next click places the custom pivot: its own action, or a multiselect transform armed by "."
  isPivotArmed() {
    return this.exclusiveAction?.name === 'set-pivot' || this.exclusiveAction?.pivotArmed === true;
  }

  // Click while armed: resolve a 3D point on the current-Z plane and set it as the custom rotation pivot.
  resolveCustomPivotClick(e) {
    // A camera pan/orbit, or any button other than the placing one, leaves the action armed for a real click -
    // same click-vs-drag test the build tools use (see buildDeleteClick).
    if (e.button !== 0 || this.controlsOrbit.moved || this.isSnapped() == false) return;
    // Consumed exclusively for pivot placement - endExclusiveAction() below runs before Mouse.mouseUp's
    // own pointerup listener fires, so this flag (not just isVanillaClickingSuppressed) stops that second
    // listener from falling through to normal select/deselect handling on the same click.
    e.editorClickHandled = true;
    var clicked = app.mouse.clickObject(e); // The block it belongs to, so deleting that block takes the pivot too
    var point = app.mouse.getPositionOnPlane(e, this.currentZ);
    // Same snapping as block placement: grid snap at the snap size, or vertex/centre snap when those modes are on
    if (point) this.setCustomPivot(this.snapPoint({ x: point.x, y: point.y, z: point.z }, null, true), clicked);
    // A multiselect transform only held the arming flag, its own action slot stays claimed
    if (this.exclusiveAction?.name === 'set-pivot') this.endExclusiveAction();
    else if (this.exclusiveAction) this.exclusiveAction.pivotArmed = false;
  }

  setCustomPivot(point, owner = null) {
    // A selection turns around its box centre, so the pivot re-centres that box: edits so far become their own undo step
    var group = this.isMultiselectTransform() && this.exclusiveAction.purpose !== 'chain' ? this.exclusiveAction.group : null;
    if (group != null) this.confirmMultiselectTransform();
    this.customPivot = point;
    this.customPivotOwner = owner?.isCube === true && owner !== app.player ? owner : null;
    this.showPivotMarker();
    window.dispatchEvent(new CustomEvent('customPivotSet', { detail: point }));
    if (group != null) this.selectMultiselection(group);
    // Re-attach immediately so an already-active rotate gizmo picks up the new pivot without reselecting.
    else if (this.selectedMode === 'rotate' && app.selectedObject) this.attachControls(app.selectedObject);
  }

  // Clears the custom pivot: on deselect, or once a non-rotate transform actually completes (see keybinds.md).
  clearCustomPivot() {
    if (this.customPivot == null) return;
    this.customPivot = null;
    this.customPivotOwner = null;
    this.hidePivotMarker();
    window.dispatchEvent(new CustomEvent('customPivotCleared'));
    // Falling back to the object's own origin/group bbox center needs a normal (non-proxy) re-attach.
    if (app.selectedObject) this.attachControls(app.selectedObject);
  }

  // Forgets the last shift+drag duplicate offset: only a manual select/deselect does, automatic selections keep it
  clearDuplicateOffset() {
    this.duplicateOffset.set(0, 16, 0);
  }

  ensurePivotMarker() {
    if (this.pivotMarkerMesh) return this.pivotMarkerMesh;
    var geometry = new SphereGeometry(3, 12, 12);
    var material = new MeshBasicMaterial({ color: '#ffaa00', depthTest: false, depthWrite: false, transparent: true }); // Drawn through blocks, like the putty points and multiselect outline
    var mesh = new Mesh(geometry, material);
    mesh.renderOrder = Infinity; // Always last, so nothing can cover it
    mesh.visible = false;
    app.scene.add(mesh);
    this.pivotMarkerMesh = mesh;
    return mesh;
  }

  // Whether the marker should be drawn: a pivot is set and the editor is editing, since gameplay deselects everything
  shouldShowPivotMarker() {
    return this.customPivot != null && this.isEditorPaused();
  }

  // Whether the block the pivot was placed on has left the level (deleted, or rebuilt by a history reload)
  isCustomPivotOrphaned() {
    return this.customPivot != null && this.customPivotOwner != null && this.customPivotOwner.parent !== app.level;
  }

  // Puts the marker in step with the current state - every render does, so no transition has to remember to
  syncPivotMarker() {
    if (this.isCustomPivotOrphaned()) return this.clearCustomPivot(); // Its block is gone, so the pivot goes with it
    if (this.shouldShowPivotMarker() == false) {
      if (this.pivotMarkerMesh) this.pivotMarkerMesh.visible = false;
      return;
    }
    var mesh = this.ensurePivotMarker();
    mesh.position.set(this.customPivot.x, this.customPivot.y, this.customPivot.z);
    mesh.visible = true;
    mesh.updateMatrixWorld();
  }

  showPivotMarker() {
    this.syncPivotMarker();
  }

  hidePivotMarker() {
    this.syncPivotMarker();
  }

  // Re-snapshots the pivot proxy so the next rotate starts fresh from the object's new transform
  snapshotPivotProxy() {
    if (this.pivotProxyTarget == null) return;
    var t = this.pivotProxyTarget;
    this.pivotProxySnapshot = { x: t.position.x, y: t.position.y, z: t.position.z, rx: t.rotation.x, ry: t.rotation.y, rz: t.rotation.z };
    this.pivotProxy.rotation.set(0, 0, 0);
    this.pivotProxy.updateMatrixWorld();
  }

  // Remaps the real rotate target from the invisible pivot proxy's accumulated rotation (reuses the multiselect group-rotation math).
  updatePivotRotation() {
    var proxy = this.pivotProxy;
    var target = this.pivotProxyTarget;
    var snap = this.pivotProxySnapshot;
    var rel = this.rotatePointForGroup(snap.x - proxy.position.x, snap.y - proxy.position.y, snap.z - proxy.position.z, proxy.rotation);

    target.setPosition({ x: rel[0] + proxy.position.x, y: rel[1] + proxy.position.y, z: rel[2] + proxy.position.z }, true);
    target.setRotation({ x: snap.rx + proxy.rotation.x, y: snap.ry + proxy.rotation.y, z: snap.rz + proxy.rotation.z }, true);
    target.updateMatrixWorld();
    target.updateHelper();
  }

  updateRender() {
    this.resolveEditorState('render'); // Every pointer move, key and transition reconciles the interactive state
    // Only force render level editor while editing (a popup holding a playtest needs no renders)
    if (this.isEditorPaused()) {
      // Manually update matrices for edited objects (scene.matrixWorldAutoUpdate is off)
      if (app.selectedObject) app.selectedObject.updateMatrixWorld();
      app.level.syncRenderMatrices(); // Non-static blocks any tool changed, selected or not
      if (this.exclusiveAction?.group) this.exclusiveAction.group.updateOutlines(); // Block outlines follow edits
      this.controlsTransform.getHelper().updateMatrixWorld();
      this.controlsPutty.getHelper().updateMatrixWorld();
      app.camera.updateMatrixWorld();
      app.graphics.render();
    }
    this.syncPivotMarker(); // Derived from the state, like the visual grid below
    this.renderGrid();
  }

  // ----- Visual grid (level editor only): drawn at app.BOX_SIZE spacing on the current Z plane, into LevelEditorOverlay.vue's canvas -----

  setGridCanvas(canvas) {
    this.gridCanvas = canvas;
    this.gridContext = canvas.getContext('2d');
  }

  // Unprojects a screen point (pixels) onto the world plane z = planeZ
  unprojectToPlane(screenX, screenY, planeZ) {
    var raycaster = new Raycaster();
    var ndc = new Vector2((screenX / app.window.innerWidth) * 2 - 1, -(screenY / app.window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, app.camera);
    var plane = new Plane(new Vector3(0, 0, 1), -planeZ);
    var pos = new Vector3();
    var hit = raycaster.ray.intersectPlane(plane, pos);
    return hit ? pos : null;
  }

  renderGrid() {
    var settings = app.storage.readSettings();
    var visible = settings.levelEditor.visualGrid === true && (app.state == 'level-editor' || app.state == 'level-manager') && app.play == false && this.isPlaytesting !== true; // A tip popup pauses a playtest without returning to editing
    var canvas = this.gridCanvas;
    if (canvas == null) return;
    canvas.style.display = visible ? 'block' : 'none';
    if (visible == false) return;

    canvas.width = app.window.innerWidth;
    canvas.height = app.window.innerHeight;
    var ctx = this.gridContext;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Find the world-space rectangle visible on the current Z plane by unprojecting the four screen corners
    var z = this.currentZ || 0;
    var corners = [
      this.unprojectToPlane(0, 0, z),
      this.unprojectToPlane(canvas.width, 0, z),
      this.unprojectToPlane(0, canvas.height, z),
      this.unprojectToPlane(canvas.width, canvas.height, z)
    ].filter(function(p) { return p != null; });
    if (corners.length < 4) return; // camera looking away from the plane

    var minX = Math.min.apply(null, corners.map(function(p) { return p.x; }));
    var maxX = Math.max.apply(null, corners.map(function(p) { return p.x; }));
    var minY = Math.min.apply(null, corners.map(function(p) { return p.y; }));
    var maxY = Math.max.apply(null, corners.map(function(p) { return p.y; }));

    var size = app.BOX_SIZE;
    ctx.strokeStyle = 'rgba(128, 128, 128, 0.3)';
    ctx.lineWidth = 1;

    var startX = Math.floor(minX / size) * size;
    for (var x = startX; x <= maxX; x += size) {
      var p1 = this.projectToScreen({ x: x, y: minY, z: z });
      var p2 = this.projectToScreen({ x: x, y: maxY, z: z });
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    var startY = Math.floor(minY / size) * size;
    for (var y = startY; y <= maxY; y += size) {
      var q1 = this.projectToScreen({ x: minX, y: y, z: z });
      var q2 = this.projectToScreen({ x: maxX, y: y, z: z });
      ctx.beginPath();
      ctx.moveTo(q1.x, q1.y);
      ctx.lineTo(q2.x, q2.y);
      ctx.stroke();
    }
  }

  mouseDown(e) {
    app.mouse.setPosition('down', app.mouse.getPosition(e));

    // Update snap settings for putty controls
    this.controlsPutty.moved = false;
    // Vertex/end snap overrides putty's own built-in grid snap while active (applied post-drag, see objectChange above).
    this.controlsPutty.snap = this.snapMode !== 'normal' ? null : app.mouse.snap;

    // Update transform controls snap settings
    this.controlsTransform.moved = false;
    // Vertex/end snap overrides the gizmo's built-in grid translation/scale snap while active (applied post-drag, see objectChange above).
    this.controlsTransform.setTranslationSnap(this.snapMode !== 'normal' ? null : app.mouse.snap);
    this.controlsTransform.setScaleSnap(this.snapMode !== 'normal' ? null : app.mouse.snap);
    // Vertex/end snap overrides the gizmo's built-in angular snap too, so the step can't fight the matched angle (applied post-drag, see objectChange above).
    this.controlsTransform.setRotationSnap(this.snapMode === 'normal' && app.mouse.snap > 1 ? this.getRotationStep() : null); // 15 degrees at snap 8, scaling with the snap, or granular (null)
  }

  mouseMove(e) {
    app.mouse.setPosition('move', app.mouse.getPosition(e));
    // Hover preview only follows real cursor movement, so a block moved out from under a still cursor stays attached
    var last = this.lastPointer;
    if (last != null && last.clientX === e.clientX && last.clientY === e.clientY) return;
    this.lastPointer = { clientX: e.clientX, clientY: e.clientY };
    this.updateHoverPreview(this.lastPointer);
  }

  mouseUp(e) {
    var target = app.mouse.clickObject(e);
    var isCtrlClick = e.button === 0 && (e.ctrlKey || e.metaKey);
    var isAltClick = e.button === 0 && e.altKey; // Reaches a single block inside a group
    app.mouse.setPosition('up', app.mouse.getPosition(e));

    // Allow quick erase
    if (e.button == 2 && this.controlsOrbit.moved == false) app.mouse.mode = 'erase';

    // Check if drawing or erasing
    if (app.mouse.mode == 'draw') {
      // Check if object is not selected
      if (app.selectedObject == null || target) {
        // Select a new object on start click
        if (target && this.forceBuildEnabled == false) {
          // Copy selected object color to target color - only on a real click, since Shift also modifies drags
          // (putty angle lock, duplicate); the same moved flags gate selection below.
          if (keybinds.isHeld('editorShiftModifier', this.keys) &&
            this.controlsTransform.moved == false &&
            this.controlsOrbit.moved == false &&
            this.controlsPutty.moved == false) {
            // During a group transform, copy the clicked block's color onto every selected block.
            if (this.isMultiselectTransform()) {
              var action = this.exclusiveAction;
              // No history entry here - recoloring is folded into the transform's own single entry on confirm/cancel.
              action.selected.forEach(obj => {
                obj.setColors(target.color);
                obj.setOpacity(target.getOpacity());
                if (obj.getClass() === 'cube') obj.setDeathBlock(target.getDeathBlock());
              });
              this.updateRender();
              return;
            }
            if (app.selectedObject) {
              target.setColors(app.selectedObject.color);
              target.setOpacity(app.selectedObject.getOpacity());
              if (target.getClass() === 'cube') target.setDeathBlock(app.selectedObject.getDeathBlock());
              app.levelHistory.save('Copied color');
              this.updateRender();
              return;
            }
          }

          if (this.controlsTransform.moved == false &&
            this.controlsOrbit.moved == false &&
            this.controlsPutty.moved == false) {
            // Ctrl+click adds or removes the block from the multiselection
            if (isCtrlClick) {
              this.toggleMultiselectMember(target);
              return;
            }
            // Clicking a block of the selected multiselection keeps it selected
            if (this.isMultiselectTransform() && isAltClick == false && this.exclusiveAction.selected.includes(target)) return;
            if (this.isMultiselectTransform()) this.confirmMultiselectTransform(); // Clicking off removes the multiselection
            // A grouped block selects its outermost group
            var outerGroup = isAltClick ? null : app.level.getOuterGroup(target);
            if (outerGroup != null) {
              this.clearCustomPivot(); // switching selection clears any custom pivot from the previous block
              this.clearDuplicateOffset();
              this.selectMultiselection(outerGroup);
              return;
            }
            app.level.deselectLevel();
            this.clearCustomPivot(); // switching selection clears any custom pivot from the previous block
            this.clearDuplicateOffset();
            app.selectedObject = target;
            app.selectedObject.select(true);
            this.attachControls(target);

            // Update Vue.js UI from custom event
            if (app.selectedObject.getClass() != 'player') window.dispatchEvent(new CustomEvent('selectObjectType', { detail: { type: app.selectedObject.getClass(), checkNull: false }}));
            window.dispatchEvent(new CustomEvent('setSelectedObject', { detail: app.selectedObject }));
          }
        }
        else {
          // Add a new object if camera did not move (Ctrl+click only selects)
          if (this.controlsOrbit.moved == false && this.isSnapped() && isCtrlClick == false) {
            var objectType = this.selectedObjectType;
            var placePos = this.snapPoint({ x: app.mouse.down.x, y: app.mouse.down.y, z: this.currentZ }, null, true);
            var objectData = {
              class: objectType,
              color: app.level.entityFactory.color,
              isStatic: true,
              position: { x: placePos.x, y: placePos.y, z: placePos.z },
              rotation: { x: 0, y: 0, z: 0 },
              scale: { x: app.BOX_SIZE, y: app.BOX_SIZE, z: app.BOX_SIZE }
            };
            app.level.deselectLevel(); // Deselect everything
            app.selectedObject = app.level.entityFactory.createObject(objectType);
            app.level.setObjectProperties(app.selectedObject, objectData);
            app.level.addObject(app.selectedObject);
            app.levelHistory.save('Added ' + objectType);
            app.selectedObject.select(true);
            this.attachControls(app.selectedObject);
            window.dispatchEvent(new CustomEvent('setSelectedObject', { detail: app.selectedObject }));
          }
        }
      }
      else {
        // Deselect if object and camera was not moved
        if (this.controlsTransform.moved == false &&
          this.controlsOrbit.moved == false &&
          this.controlsPutty.moved == false &&
          this.isSnapped() &&
          isCtrlClick == false) {
          // Clicking off removes the multiselection, its blocks keep their edits
          if (this.isMultiselectTransform()) {
            this.confirmMultiselectTransform();
            return;
          }
          app.level.deselectLevel();
          this.detachControls();
          this.clearCustomPivot(); // deselecting clears any custom pivot (see keybinds.md "." details)
          this.clearDuplicateOffset();
          window.dispatchEvent(new CustomEvent('setSelectedObject'));
        }
      }
    }
    else if (app.mouse.mode == 'erase' && !(e.button == 2 && this.controlsOrbit.moved)) {
      this.eraseTarget(e);
    }

    // Reset mouse mode after quick erase
    if (e.button == 2) app.mouse.mode = app.mouse.prevMode;
  }

  // Deselect the currently selected block, equivalent to clicking on the void.
  deselectCurrentObject() {
    // Multiselect: a transformed group is kept and deselected like one block, while selecting it just empties the selection
    if (this.exclusiveAction?.name === 'multiselect' && this.isEditorPaused() && this.isEditorPopupOpen() == false) {
      if (this.isMultiselectTransform()) this.confirmMultiselectTransform();
      else if (this.isMultiselectSelectionStage()) {
        this.setMultiselectSelection([]);
        this.updateRender();
      }
      return;
    }
    if (this.canPerformEditorAction() == false) return;
    if (app.selectedObject == null) return;

    app.level.deselectLevel();
    this.detachControls();
    this.clearCustomPivot(); // deselecting clears any custom pivot (see keybinds.md "." details)
    this.clearDuplicateOffset();
    window.dispatchEvent(new CustomEvent('setSelectedObject'));
  }

  // Whether something was erased
  eraseTarget(e) {
    var target = app.mouse.clickObject(e);
    if (target != null) {
      if (target.getClass() != 'player') {
        // A grouped block erases its outermost group
        var outerGroup = app.level.getOuterGroup(target);
        if (outerGroup != null) {
          outerGroup.getBlocks().forEach(block => app.level.removeObject(block, true, false));
          app.level.deselectLevel();
          return true;
        }
        target.select(true);
        app.level.removeObject(target, true);
        return true;
      }
    }
    return false;
  }

  duplicateSelectedObject(offset = { x: 0, y: 0, z: 0 }) {
    // During multiselect, "D" acts on the whole group (transform stage only) - return before the selectedObject deref below.
    if (this.exclusiveAction?.name === 'multiselect') {
      if (this.exclusiveAction.stage === 'transform') {
        // Mid-translate-drag: stamp a copy at the current drag location instead of ending the transform.
        if (this.controlsTransform.dragging && this.selectedMode === 'translate') this.stampMultiselectGroupDuplicate();
        else this.duplicateMultiselectGroup();
      }
      return;
    }

    const isPlayerSelected = app.selectedObject?.getClass() == 'player';
    if (app.selectedObject && !isPlayerSelected) {
      // Update object select state before duplication
      app.selectedObject.select(false);
      app.selectedObject = app.level.duplicateObject(app.selectedObject);

      // Add offset and update position
      app.selectedObject.position.add(offset);
      app.selectedObject.setPosition(app.selectedObject.position);
      app.selectedObject.select(true);

      // Update Vue.js UI from custom event
      this.attachControls(app.selectedObject);
      app.levelHistory.save('Duplicated object');
    }
  }

  deleteSelectedObject() {
    // During multiselect, "X" deletes the whole group (transform stage only) - but only if the
    // targeted object is actually the group (control block or a selected member); a separate block
    // clicked outside the group while transform is active should just delete itself instead.
    if (this.exclusiveAction?.name === 'multiselect') {
      if (this.exclusiveAction.stage === 'transform') {
        var action = this.exclusiveAction;
        var target = app.selectedObject;
        var isGroupTarget = target != null && (target === action.group || action.selected.includes(target));
        if (target != null && isGroupTarget == false) {
          app.level.removeObject(target, true);
          app.levelEditor.detachControls();
          app.selectedObject = null;
          app.levelHistory.save('Deleted object');
          window.dispatchEvent(new CustomEvent('setSelectedObject'));
        }
        else this.deleteMultiselectGroup();
      }
      return;
    }

    if (app.selectedObject) {
      app.level.removeObject(app.selectedObject, true);
      app.levelEditor.detachControls();
      app.levelHistory.save('Deleted object');
      window.dispatchEvent(new CustomEvent('setSelectedObject'));
    }
  }

  // "Start Flip" arms the flip chord indefinitely; the next key picks the plane or lapses it (see keydown).
  armFlipChord() {
    this.chordPending = 'flip';
    window.dispatchEvent(new CustomEvent('flipChordArmed'));
  }

  clearFlipChord() {
    if (this.chordPending === null) return;
    this.chordPending = null;
    window.dispatchEvent(new CustomEvent('flipChordCleared'));
  }

  // "N" alone: toggles force-build mode.
  toggleForceBuild() {
    this.forceBuildEnabled = !this.forceBuildEnabled;
    window.dispatchEvent(new CustomEvent(this.forceBuildEnabled ? 'forceBuildEnabled' : 'forceBuildDisabled'));
  }

  // "/" arms cut-out mode; requires a block already selected as the cut target.
  enterCutOutMode() {
    if (app.selectedObject == null) return;
    if (this.canPerformEditorAction() == false) return;

    var action = this.startExclusiveAction('cut-out');
    action.target = app.selectedObject;
    app.level.deselectLevel();
    this.detachControls();
    app.selectedObject = null;
    window.dispatchEvent(new CustomEvent('setSelectedObject'));
  }

  // Cutter click while cut-out is armed: performs the cut immediately (single click, no confirm step).
  cutOutPointerUp(e) {
    // A camera pan/orbit, or any button other than the picking one, leaves the action armed - same click-vs-drag
    // test the build tools and the pivot use (see buildDeleteClick, resolveCustomPivotClick).
    if (e.button !== 0 || this.controlsOrbit.moved || this.isSnapped() == false) return;
    e.editorClickHandled = true;
    var action = this.exclusiveAction;
    var cutter = app.mouse.clickObject(e);
    if (cutter == null || cutter === action.target) {
      this.cancelAction();
      return;
    }
    this.performCutOut(action.target, cutter);
    this.endExclusiveAction();
  }

  // 2D rotated-footprint subtraction: replaces `target` (A) with up to 4 pieces covering its
  // footprint minus the bounding box (in A's local frame) of `cutter` (B); both A and B are deleted.
  performCutOut(target, cutter) {
    // The algorithm is 2D-only; any tilt on either block (x/y rotation) can't be handled
    if (target.rotation.x !== 0 || target.rotation.y !== 0 || cutter.rotation.x !== 0 || cutter.rotation.y !== 0) {
      this.showCutOutError();
      return;
    }

    var EPS = 0.01;
    var az = target.rotation.z;
    var cos = Math.cos(az), sin = Math.sin(az);

    // Rotates a local-frame vector (lx, ly) by `az` into world space (forward rotation)
    var rotateFwd = (lx, ly) => ({ x: cos * lx - sin * ly, y: sin * lx + cos * ly });
    // Rotates a world-space offset back into A's local frame (inverse rotation)
    var rotateInv = (wx, wy) => ({ x: cos * wx + sin * wy, y: -sin * wx + cos * wy });

    // B's 4 corners in world space
    var bcos = Math.cos(cutter.rotation.z), bsin = Math.sin(cutter.rotation.z);
    var hx = cutter.scale.x / 2, hy = cutter.scale.y / 2;
    var corners = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map(([lx, ly]) => ({
      x: cutter.position.x + (bcos * lx - bsin * ly),
      y: cutter.position.y + (bsin * lx + bcos * ly)
    }));

    // Transform B's corners into A's local frame and take their bounds -> block C (abstract, never instantiated)
    var cMinX = Infinity, cMaxX = -Infinity, cMinY = Infinity, cMaxY = -Infinity;
    corners.forEach(corner => {
      var rel = rotateInv(corner.x - target.position.x, corner.y - target.position.y);
      cMinX = Math.min(cMinX, rel.x); cMaxX = Math.max(cMaxX, rel.x);
      cMinY = Math.min(cMinY, rel.y); cMaxY = Math.max(cMaxY, rel.y);
    });

    var aHalfX = target.scale.x / 2, aHalfY = target.scale.y / 2;

    // C must overlap A (it may stick out past A's edges, e.g. a long thin strip)
    var overlapsA = cMinX < aHalfX && cMaxX > -aHalfX && cMinY < aHalfY && cMaxY > -aHalfY;
    if (overlapsA == false) {
      this.showCutOutError();
      return;
    }

    // Clip C to A's bounds
    var clampedMinX = Math.max(cMinX, -aHalfX);
    var clampedMaxX = Math.min(cMaxX, aHalfX);
    var clampedMinY = Math.max(cMinY, -aHalfY);
    var clampedMaxY = Math.min(cMaxY, aHalfY);

    // Clipped C covering all of A would leave nothing behind
    var coversX = clampedMinX <= -aHalfX + EPS && clampedMaxX >= aHalfX - EPS;
    var coversY = clampedMinY <= -aHalfY + EPS && clampedMaxY >= aHalfY - EPS;
    if (coversX && coversY) {
      this.showCutOutError();
      return;
    }

    // One rect per edge of A that clipped-C doesn't reach (rects can overlap at corners - intentional)
    var localRects = [];
    if (clampedMinX > -aHalfX + EPS) localRects.push({ x0: -aHalfX, x1: clampedMinX, y0: -aHalfY, y1: aHalfY }); // Left
    if (clampedMaxX < aHalfX - EPS) localRects.push({ x0: clampedMaxX, x1: aHalfX, y0: -aHalfY, y1: aHalfY }); // Right
    if (clampedMinY > -aHalfY + EPS) localRects.push({ x0: -aHalfX, x1: aHalfX, y0: -aHalfY, y1: clampedMinY }); // Bottom
    if (clampedMaxY < aHalfY - EPS) localRects.push({ x0: -aHalfX, x1: aHalfX, y0: clampedMaxY, y1: aHalfY }); // Top

    var objectData = target.toJSON();
    var targetGroup = target.parentGroup; // Pieces take the target's place in its group
    localRects.forEach(rect => {
      var localCenter = { x: (rect.x0 + rect.x1) / 2, y: (rect.y0 + rect.y1) / 2 };
      var worldCenter = rotateFwd(localCenter.x, localCenter.y);
      var piece = app.level.entityFactory.createObject(objectData.class);
      var pieceData = {
        ...objectData,
        position: { x: target.position.x + worldCenter.x, y: target.position.y + worldCenter.y, z: objectData.position.z },
        rotation: { x: objectData.rotation.x, y: objectData.rotation.y, z: az },
        scale: { x: rect.x1 - rect.x0, y: rect.y1 - rect.y0, z: objectData.scale.z }
      };
      app.level.setObjectProperties(piece, pieceData);
      app.level.addObject(piece);
      if (targetGroup != null) targetGroup.addMember(piece);
    });

    app.level.removeObject(target, true); // Also deselects
    app.level.removeObject(cutter, true); // The cutter is consumed by the cut too
    app.level.orderGroupedBlocks();
    app.levelHistory.save('Cut out block');
  }

  // Shared error popup for cut-out validation failures: no history entry, no level changes.
  showCutOutError() {
    window.dispatchEvent(new CustomEvent('openPopup', {
      detail: {
        class: 'editor',
        text: 'popup.text.invalid_cut_out',
        inputs: [
          { value: 'popup.button.close', type: 'button' }
        ]
      }
    }));
  }

  // ============================== "P" Chain physics ==============================
  // Reuses "M" multiselect's box-select staging (same exclusiveAction name 'multiselect', purpose 'chain' - see
  // startMultiselect()): "P" arms box-select, dragging a box goes into anchor-marking (click a selected block to
  // flag/unflag it as a static anchor, default dynamic; Ctrl+click adds/removes blocks), "C" finalizes - builds the Matter
  // constraints/visuals scoped to just this selection (see Level.buildChainLinksForCandidates) and ends. "V"/Escape cancels at any stage.

  armChainMode() {
    if (this.canPerformEditorAction() == false) return;
    this.startMultiselect('chain');
  }

  isChainAnchorStage() {
    return this.exclusiveAction?.name === 'multiselect' && this.exclusiveAction.purpose === 'chain' && this.exclusiveAction.stage === 'anchor';
  }

  // Stage 2 (chain purpose only): the box selection becomes the chain's candidate blocks.
  enterChainAnchorStage() {
    var action = this.exclusiveAction;
    if (action.selected.length === 0) return; // nothing captured: stay put

    this.setExclusiveActionStage('anchor');
    action.confirm = () => this.confirmChain();
    action.cancel = () => this.cleanupMultiselect();
    this.setOrbitLeftEnabled(true); // left-click toggles anchor flag, left-drag pans the camera
    action.group.updateOutlines(); // The box select's block outlines stay on the chain's blocks
  }

  chainAnchorPointerUp(e) {
    if (this.controlsOrbit.moved || this.isSnapped() == false) return; // ignore camera drags/pans
    var target = app.mouse.clickObject(e);
    if (target == null || target === app.player || target.isCube !== true) return;

    var action = this.exclusiveAction;
    // Ctrl+click adds or removes a candidate block
    if (e.button === 0 && (e.ctrlKey || e.metaKey)) {
      if (action.selected.includes(target)) {
        action.selected = action.selected.filter(obj => obj !== target);
        action.group.removeMember(target);
        action.anchors.delete(target);
        this.unhighlightObject(target);
      }
      else {
        action.selected = action.selected.concat([target]);
        action.group.addMember(target);
      }
      action.group.updateOutlines();
      this.updateRender();
      return;
    }
    if (action.selected.indexOf(target) === -1) return; // only candidates from the selection can be flagged

    if (action.anchors.has(target)) {
      action.anchors.delete(target);
      this.unhighlightObject(target);
    }
    else {
      action.anchors.add(target);
      this.highlightChainAnchor(target);
    }
    this.updateRender();
  }

  // Anchors turn white, or cyan if already white - reuses multiselect's highlight-color-swap mechanism/bookkeeping (_msOriginalColor).
  highlightChainAnchor(obj) {
    if (obj._msOriginalColor == null) obj._msOriginalColor = obj.color;
    var isWhite = new Color(obj._msOriginalColor).getHex() === 0xffffff;
    obj.setColors(isWhite ? '#00ffff' : '#ffffff', false);
    obj.updateMatrixWorld();
  }

  // "C" (3rd press): builds temporary constraints scoped to just this selection (see
  // Level.buildChainLinksForCandidates - chain membership is exactly the blocks run through this "P" flow, not
  // level-wide), then sets every selected block's static/dynamic state (dynamic by default, static if flagged
  // anchor - regardless of the block's own prior static/dynamic setting) and settles the selection invisibly
  // under gravity, baking it into static geometry (see settleChainAndBake) - this is a one-time level-authoring
  // aid, not a persistent feature, so nothing chain-related survives past this call other than the blocks' final
  // settled positions. If nothing linked, there's nothing to settle and nothing is changed at all (see below).
  confirmChain() {
    var action = this.exclusiveAction;
    var blocks = action.selected;

    if (blocks.length < 2) {
      this.cleanupMultiselect();
      return;
    }

    // Links are found first: a selection that can't link must leave the level exactly as it was - no static/dynamic
    // override, no history entry - since nothing settles and the change would be invisible (link detection reads
    // geometry only, so the blocks' static state can't affect which pairs link).
    var { constraints } = app.level.buildChainLinksForCandidates(blocks);

    if (constraints.length === 0) {
      this.cleanupMultiselect();
      this.showChainError(); // Nothing linked, so nothing settles - say so instead of ending silently
      return;
    }

    blocks.forEach(obj => obj.setStatic(action.anchors.has(obj)));

    // Block re-entrancy (stray "C"/"V"/Escape presses) while the settle simulation is running below.
    action.confirm = () => {};
    action.cancel = () => {};
    this.settleChainAndBake(blocks, constraints);
  }

  // Error popup for a chain that linked no pair at all, same mechanism as cut-out's validation failures.
  showChainError() {
    window.dispatchEvent(new CustomEvent('openPopup', {
      detail: {
        class: 'editor',
        text: 'popup.text.invalid_chain',
        inputs: [
          { value: 'popup.button.close', type: 'button' }
        ]
      }
    }));
  }

  // Runs the chain's confirmed candidates forward through Matter in a single synchronous loop (Matter can
  // step a handful of bodies hundreds of times in milliseconds, so there's no need to spread this across
  // animation frames), with the camera frozen and the blocks hidden (obj.visible, not Cube.hide()/freeze() -
  // that also sleeps/disables collision on the body, which would stop the very simulation we want to run).
  // Chain-linked blocks start out exactly coincident at their shared link points by design, so give them a
  // shared negative collisionFilter.group for the duration of the settle - otherwise Matter's own rigid-body
  // collision resolution fights the pin constraints holding those same points together, which is degenerate
  // enough to crash Matter's SAT code (_findSupports). Restored after baking (see finishChainSettle). Stops
  // once either the simulated step cap is hit or every dynamic candidate's speed has stayed below threshold
  // for several consecutive checks, then bakes the settled result (see finishChainSettle).
  settleChainAndBake(blocks, constraints) {
    var tuning = CHAIN_SETTLE_TUNING;
    var dynamicBlocks = blocks.filter(obj => obj.isStatic() == false);

    var chainCollisionGroup = -(++chainSettleGroupCounter);
    blocks.forEach(obj => {
      obj._chainOriginalCollisionGroup = obj.body.collisionFilter.group;
      obj.body.collisionFilter.group = chainCollisionGroup;
    });

    blocks.forEach(obj => obj.visible = false);
    this.chainSettling = true; // An input to the orbit policy, so a failed settle can't strand the camera
    this.setOrbitInteractionEnabled(false);
    window.dispatchEvent(new CustomEvent('chainSettleStarted')); // Loading overlay, see LevelEditorOverlay.vue

    // Chain-linked pairs are exactly (within 1e-6) coincident at their shared points by design (see
    // linkBlockPair) - nudge each dynamic block's body a hair off that shared point, in a distinct direction
    // per block, before the solver ever runs. The constraints' local point offsets already matched the
    // un-nudged geometry (buildChainLinksForCandidates ran before this), so this can't affect which ends got
    // linked - it just keeps the very first solve step off an exact zero-distance edge case.
    dynamicBlocks.forEach((obj, i) => {
      var sign = (i % 2 === 0) ? 1 : -1;
      var offset = sign * (i + 1) * 0.0005;
      Body.setPosition(obj.body, { x: obj.body.position.x + offset, y: obj.body.position.y + offset });
    });

    // Give dynamic blocks volume-based mass so scale.z (depth) affects settle behavior, not just 2D area
    dynamicBlocks.forEach(obj => {
      var mass = Math.abs(obj.scale.x * obj.scale.y * obj.scale.z);
      Body.setMass(obj.body, mass);
      // A body made static keeps the inertia of the size it had then, so set its real one (Matter's rectangle inertia with its 4x scale) or long links spin out
      Body.setInertia(obj.body, mass * (obj.scale.x * obj.scale.x + obj.scale.y * obj.scale.y) / 3);
    });

    var stepsRun = 0, stableFrames = 0;
    while (stepsRun < tuning.totalSteps && stableFrames < tuning.stableFramesNeeded) {
      Engine.update(app.engine, tuning.timestep);
      stepsRun++;

      var maxSpeed = 0;
      dynamicBlocks.forEach(obj => maxSpeed = Math.max(maxSpeed, obj.body.speed));
      stableFrames = (maxSpeed < tuning.speedThreshold) ? stableFrames + 1 : 0;
    }

    this.finishChainSettle(blocks, constraints);
  }

  // Bakes the settled simulation into permanent static geometry: reads each block's final body transform
  // (same y-flip/angle-negation convention as Cube.update()'s per-frame alpha interpolation, here effectively
  // alpha=1 since the settle loop above already finished), sets it as the block's new saved origin
  // (updateOrigin=true - unlike the updateOrigin=false calls used elsewhere for temp/preview purposes, we
  // explicitly want this baked in for good), freezes it static, removes the now-unneeded temporary
  // constraints, then restores the camera/visibility and tears down like a normal multiselect confirm.
  finishChainSettle(blocks, constraints) {
    constraints.forEach(constraint => World.remove(app.engine.world, constraint));

    blocks.forEach(obj => {
      var settledPosition = { x: obj.body.position.x, y: -obj.body.position.y, z: obj.position.z };
      var settledRotation = -obj.body.angle;
      obj.setPosition(settledPosition, true);
      obj.setRotation(settledRotation, true);
      obj.setStatic(true);
      obj.visible = true;
      obj.body.collisionFilter.group = obj._chainOriginalCollisionGroup ?? 0;
      delete obj._chainOriginalCollisionGroup;
    });

    window.dispatchEvent(new CustomEvent('chainSettleEnded'));
    this.chainSettling = false;
    this.setOrbitInteractionEnabled(true);
    // Every candidate's own origin now holds its final baked position/rotation/scale/static state (above) -
    // resetLevel() cleanly returns the whole level (chain blocks and everything else) to that baseline,
    // zeroing velocity/angular velocity, same as any normal level-restart (see Level.resetLevel).
    app.level.resetLevel();
    app.levelHistory.save('Created chain');
    this.cleanupMultiselect();
  }

  // Checkpoint property panel "Set as start position" button: session-only playtest override, never serialized
  // (see keybinds.md and playCurrentLevel() in OriginPageLevelEditor.vue).
  setTempSpawnFromCheckpoint(checkpoint) {
    if (checkpoint == null || checkpoint.getClass() !== 'checkpoint') return;
    this.tempSpawnPosition = { x: checkpoint.position.x, y: checkpoint.position.y, z: checkpoint.position.z };
    this.tempSpawnRotation = { x: checkpoint.rotation.x, y: checkpoint.rotation.y, z: checkpoint.rotation.z };
  }

  // Re-applies the temp spawn override (if any) to the live player position/rotation - used on initial play
  // and on every Retry so "R" respects it too. updateOrigin=false keeps this session-only, never touching
  // the player's real positionOrigin/rotationOrigin (the values that actually get serialized to level JSON).
  applyTempSpawn() {
    if (this.tempSpawnPosition == null) return;
    app.player.setPosition(this.tempSpawnPosition, false);
    app.player.setRotation(this.tempSpawnRotation, false);
  }

  // "B,B"/"B,N": flip the selection across its own XZ/YZ plane; never falls back to app.selectedObject during multiselect since it's stale once M is active.
  flipSelection(plane) {
    if (this.exclusiveAction?.name === 'multiselect') {
      if (this.exclusiveAction.stage === 'transform') this.flipMultiselectGroup(plane);
      return;
    }
    this.flipSingleObject(plane);
  }

  flipSingleObject(plane) {
    if (app.selectedObject == null) return;
    this.applyFlip(app.selectedObject, plane);
    app.selectedObject.updateMatrixWorld();
    app.selectedObject.updateHelper();
    app.levelHistory.save('Flipped object');
  }

  // Flips every selected block across the selection box's own XZ/YZ plane, then rebuilds the selection from the result
  flipMultiselectGroup(plane) {
    var action = this.exclusiveAction;
    if (action.selected.length === 0) return;
    var ctrl = action.group;
    if (ctrl == null) return;
    var rotation = ctrl.rotation.z; // Where the box stands now, custom pivot included (it is the box's own centre)
    var nested = this.collectNestedStoredGroups(ctrl); // Before the rebuild re-snapshots their rotations

    action.selected.forEach(obj => {
      this.mirrorAcrossGroupPlane(obj, plane, ctrl.position, rotation);
      obj.setPosition(obj.position);
      this.applyFlip(obj, plane, rotation);
      obj.updateMatrixWorld();
      obj.updateHelper();
    });

    // A nested group's own frame is mirrored along with its members, so what it remembers has to follow (see getGroupBox)
    var mirror = this.flipMirrorAngle(plane, rotation);
    nested.forEach(group => { group.boxRotation = 2 * mirror - (group.boxRotation || 0); });
    // The box's own frame maps onto itself, so the rebuilt box still stands where this one does
    ctrl.boxRotation = rotation;

    // Recompute the whole selection: box, member snapshots and nested rotations all re-derived, never patched
    this.enterMultiselectTransform(ctrl);
    this.updateRender();
  }

  // Mirrors a block's position across the box's own XZ/YZ plane through `centre`; rotation 0 keeps the old expression
  mirrorAcrossGroupPlane(obj, plane, centre, rotation) {
    if (rotation === 0) {
      if (plane === 'xz') obj.position.y = 2 * centre.y - obj.position.y;
      else obj.position.x = 2 * centre.x - obj.position.x;
      return;
    }
    var cos = Math.cos(rotation), sin = Math.sin(rotation);
    var normalX = plane === 'xz' ? -sin : cos; // The box's own Y axis for an XZ mirror, its X axis for a YZ one
    var normalY = plane === 'xz' ? cos : sin;
    var distance = (obj.position.x - centre.x) * normalX + (obj.position.y - centre.y) * normalY;
    obj.position.x -= 2 * distance * normalX;
    obj.position.y -= 2 * distance * normalY;
  }

  // World angle of a flip's mirror line: an XZ flip mirrors about the box's own X axis, a YZ flip about its Y axis
  flipMirrorAngle(plane, rotation = 0) {
    return plane === 'xz' ? rotation : rotation + Math.PI / 2;
  }

  // Flips a block about a mirror line through its own centre, as a real Z rotation off its plane of symmetry:
  // z' = 2*mirror - 2*axis - z. Reflecting a shape that has a symmetry plane is exactly that rotation, so the
  // scale is never touched and body.angle (the only axis Matter reads) follows - visuals and physics stay in step.
  applyFlip(obj, plane, rotation = 0) {
    var axis = obj.getFlipSymmetryAxis();
    var isLegacy = obj.rotation.x !== 0 || obj.rotation.y !== 0; // Flipped under the old encoding, kept rendering as it is
    if (axis == null || isLegacy) {
      // No plane of symmetry to rotate about, or an old flip already on the block: keep toggling the old X/Y flag.
      // A turned box then needs the rest of the way to its own plane, since the flag mirrors about the world one.
      var turn = this.isFlipMirrored(obj.rotation.x, obj.rotation.y) ? 2 * rotation : -2 * rotation;
      if (plane === 'xz') obj.setRotation({ x: obj.rotation.x === 0 ? Math.PI : 0, y: obj.rotation.y, z: obj.rotation.z + turn });
      else obj.setRotation({ x: obj.rotation.x, y: obj.rotation.y === 0 ? Math.PI : 0, z: obj.rotation.z + turn });
      return;
    }
    var mirror = this.flipMirrorAngle(plane, rotation);
    obj.setRotation({ x: obj.rotation.x, y: obj.rotation.y, z: 2 * mirror - 2 * axis - obj.rotation.z });
  }

  saveLevel() {
    if (this.isMultiselectTransform()) this.confirmMultiselectTransform(); // Its blocks keep their edits
    this.detachControls();
    app.level.deselectLevel();
    window.dispatchEvent(new CustomEvent('setSelectedObject'));
    if (app.savedGroups.isEditing()) app.savedGroups.saveEditedGroup();
    else app.level.saveLevelData();
    app.levelHistory.endMerge(); // A move after saving must be a new entry, or exiting wouldn't see it as unsaved
    // Remember the history point we saved at, so exiting right after doesn't re-prompt "save this level?".
    this.savedHistoryIndex = app.levelHistory.historyIndex;
  }

  exitLevel(page = 'level-manager', keepCheckpoint = false) {
    // Only prompt to save when there are edits AND they're unsaved since the last Ctrl+S/save-button.
    var hasEdits = app.levelHistory.history.length > 2;
    var unsaved = app.levelHistory.historyIndex !== this.savedHistoryIndex;
    if (hasEdits && unsaved) {
      // Dispatch new popup from event
      window.dispatchEvent(new CustomEvent('openPopup', {
        detail: {
          class: 'editor',
          text: 'popup.text.save_level',
          inputs: [
            { value: 'popup.button.cancel', type: 'button', callback: () => { window.dispatchEvent(new CustomEvent('closePopup')); }},
            { value: 'popup.button.no', type: 'button', callback: () => { this.saveAndExitLevelEditor(false, page, keepCheckpoint); window.dispatchEvent(new CustomEvent('closePopup')); }},
            { value: 'popup.button.yes', type: 'button', callback: () => { this.saveAndExitLevelEditor(true, page, keepCheckpoint); window.dispatchEvent(new CustomEvent('closePopup')); }},
          ]
        }
      }));
    }
    else this.saveAndExitLevelEditor(false, page, keepCheckpoint);
  }

  saveAndExitLevelEditor(saveLevel, page = 'level-manager', keepCheckpoint = false) {
    // Safety net: resolve any active exclusive action on exit so it can't leave editor actions gated permanently.
    this.cancelAction();

    // A saved group open as a level exits back to the level it was opened from
    if (app.savedGroups.isEditing()) {
      this.detachControls();
      this.clearCustomPivot();
      app.play = false;
      this.setPlaytesting(false);
      if (saveLevel == true) this.saveLevel();
      app.savedGroups.stopEditing();
      // A hard exit still leaves the editor, asking about the level once the group's save popup has closed
      if (page != 'level-manager') {
        if (this.isEditorPopupOpen()) window.addEventListener('popupClosed', () => this.exitLevel(page, keepCheckpoint), { once: true });
        else this.exitLevel(page, keepCheckpoint);
      }
      return;
    }

    this.controlsOrbit.enabled = false;
    this.controlsOrbit.reset();
    this.detachControls();
    this.clearCustomPivot(); // don't carry a stale pivot/proxy into the next editor session
    app.play = false;
    this.setPlaytesting(false);
    if (saveLevel == true) this.saveLevel();
    app.level.clearLevel();
    app.levelHistory.clear();
    this.savedHistoryIndex = null; // next editor session starts "unsaved"
    this.runEnded();
    app.player.cancelRestart(); // A pending death respawn must not fire after leaving
    if (keepCheckpoint == false) app.player.removeCheckpoint();
    app.player.setPosition({ x: 0, y: 0, z: 0 });
    this.resetEditorState(true); // Every tool, mode and toggle starts fresh next session, while the page can still follow its events
    this.controlsOrbit.enabled = false;
    this.resolveEditorState('saveAndExitLevelEditor');
    window.dispatchEvent(new CustomEvent('setPage', { detail: page }));
  }

  undo() {
    var capture = this.captureMultiselectSelection(); // Its blocks are selected again once the reload rebuilt them
    if (this.isMultiselectTransform() && this.exclusiveAction.purpose !== 'chain') this.confirmMultiselectTransform(); // A selected multiselection is deselected first
    var isFastBuild = ['fast-build', 'thin-build', 'draw-build'].includes(this.exclusiveAction?.name);
    if (isFastBuild && this.discardFastBuildBlock()) return; // A block still being placed is the latest addition, it isn't in history yet
    if (this.exclusiveAction != null && isFastBuild == false) return; // Reloading the level would leave the active action holding stale objects
    this.detachControls();
    this.setHoverPreviewObject(null); // The reload rebuilds blocks and groups, the next pointer move picks the hover again
    app.levelHistory.undo();
    window.dispatchEvent(new CustomEvent('setSelectedObject'));
    this.restoreMultiselectSelection(capture);
  }

  // Where each selected block sits in level order, to find the selection again after a history reload
  captureMultiselectSelection() {
    if (this.isMultiselectTransform() == false || this.exclusiveAction.purpose === 'chain') return null;
    var meshes = app.level.children.filter(object => object.type == "Mesh");
    var indices = this.exclusiveAction.selected.map(block => meshes.indexOf(block)).filter(index => index >= 0);
    return indices.length === 0 ? null : { indices: indices, count: meshes.length };
  }

  // Selects the blocks captureMultiselectSelection() recorded again, grouped like any other selection
  restoreMultiselectSelection(capture) {
    if (capture == null) return;
    var meshes = app.level.children.filter(object => object.type == "Mesh");
    if (meshes.length !== capture.count) return; // The reload added or removed blocks, so the recorded places no longer hold the same ones
    var blocks = capture.indices.map(index => meshes[index]).filter(block => block?.isCube === true && block !== app.player);
    if (blocks.length === 0) return;
    var selection = new Multiselection();
    app.level.getOuterMembers(blocks).forEach(member => selection.addMember(member));
    this.selectMultiselection(selection);
  }

  // Fast, thin or draw build: removes the block or stroke still being placed, false if there is none (the build keeps going either way)
  discardFastBuildBlock() {
    var action = this.exclusiveAction;
    var blocks = action.name === 'draw-build' ? (action.blocks || []) : (action.block ? [action.block] : []);
    if (blocks.length === 0) return false;
    blocks.forEach(block => app.level.removeObject(block, true));
    action.block = null;
    action.blocks = null; // Draw build: the stroke ends, the next right-press starts a new one
    action.origin = null;
    if (action.name === 'fast-build') this.setExclusiveActionStage('create');
    this.updateRender();
    return true;
  }

  redo() {
    var capture = this.captureMultiselectSelection(); // Its blocks are selected again once the reload rebuilt them
    if (this.isMultiselectTransform() && this.exclusiveAction.purpose !== 'chain') this.confirmMultiselectTransform(); // A selected multiselection is deselected first
    var isFastBuild = ['fast-build', 'thin-build', 'draw-build'].includes(this.exclusiveAction?.name);
    if (isFastBuild) this.discardFastBuildBlock(); // The reload would leave the build holding a block still being placed
    else if (this.exclusiveAction != null) return; // Reloading the level would leave the active action holding stale objects
    this.detachControls();
    this.setHoverPreviewObject(null); // The reload rebuilds blocks and groups, the next pointer move picks the hover again
    app.levelHistory.redo();
    window.dispatchEvent(new CustomEvent('setSelectedObject'));
    this.restoreMultiselectSelection(capture);
  }

  // A playtest was paused mid-run, its moved objects go back to their start once edited
  runPaused() {
    this.pausedRunRestored = new Set();
    this.resolveEditorState('runPaused');
  }

  // The paused run resumed or restarted, so nothing is left out of place by it
  runEnded() {
    this.pausedRunRestored = null;
    this.resolveEditorState('runEnded');
  }

  // Puts objects a paused run moved back at their start before they're edited, so edits (and saves) never keep where the run left them
  restoreFromPausedRun(objects) {
    if (this.pausedRunRestored == null || this.isEditorPaused() == false) return;
    objects.forEach(object => {
      if (object?.isCube !== true || this.pausedRunRestored.has(object)) return;
      this.pausedRunRestored.add(object);
      object.resetToOrigin();
      object.updateMatrixWorld();
      object.updateHelper();
    });
  }

  rewind() {
    // Full restart to a clean edit state: checkpoint cleared, but the "Set as start position" override stands
    // until the level is exited, so the player (and the camera the page then puts on it) goes back to it
    this.runEnded();
    app.level.retryLevel(false, true);
    app.level.deselectLevel();
    app.levelEditor.detachControls();
    app.pauseLevel();
    window.dispatchEvent(new CustomEvent('setSelectedObject'));
  }

  saveSelectedObject() {
    if (this.selectedMode === 'putty') {

    }
    else {
      // Duplicate before saving
      if (keybinds.isHeld('editorShiftModifier', this.keys)) {
        this.duplicateSelectedObject();
      }
    }

    this.snapshotSelectedObject();
  }

  // Copies properties before transforming, updateSelectedObject() rescales the body from scale0
  snapshotSelectedObject(target = app.selectedObject) {
    if (target) {
      target.position0 = target.position.clone();
      target.scale0 = target.scale.clone();
      target.rotation0 = target.rotation.clone();
    }
  }

  // "0": resets the selected object's z to the "current Z" textbox value (not always 0).
  resetZAxis() {
    if (app.selectedObject) {
      app.selectedObject.position.z = this.currentZ;
      this.updateSelectedObject();
      // Push the new position to the Vue-side coords display, same as the click-select path does.
      window.dispatchEvent(new CustomEvent('setSelectedObject', { detail: app.selectedObject }));
    }
  }

  // What arrow keys edit: the object the active gizmo is attached to (selection, multiselect control block or custom pivot proxy)
  getArrowTarget() {
    if (this.isEditorPaused() == false || this.isEditorPopupOpen()) return null;
    var isHoverWhilePicking = this.isMultiselectSelectionStage() && this.hoverPreviewObject != null; // Hover preview gizmo while picking a group
    if (this.exclusiveAction != null && this.isMultiselectTransform() == false && isHoverWhilePicking == false) return null;
    var controls = this.selectedMode === 'putty' ? this.controlsPutty : this.controlsTransform;
    return controls.object || null;
  }

  // Which property and axis an arrow direction edits in the current gizmo mode and 2D/3D state, null if that arrow does nothing
  getArrowAxis(dirX, dirY) {
    var isVertical = dirY != 0;
    var mode = this.selectedMode;
    if (mode === 'putty') {
      if (this.arrowMode3d) return isVertical ? { property: 'putty', axis: 'z' } : null; // 3D: only up/down, along z
      return { property: 'putty', axis: isVertical ? 'y' : 'x' };
    }
    if (mode === 'translate' || mode === 'scale') {
      var property = mode === 'translate' ? 'position' : 'scale';
      if (this.arrowMode3d) return isVertical ? { property, axis: 'z' } : null; // 3D: only up/down, along z
      return { property, axis: isVertical ? 'y' : 'x' };
    }
    if (mode === 'rotate') {
      if (this.arrowMode3d) return { property: 'rotation', axis: isVertical ? 'x' : 'y' };
      return isVertical ? null : { property: 'rotation', axis: 'z' }; // 2D: only left/right, around z
    }
    return null;
  }

  // The angular step a rotate drag and an arrow press share: 15 degrees at snap 8, scaling with the snap
  getRotationStep() {
    return (Math.PI / 12) * (app.mouse.snap / 8);
  }

  // Arrow keys: steps the gizmo's target to the next snap line (or angle), or glides it while held at snap 0
  nudgeSelection(dirX, dirY) {
    this.selectHoveredGroup();
    var target = this.getArrowTarget();
    if (target == null || this.getArrowAxis(dirX, dirY) == null) return;
    var isFine = app.storage.readSettings().levelEditor.arrowKeysFineControl == true;
    var isRotate = this.selectedMode === 'rotate';
    if (isRotate == false && isFine == false && !app.mouse.snap) return this.holdFreeNudge(dirX, dirY, target); // Snap 0 is free placement

    // Rotation matches the gizmo's own step: its angular step when snap > 1 in normal mode, otherwise 1 degree
    var isAngularStep = isFine == false && app.mouse.snap > 1 && this.snapMode === 'normal';
    var step = isRotate ? (isAngularStep ? this.getRotationStep() : Math.PI / 180) : (isFine ? 1 : app.mouse.snap);
    var edit = this.beginArrowEdit(target);
    if (this.applyArrowStep(target, dirX, dirY, step, true)) this.commitArrowEdit(edit);
    else if (edit.object) edit.object.scale0 = null; // A stale snapshot would rescale the body on a later commit
  }

  // Starts an arrow edit like a gizmo mouseDown, the record says what to commit even if the selection changes mid-glide
  beginArrowEdit(target) {
    var edit = { target, object: this.getGizmoObject(), mode: this.selectedMode, isGroup: this.isMultiselectTransform() };
    if (edit.isGroup == false) this.snapshotSelectedObject(edit.object);
    return edit;
  }

  // One arrow step on the target: snapToLine steps to the next multiple of amount, otherwise it moves by amount (glide).
  // Rotation always steps relatively, by amount, like the rotate gizmo's own angular stepping.
  applyArrowStep(target, dirX, dirY, amount, snapToLine) {
    var edit = this.getArrowAxis(dirX, dirY);
    if (edit == null) return false;
    var dir = dirX + dirY; // One of them is 0
    if (edit.property === 'rotation' && edit.axis !== 'y') dir = -dir; // Right turns clockwise, up tips the top away
    var stepsToLine = snapToLine && edit.property !== 'rotation';
    var next = value => stepsToLine ? (dir > 0 ? (Math.floor(value / amount + 1e-9) + 1) * amount : (Math.ceil(value / amount - 1e-9) - 1) * amount) : value + dir * amount;

    if (edit.property === 'putty') {
      var putty = this.controlsPutty;
      var point = this.getPuttyArrowPoint();
      var other = point === putty.pointA ? putty.pointB : putty.pointA;
      var world = point.getWorldPosition(new Vector3());
      world[edit.axis] = next(world[edit.axis]);
      if (world.distanceTo(other.getWorldPosition(new Vector3())) < 1e-6) return false; // Zero length would collapse the block
      var pivot = this.getPuttyPivot(point); // Centre snap keeps the other end's joint in place
      putty.movePoint(point, world);
      if (pivot != null) this.alignPuttyToPivot(point, world, pivot, false);
    }
    else {
      var vector = target[edit.property];
      var value = next(vector[edit.axis]);
      if (edit.property === 'position' && edit.axis === 'z') value = getVisibleZ(app.level.editorLayers, value, dir); // Skips past hidden layers
      if (edit.property === 'scale') {
        value = Math.max(value, snapToLine ? amount : FREE_NUDGE_STEP); // Never collapse or turn inside out
        if (dir < 0 && value >= vector[edit.axis]) return false; // Already at the smallest size, shrinking mustn't grow it
      }
      vector[edit.axis] = value;
    }
    this.afterArrowChange(target);
    return true;
  }

  // Live updates after an arrow step, like the gizmo's objectChange handler minus vertex snap (it would fight the step)
  afterArrowChange(target) {
    target.updateMatrixWorld();
    if (this.isMultiselectTransform()) this.updateGroupTransform();
    else if (this.pivotProxyTarget && target === this.pivotProxy) this.updatePivotRotation();
    else if (this.selectedMode === 'scale') this.applyBlockScaleLock(target);
    if (target.updateHelper) target.updateHelper();
    var object = this.getGizmoObject();
    if (object) object.updateHelper(); // Hitbox follows in real time
    window.dispatchEvent(new CustomEvent('objectChange', { detail: object })); // Live coords display
    this.updateRender();
  }

  // The real block the gizmo edits: a hover-previewed block, else the selection
  getGizmoObject() {
    return this.hoverPreviewObject || app.selectedObject;
  }

  // Blocks that colour/opacity/death block edits apply to: a multiselection's blocks
  getPropertyTargets(object) {
    if (this.isMultiselectTransform() && object === this.exclusiveAction.group) return this.exclusiveAction.selected;
    return object ? [object] : [];
  }

  // Ends an arrow edit like a gizmo mouseUp: syncs the body and saves one merged history entry per object and mode
  commitArrowEdit(edit) {
    if (edit.isGroup || edit.object == null) return; // A group transform saves when it's confirmed
    if (edit.target === this.pivotProxy) this.snapshotPivotProxy();
    var key = edit.mode === 'translate' ? this.getTranslateHistoryKey(edit.object) : edit.mode + ':' + edit.object.uuid;
    this.updateSelectedObject(key, edit.object);
    if (edit.mode === 'putty' && this.controlsPutty.object === edit.object) this.controlsPutty.updateHelper();
    window.dispatchEvent(new CustomEvent('setSelectedObject', { detail: app.selectedObject })); // Refreshes the coords display
  }

  getPuttyArrowPoint() {
    return this.puttyArrowPoint === 'A' ? this.controlsPutty.pointA : this.controlsPutty.pointB;
  }

  // Tab: toggles 2D/3D arrow keys
  toggleArrowMode() {
    this.setArrowMode3d(!this.arrowMode3d);
  }

  // Shift+Tab in putty: switches which node the arrows move
  switchPuttyNode() {
    if (this.selectedMode !== 'putty') return;
    this.puttyArrowPoint = this.puttyArrowPoint === 'A' ? 'B' : 'A';
    this.controlsPutty.setKeyboardPoint(this.getPuttyArrowPoint());
    this.updateRender();
  }

  setArrowMode3d(is3d) {
    if (this.arrowMode3d === is3d) return;
    this.arrowMode3d = is3d;
    window.dispatchEvent(new CustomEvent('arrowMode3dChanged', { detail: { is3d } }));
  }

  // Snap 0: a held arrow glides the target from keydown to keyup on an app.interval loop, OS key repeats are ignored
  holdFreeNudge(dirX, dirY, target) {
    var nudge = this.freeNudge;
    if (nudge.edit != null && nudge.edit.target !== target) this.stopFreeNudge();
    nudge = this.freeNudge;
    nudge.held[dirX + ',' + dirY] = { x: dirX, y: dirY };
    if (nudge.active) return;
    nudge.active = true;
    nudge.edit = this.beginArrowEdit(target);
    if (this.freeNudgeLoop == null) this.freeNudgeLoop = app.interval.add(loop => this.updateFreeNudge(loop)) - 1; // add() returns the new length
    app.interval.resume(this.freeNudgeLoop);
    this.stepFreeNudge(1); // A tap still moves one step
  }

  // Every frame: distance is carried over so only whole steps are moved
  updateFreeNudge(loop) {
    var nudge = this.freeNudge;
    if (this.getArrowTarget() !== nudge.edit.target || this.selectedMode !== nudge.edit.mode) return this.stopFreeNudge(); // Mode, selection or editor state changed mid-hold
    var delta = Math.min(loop.delta, 100); // A hitch mustn't jump the block far
    nudge.carry += FREE_NUDGE_SPEED * (delta / 1000) / FREE_NUDGE_STEP;
    var steps = Math.floor(nudge.carry);
    nudge.carry -= steps;
    if (steps > 0) this.stepFreeNudge(steps);
  }

  stepFreeNudge(steps) {
    var nudge = this.freeNudge;
    var dx = 0, dy = 0;
    Object.values(nudge.held).forEach(dir => { dx += dir.x; dy += dir.y; });
    var distance = steps * FREE_NUDGE_STEP;
    var target = nudge.edit.target;
    if (dx != 0 && this.applyArrowStep(target, dx, 0, distance, false)) nudge.moved = true; // Opposite keys cancel out
    if (dy != 0 && this.applyArrowStep(target, 0, dy, distance, false)) nudge.moved = true;
  }

  // Arrow keyup: drops that direction, the glide ends once none are held
  releaseNudge(dirX, dirY) {
    delete this.freeNudge.held[dirX + ',' + dirY];
    if (Object.keys(this.freeNudge.held).length == 0) this.stopFreeNudge();
  }

  // Ends the glide; the whole hold commits as one edit
  stopFreeNudge() {
    var nudge = this.freeNudge;
    if (this.freeNudgeLoop != null) app.interval.pause(this.freeNudgeLoop);
    this.freeNudge = { held: {}, active: false, edit: null, moved: false, carry: 0 };
    if (nudge.moved && nudge.edit != null) this.commitArrowEdit(nudge.edit);
    else if (nudge.edit?.object) nudge.edit.object.scale0 = null; // A stale snapshot would rescale the body on a later commit
  }

  // Shift/Ctrl/Alt + arrows: camera pan, orbit or zoom, every frame from keydown to keyup
  holdCameraKey(kind, x, y) {
    if (this.isEditorPaused() == false || this.isEditorPopupOpen()) return;
    this.cameraKeys[kind][x + ',' + y] = { x, y };
    if (this.cameraKeysActive) return;
    this.cameraKeysActive = true;
    if (this.cameraKeyLoop == null) this.cameraKeyLoop = app.interval.add(loop => this.updateCameraKeys(loop)) - 1; // add() returns the new length
    app.interval.resume(this.cameraKeyLoop);
  }

  releaseCameraKey(kind, x, y) {
    delete this.cameraKeys[kind][x + ',' + y];
    var keys = this.cameraKeys;
    if (Object.keys(keys.pan).length + Object.keys(keys.orbit).length + Object.keys(keys.zoom).length == 0) this.stopCameraKeys();
  }

  stopCameraKeys() {
    if (this.cameraKeyLoop != null) app.interval.pause(this.cameraKeyLoop);
    this.cameraKeysActive = false;
    this.cameraKeys = { pan: {}, orbit: {}, zoom: {} };
  }

  updateCameraKeys(loop) {
    if (this.isEditorPaused() == false || this.isEditorPopupOpen()) return this.stopCameraKeys();
    var dt = Math.min(loop.delta, 100) / 1000; // A hitch mustn't throw the camera far
    var sum = held => Object.values(held).reduce((total, dir) => ({ x: total.x + dir.x, y: total.y + dir.y }), { x: 0, y: 0 });
    var pan = sum(this.cameraKeys.pan), orbit = sum(this.cameraKeys.orbit), zoom = sum(this.cameraKeys.zoom);
    var camera = app.camera;
    var target = this.controlsOrbit.target;

    // Pan along the screen, moving the orbit target too so the view direction is kept
    if (pan.x != 0 || pan.y != 0) {
      var amount = camera.position.distanceTo(target) * CAMERA_KEY_PAN_SPEED * dt;
      camera.updateMatrixWorld();
      _cameraPan.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(pan.x * amount);
      _cameraPanUp.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(pan.y * amount);
      _cameraPan.add(_cameraPanUp);
      camera.position.add(_cameraPan);
      target.add(_cameraPan);
    }

    // Orbit around the target in spherical coordinates relative to camera.up, like OrbitControls
    if (orbit.x != 0 || orbit.y != 0) {
      _cameraOffset.subVectors(camera.position, target);
      _cameraUpQuat.setFromUnitVectors(camera.up, _worldUp);
      _cameraOffset.applyQuaternion(_cameraUpQuat);
      _cameraSpherical.setFromVector3(_cameraOffset);
      _cameraSpherical.theta += orbit.x * CAMERA_KEY_ORBIT_SPEED * dt; // The view turns the arrow's way
      _cameraSpherical.phi -= orbit.y * CAMERA_KEY_ORBIT_SPEED * dt;
      _cameraSpherical.makeSafe();
      _cameraOffset.setFromSpherical(_cameraSpherical).applyQuaternion(_cameraUpQuat.invert());
      camera.position.copy(target).add(_cameraOffset);
    }

    // Zoom toward the target, clamped like the scroll wheel
    if (zoom.y != 0) {
      _cameraOffset.subVectors(camera.position, target);
      var distance = _cameraOffset.length() * Math.exp(-zoom.y * CAMERA_KEY_ZOOM_SPEED * dt);
      distance = Math.max(this.controlsOrbit.minDistance, Math.min(this.controlsOrbit.maxDistance, distance));
      camera.position.copy(target).add(_cameraOffset.setLength(distance));
    }

    this.controlsOrbit.update();
    camera.updateMatrixWorld();
    this.updateHoverPreview({ clientX: app.window.innerWidth / 2, clientY: app.window.innerHeight / 2 }); // Keyboard camera moves treat the cursor as centred
    this.updateRender();
  }

  // History merge key shared by every way of moving one object, so back-to-back moves of it are one undo step
  getTranslateHistoryKey(object) {
    return 'translate:' + object.uuid;
  }

  // Called from the level-editor UI's "current Z" textbox; new blocks spawn here, and "0" resets to here.
  setCurrentZ(value) {
    this.currentZ = value;
  }

  // Whether layers hide the block while editing
  isLayerHidden(object) {
    return object !== app.player && isZHidden(app.level.editorLayers, this.getLayerZ(object));
  }

  // The z layers place a block at: a stored group counts as one object, so every member follows the group's own z
  getLayerZ(object) {
    var group = app.level.getOuterGroup(object);
    return (group == null ? object : this.getGroupLayerBlock(group) || object).position.z;
  }

  // The block a stored group's layer follows: the first one it holds, nested groups included
  getGroupLayerBlock(group) {
    var member = group.members[0];
    while (member != null && member.isMultiselection === true) member = member.members[0];
    return member || null;
  }

  // Filter of blocks hidden by layers for culling and picking, null when nothing is hidden
  getLayerHiddenFilter() {
    if (this.isEditorPaused() == false || hasHiddenLayers(app.level.editorLayers) == false) return null;
    return object => this.isLayerHidden(object);
  }

  // Translate snap: moves the object's z to the nearest visible z, ignoring the editor snap
  applyLayerSnap(object) {
    var z = getVisibleZ(app.level.editorLayers, object.position.z);
    if (z === object.position.z) return;
    object.position.z = z;
    object.updateMatrixWorld();
  }

  // After the Manage Layers popup edits app.level.editorLayers
  layersChanged() {
    this.updateRender();
  }

  // The orbit's centre projected straight onto the z plane
  getOrbitCentreOnZ(z = 0) {
    var target = this.controlsOrbit.target;
    return new Vector3(target.x, target.y, z);
  }

  // "[" moves the orbit target to z=0 and resets the camera onto it, unrotated, at the default zoom relative to the current Z-plane
  resetCameraZRotation() {
    var centre = this.getOrbitCentreOnZ();
    this.controlsOrbit.target.copy(centre);
    app.camera.position.set(centre.x, centre.y, app.camera.position.zDefault + this.currentZ);
    app.camera.rotation.set(0, 0, 0);
    this.controlsOrbit.update();
    app.camera.updateMatrixWorld();
    this.updateRender();
  }

  // Entering a level: camera looks straight at 0,0 at the level's zoom, saved as the orbit reset state
  resetCameraToOrigin() {
    app.camera.position.zDefault = app.level.zoom || app.storage.readSettings().invalidatingSettings.zoom;
    app.camera.position.set(0, 0, app.camera.position.zDefault);
    app.camera.rotation.set(0, 0, 0);
    this.controlsOrbit.target.set(0, 0, 0);
    this.controlsOrbit.update();
    app.camera.updateMatrixWorld();
    this.controlsOrbit.saveState();
  }

  // Reset camera state: zoomed out to the zoom setting and looking straight at the player
  isCameraReset() {
    var camera = app.camera.position;
    var target = this.controlsOrbit.target;
    var player = app.player.position;
    var epsilon = 0.001;
    return Math.abs(camera.x - player.x) < epsilon && Math.abs(camera.y - player.y) < epsilon && Math.abs(camera.z - camera.zDefault) < epsilon &&
      Math.abs(target.x - player.x) < epsilon && Math.abs(target.y - player.y) < epsilon;
  }

  // "]" popup: type an exact camera X or Y directly.
  setCameraX(value) {
    var delta = (parseFloat(value) || 0) - app.camera.position.x;
    app.camera.position.x += delta;
    this.controlsOrbit.target.x += delta; // Pan the orbit target too so the view direction is kept
    app.camera.updateMatrixWorld();
    this.updateRender();
  }

  setCameraY(value) {
    var delta = (parseFloat(value) || 0) - app.camera.position.y;
    app.camera.position.y += delta;
    this.controlsOrbit.target.y += delta; // Pan the orbit target too so the view direction is kept
    app.camera.updateMatrixWorld();
    this.updateRender();
  }

  // Syncs the body to the mesh after an edit and saves history; mergeKey defaults to merging only translate edits
  updateSelectedObject(mergeKey, target = app.selectedObject) {
    // A multiselection has no body, its blocks follow it instead
    if (target?.isMultiselection) {
      this.updateGroupTransform();
      return;
    }
    if (mergeKey === undefined) mergeKey = this.selectedMode === 'translate' ? this.getTranslateHistoryKey(target) : null;

    // Update offset for duplication, kept until the user manually selects or deselects a block
    if (keybinds.isHeld('editorShiftModifier', this.keys)) {
      this.duplicateOffset.copy(target.position).sub(target.position0);
    }

    // Add/remove the physics body based on the object's z depth
    this.updateObjectPhysicsState(target);

    // Update body position
    target.setPosition(target.getPosition());

    // Update body scale (reset transformation first)
    var tempAngle = target.rotation.z;
    target.setRotation(0, false);
    target.setBodyScale(target.scale.x / target.scale0?.x || 1, target.scale.y / target.scale0?.y || 1);
    target.scale0 = null; // Only a drag (saveSelectedObject) scales the mesh ahead of the body, later calls mustn't rescale it
    target.setRotation(tempAngle, false); // Revert angle
    target.setScale(target.getScale());

    // Refresh body rotation
    target.setRotation(target.getRotation());
    app.levelHistory.save('Object updated', mergeKey);
  }

  attachControls(target) {
    if (!target) return;
    this.restoreFromPausedRun([target]); // A multiselection's blocks were restored when it was made
    // Rotate mode with a custom pivot set: attach the gizmo to an invisible proxy at the pivot instead of the
    // object itself, then remap the real object from the proxy's rotation each frame (see updatePivotRotation()).
    var usePivotProxy = this.selectedMode === 'rotate' && this.customPivot != null && target === app.selectedObject && this.isMultiselectTransform() == false;
    if (usePivotProxy) this.attachPivotProxy(target);
    else {
      this.detachPivotProxy();
      this.controlsTransform.attach(target);
      this.controlsPutty.attach(target);
    }
    this.applyControlsModeState();
  }

  attachPivotProxy(target) {
    if (this.pivotProxy == null) {
      this.pivotProxy = new Object3D();
      app.scene.add(this.pivotProxy);
    }
    this.pivotProxy.position.set(this.customPivot.x, this.customPivot.y, this.customPivot.z);
    this.pivotProxy.rotation.set(0, 0, 0);
    this.pivotProxy.updateMatrixWorld();
    this.pivotProxyTarget = target;
    this.pivotProxySnapshot = {
      x: target.position.x, y: target.position.y, z: target.position.z,
      rx: target.rotation.x, ry: target.rotation.y, rz: target.rotation.z
    };
    this.controlsPutty.detach();
    this.controlsTransform.attach(this.pivotProxy);
  }

  detachPivotProxy() {
    this.pivotProxyTarget = null;
    this.pivotProxySnapshot = null;
  }

  detachControls() {
    this.detachPivotProxy();
    this.controlsTransform.detach();
    this.controlsPutty.detach();
    this.applyControlsModeState();
  }

  applyControlsModeState() {
    const mode = this.selectedMode || 'translate';
    const hasSelection = this.controlsTransform.object != null;
    const isPuttyActive = hasSelection && mode == 'putty';

    this.controlsPutty.getHelper().visible = isPuttyActive;
    this.controlsPutty.enabled = isPuttyActive;
    this.controlsTransform.getHelper().visible = hasSelection && mode != 'putty';
    this.controlsTransform.enabled = mode != 'putty';

    if (mode != 'putty') {
      this.controlsTransform.setMode(mode);
      if (mode == 'translate') {
        this.controlsTransform.showX = true;
        this.controlsTransform.showY = true;
        this.controlsTransform.showZ = true;
      }
      else if (mode == 'scale') {
        this.controlsTransform.showX = true;
        this.controlsTransform.showY = true;
        this.controlsTransform.showZ = true;
      }
      else if (mode == 'rotate') {
        this.controlsTransform.showX = this.controlsTransform.showAll; // Default false
        this.controlsTransform.showY = this.controlsTransform.showAll; // Default false
        this.controlsTransform.showZ = true;
      }
    }
  }

  // "H" toggles hover-preview: while on, hovering any object shows the active tool's gizmo without clicking.
  toggleHoverPreview() {
    this.hoverPreviewEnabled = !this.hoverPreviewEnabled;
    // Never re-attach mid-drag (would yank the gizmo out from under an active drag) - endHoverDrag() finishes this once the drag ends.
    if (this.hoverPreviewEnabled == false && this.isHoverDragBlocked() == false) this.clearHoverPreview();
    else if (this.hoverPreviewEnabled && this.lastPointer != null) this.updateHoverPreview(this.lastPointer); // Picks up what's under the still cursor
  }

  // Whether a drag is already in progress (on either control), so hover shouldn't retarget the gizmo mid-drag.
  isHoverDragBlocked() {
    return this.controlsTransform.dragging === true || this.puttyDragging === true;
  }

  // Whether the cursor is currently over the active gizmo itself (its own picker geometry), not the hovered block.
  isMouseOverGizmo() {
    return this.controlsTransform.axis != null || this.puttyHovering === true;
  }

  // Re-point the gizmo at whatever's under the cursor while hover-preview is on; no-op if nothing changed.
  updateHoverPreview(e) {
    if (this.hoverPreviewEnabled == false) return;
    if (this.isEditorPaused() == false) return;
    if (this.isHoverDragBlocked()) return; // don't interrupt an in-progress drag elsewhere
    if (this.dragMove.enabled) return;
    // Stay out of other editor modes, except while picking a multiselect group, where hovering still shows a gizmo
    if ((this.exclusiveAction != null || this.isVanillaClickingSuppressed()) && this.isMultiselectSelectionStage() == false) return;

    var target = app.mouse.clickObject(e);
    // A grouped block previews its outermost group, which can't be picked up while another action is running
    var outerGroup = target != null ? app.level.getOuterGroup(target) : null;
    if (outerGroup != null) target = this.canPerformEditorAction() ? outerGroup : null;
    var current = this.hoverPreviewObject || app.selectedObject;
    if (target === current) return;

    if (target) {
      this.setHoverPreviewObject(target);
      if (target.isStoredGroup) this.placeGroupOnBox(target, this.getGroupBox(target.getBlocks(), target.boxRotation || 0));
      this.attachControls(target);
    }
    // Stay attached while the cursor is over the gizmo itself, even though it's no longer over the block.
    else if (this.isMouseOverGizmo() == false) this.clearHoverPreview();
  }

  // Drop the hover-only attach, falling back to the real selection (if any) or nothing.
  clearHoverPreview() {
    this.setHoverPreviewObject(null);
    if (app.selectedObject) this.attachControls(app.selectedObject);
    else this.detachControls();
  }

  // Sets the hover-only attach, a previewed group that isn't selected drops its outlines
  setHoverPreviewObject(object) {
    var previous = this.hoverPreviewObject;
    this.hoverPreviewObject = object;
    if (previous?.isStoredGroup && previous !== object && previous !== this.exclusiveAction?.group) {
      previous.hideOutlines();
      previous.removeFromParent();
    }
  }

  // A hovered group becomes the selected multiselection before an edit, so the edit remaps its blocks
  selectHoveredGroup() {
    var group = this.hoverPreviewObject;
    var isAttached = this.controlsTransform.object === group || this.controlsPutty.object === group;
    return group?.isStoredGroup === true && isAttached && this.selectMultiselection(group);
  }

  // A drag starting on a hover-only attach borrows app.selectedObject for its duration (body-sync relies on it).
  beginHoverDrag() {
    if (this.selectHoveredGroup()) return; // A group stays selected after the drag instead
    if (this.hoverPreviewObject && app.selectedObject !== this.hoverPreviewObject) {
      this.hoverDragActive = true;
      this.hoverDragRestoreTo = app.selectedObject;
      app.selectedObject = this.hoverPreviewObject;
    }
  }

  // Hands app.selectedObject back once a borrowed hover-drag finishes.
  endHoverDrag() {
    if (this.hoverDragActive == false) return;
    app.selectedObject = this.hoverDragRestoreTo;
    this.hoverDragActive = false;
    this.hoverDragRestoreTo = null;
    // "H" was toggled off mid-drag: finish the deferred cleanup now that it's safe to re-attach.
    if (this.hoverPreviewEnabled == false) this.clearHoverPreview();
  }

  setMode(mode) {
    // Swap Putty axis if putty mode is selected again
    if (mode == 'putty' && this.selectedMode == 'putty') {
      const currentAxis = this.controlsPutty.axis || 'X';
      const currentIndex = this.puttyAxes.indexOf(currentAxis);
      const nextIndex = (currentIndex + 1) % this.puttyAxes.length;
      
      // Update putty controls axis and color
      this.controlsPutty.axis = this.puttyAxes[nextIndex];
      this.controlsPutty.updateHelper();
    }

    // Update mode state
    if (this.selectedMode === 'rotate' && mode !== 'rotate') this.clearCustomPivot(); // The pivot only exists for rotating
    this.selectedMode = mode;
    this.applyControlsModeState();
    this.attachControls(app.selectedObject);

    // Dispatch level editor mode change
    window.dispatchEvent(new CustomEvent('setSelectedMode', { detail: mode }));
  }

  selectObjectType(type, checkNull = true, saveHistory = true) {
    // Swap object by type (not a multiselection)
    if (app.selectedObject != null && app.selectedObject.isMultiselection !== true && checkNull == true) {
      app.selectedObject = app.level.changeObjectType(app.selectedObject, type);
      app.selectedObject.select(true);
      app.levelEditor.attachControls(app.selectedObject);
      if (saveHistory == true) app.levelHistory.save('Changed object to ' + type);
      window.dispatchEvent(new CustomEvent('setSelectedObject', { detail: app.selectedObject }));
    }

    // Set new selected object type
    app.levelEditor.selectedObjectType = type;
  }

  // Block Properties popup: sets one axis of an object's position, rotation or scale exactly, then syncs the body and saves
  setObjectTransform(object, property, axis, value) {
    this.snapshotSelectedObject(object);
    object[property][axis] = value;
    object.updateMatrixWorld();
    object.updateHelper();
    this.updateSelectedObject(null, object);
    if (object === app.selectedObject) this.attachControls(object); // Refreshes a custom pivot proxy's snapshot
    window.dispatchEvent(new CustomEvent('setSelectedObject', { detail: app.selectedObject }));
  }

  toggleSelectedObjectStaticState() {
    app.selectedObject.toggleStatic();
    app.selectedObject = app.level.refreshObject(app.selectedObject);
    app.selectedObject.select(true);
    app.levelEditor.attachControls(app.selectedObject);
    app.levelHistory.save('Updated object state');
    window.dispatchEvent(new CustomEvent('setSelectedObject', { detail: app.selectedObject }));
  }

  // Whether a popup/dialog is open under either UI theme (`.dialog`/`.popup`, excluding the always-in-DOM `.settings` panel).
  isEditorPopupOpen() {
    var blockers = document.querySelectorAll('.dialog:not(.settings), .popup:not(.settings)');
    for (var i = 0; i < blockers.length; i++) {
      if (window.getComputedStyle(blockers[i]).display != 'none') return true;
    }
    return false;
  }

  // Objects an edit in progress may be moving before it's saved, always drawn and picked even if the culling grid is stale
  getActiveObjects() {
    var action = this.exclusiveAction;
    var objects = [app.selectedObject, this.hoverPreviewObject, this.pivotProxyTarget, this.controlsTransform.object, this.controlsPutty.object].filter(object => object?.isMultiselection !== true);
    if (action != null) {
      if (Array.isArray(action.selected)) objects.push(...action.selected);
      objects.push(action.block);
    }
    return objects.filter(object => object != null);
  }

  // Editing, not a playtest held by a popup (a textbox or the finish screen also stop play)
  isEditorPaused() {
    return app.state == 'level-editor' && app.play == false && this.isPlaytesting !== true;
  }

  setPlaytesting(state) {
    this.isPlaytesting = state;
    if (state == false) this.cameraUnlocked = false; // Camera-unlocked play ends with the playtest
    this.resolveEditorState('setPlaytesting:' + state);
  }

  setCameraUnlocked(state) {
    this.cameraUnlocked = state === true;
  }

  isCameraUnlocked() {
    return this.cameraUnlocked === true;
  }

  // Gates starting a new exclusive editor action: paused, no popup, and nothing else holding exclusiveAction.
  canPerformEditorAction() {
    return this.isEditorPaused() && this.exclusiveAction == null && this.isEditorPopupOpen() == false;
  }

  // Gates "C" confirm: unlike canPerformEditorAction(), doesn't check exclusiveAction since confirm's job is to resolve it.
  canConfirmAction() {
    return this.isEditorPaused() && this.isEditorPopupOpen() == false;
  }

  // Claims the exclusive-action slot for a multi-step editor action; `confirm`/`cancel` default to releasing the slot.
  // `purpose` optionally distinguishes an action reusing another's mechanism for a different end result
  // (e.g. "P" chain reuses the "multiselect" name/staging but sets purpose 'chain' - see armChainMode()).
  startExclusiveAction(name, { confirm, cancel, purpose } = {}) {
    this.exclusiveAction = {
      name: name,
      purpose: purpose || null,
      confirm: confirm || (() => this.endExclusiveAction()),
      cancel: cancel || (() => this.endExclusiveAction())
    };
    window.dispatchEvent(new CustomEvent('levelEditorActionStarted', { detail: { name, purpose: purpose || null } }));
    this.resolveEditorState('startExclusiveAction:' + name);
    return this.exclusiveAction;
  }

  endExclusiveAction() {
    var name = this.exclusiveAction?.name;
    this.exclusiveAction = null;
    if (name) window.dispatchEvent(new CustomEvent('levelEditorActionEnded', { detail: { name } }));
    this.resolveEditorState('endExclusiveAction:' + name);
  }

  // Updates the active exclusive action's stage and announces the change
  setExclusiveActionStage(stage) {
    if (this.exclusiveAction == null) return;
    this.exclusiveAction.stage = stage;
    window.dispatchEvent(new CustomEvent('levelEditorActionStageChanged', { detail: { name: this.exclusiveAction.name, stage } }));
    this.resolveEditorState('setExclusiveActionStage:' + stage);
  }

  // "C"/"V" keybinds: resolve whatever's currently claiming exclusiveAction; no-op when nothing is active.
  confirmAction() {
    if (this.exclusiveAction) this.exclusiveAction.confirm();
  }

  cancelAction() {
    if (this.exclusiveAction) this.exclusiveAction.cancel();
  }

  // "V": turns off one mode per press, returns false when none of these was on
  cancelMode() {
    if (this.exclusiveAction) this.cancelAction();
    else if (this.forceBuildEnabled) this.toggleForceBuild();
    else if (this.hoverPreviewEnabled) this.toggleHoverPreview();
    else if (this.arrowMode3d) this.setArrowMode3d(false);
    else return false;
    return true;
  }

  // ============================== Editor state resolver ==============================
  // One place decides what interactive editor state may be live right now and puts every state-dependent flag
  // back in step with it, so a new tool inherits its teardown instead of having to remember one. Same idea as
  // syncPivotMarker() above, applied to interaction state: called from updateRender() - which every transition
  // already ends with, directly or through the events it dispatches - and explicitly from the transitions below.

  // The authoritative inputs every interactive flag is derived from - deliberately cheap and free of DOM reads,
  // so updateRender() can run it per pointer move (popup state stays an on-demand isEditorPopupOpen() check).
  getEditorState() {
    return {
      inEditor: app.state == 'level-editor',
      playing: app.play == true,
      editing: this.isEditorPaused(),
      action: this.exclusiveAction?.name || null,
      purpose: this.exclusiveAction?.purpose || null,
      stage: this.exclusiveAction?.stage || null,
      settling: this.chainSettling === true,
      dragMoveHeld: keybinds.isHeld('editorDragMove', this.keys),
      shiftHeld: keybinds.isHeld('editorShiftModifier', this.keys)
    };
  }

  // Which orbit-camera buttons the current state allows - the one answer the per-tool calls are measured against
  getOrbitPolicy(state = this.getEditorState()) {
    return {
      interaction: this.dragMove.enabled == false && state.settling == false, // "Q" slides a block instead of moving the camera
      left: (state.action === 'multiselect' && state.stage === 'marquee') == false, // Left draws the box select
      right: state.action !== 'thin-build' && state.action !== 'draw-build' // Right draws the bar/stroke
    };
  }

  // Puts the orbit handles in step with the policy, so a tool that failed to restore one heals on the next frame
  applyOrbitPolicy(state = this.getEditorState()) {
    var policy = this.getOrbitPolicy(state);
    this.setOrbitInteractionEnabled(policy.interaction);
    this.setOrbitLeftEnabled(policy.left);
    this.setOrbitRightEnabled(policy.right);
  }

  // A gizmo drag whose controls were detached out from under it (history reload, group teardown, playtest start)
  // never fires its own end event, so its drag-scoped state is released here instead.
  releaseStrandedDrag() {
    if (this.puttyDragging && this.controlsPutty.object == null) {
      this.puttyDragging = false;
      this.puttyPivot = null;
      this.puttyLine = null;
    }
    if (this.controlsTransform.dragging !== true) this.rotationDragStart = null;
    // A borrowed hover drag with nothing attached at all can never finish the normal way: drop the borrow without
    // handing app.selectedObject back, since whatever detached the controls has already decided what is selected.
    if (this.hoverDragActive && this.controlsTransform.object == null && this.controlsPutty.object == null) {
      this.hoverDragActive = false;
      this.hoverDragRestoreTo = null;
    }
  }

  // Clears interactive state that cannot be true in the current editor state, then re-asserts the derived handles.
  // Idempotent and safe at any time: every clear below is already a no-op when nothing leaked. `reason` only labels
  // the dev-mode report. Never changes what a tool does - only where its state is decided.
  resolveEditorState(reason = null) {
    if (this.resolvingEditorState) return; // Its own clears dispatch events that render again
    this.resolvingEditorState = true;
    // finally, so a throw anywhere below can't leave the guard stuck and turn the resolver itself off for good
    try {
      var state = this.getEditorState();
      this.checkEditorStateInvariants(state, reason);

      // Held-key modes are derived from the keys actually down, so a missed keyup can't outlive one frame
      if (this.dragMove.enabled && (state.inEditor == false || state.dragMoveHeld == false)) this.disableDragMove();
      if (this.controlsPutty.lockRotation && state.shiftHeld == false) this.controlsPutty.lockRotation = false;

      this.releaseStrandedDrag();

      // Edit-only overlays and held-key loops stop as soon as the editor isn't editing
      if (state.editing == false) {
        this.hideMarquee();
        if (this.freeNudge.active) this.stopFreeNudge();
        if (this.cameraKeysActive) this.stopCameraKeys();
      }

      // Nothing the editor owns stays live once the level editor itself is gone
      if (state.inEditor == false) {
        this.clearFlipChord();
        if (this.hoverPreviewObject != null) this.clearHoverPreview();
      }

      this.applyOrbitPolicy(state);
    }
    finally {
      this.resolvingEditorState = false;
    }
  }

  // Dev-mode only: reports interactive state that is set while the state it belongs to isn't active, naming the
  // transition that had to clear it. import.meta.env.DEV is false in every build, so the body is dropped from
  // production bundles, and the whole check is wrapped so a reporting mistake can never reach the player.
  checkEditorStateInvariants(state, reason) {
    if (import.meta.env.DEV !== true) return;
    try {
      var leaks = [];
      if (this.dragMove.enabled && state.dragMoveHeld == false) leaks.push('dragMove.enabled without its key held');
      if (this.dragMove.state == 'moving' && this.dragMove.enabled == false) leaks.push('dragMove mid-move while disabled');
      if (this.controlsPutty.lockRotation && state.shiftHeld == false) leaks.push('controlsPutty.lockRotation without Shift held');
      if (this.puttyDragging && this.controlsPutty.object == null) leaks.push('puttyDragging with nothing attached');
      if (this.hoverDragActive && this.controlsTransform.object == null && this.controlsPutty.object == null) leaks.push('hoverDragActive with nothing attached');
      if (this.marqueeVisible && state.editing == false) leaks.push('marquee drawn while not editing');
      if (this.freeNudge.active && state.editing == false) leaks.push('arrow-key glide running while not editing');
      if (this.cameraKeysActive && state.editing == false) leaks.push('camera keys running while not editing');
      if (this.customPivot == null && this.pivotProxyTarget != null) leaks.push('pivot proxy without a custom pivot');
      if (state.inEditor == false && state.action != null) leaks.push('exclusive action "' + state.action + '" outside the level editor');
      if (state.inEditor == false && this.hoverPreviewObject != null) leaks.push('hover preview outside the level editor');
      if (state.inEditor && state.playing && this.isPlaytesting !== true) leaks.push('playtest running without the editor playtest flag');
      var policy = this.getOrbitPolicy(state);
      if (this.controlsOrbit.enablePan !== policy.interaction) leaks.push('orbit interaction out of step with the active tool');
      if ((this.controlsOrbit.mouseButtons.LEFT != null) !== policy.left) leaks.push('orbit left button out of step with the active tool');
      if ((this.controlsOrbit.mouseButtons.RIGHT != null) !== policy.right) leaks.push('orbit right button out of step with the active tool');
      if (leaks.length > 0) console.warn('[LevelEditor] leaked state cleared' + (reason ? ' at ' + reason : '') + ': ' + leaks.join('; '));
    }
    catch (error) {
      console.warn('[LevelEditor] state invariant check failed', error);
    }
  }

  // "Reset Editor State": every editor tool, mode and toggle back to how entering a level leaves them, the level and its history untouched
  // force: the exit path resets regardless of the paused/popup guard, which only gates the user-invoked command
  resetEditorState(force = false) {
    if (force == false && (this.isEditorPaused() == false || this.isEditorPopupOpen())) return false;
    if (this.isMultiselectTransform() && this.exclusiveAction.purpose !== 'chain') this.confirmMultiselectTransform(); // Its blocks keep their edits
    else this.cancelAction(); // Fast/thin/draw build, chain, cut-out or the block-type picker, whichever holds the slot
    this.clearFlipChord();
    this.clearKeys(); // Also stops free nudges and held camera keys
    this.disableDragMove();
    if (this.forceBuildEnabled) this.toggleForceBuild();
    if (this.hoverPreviewEnabled) this.toggleHoverPreview();
    this.clearHoverPreview();
    this.setArrowMode3d(false);
    this.puttyArrowPoint = 'B';
    this.controlsPutty.setKeyboardPoint(this.controlsPutty.pointB); // Matches puttyArrowPoint
    this.controlsPutty.axis = 'X';
    this.controlsPutty.updateHelper(); // Its colour follows the axis
    this.setSnapMode('normal');
    this.cameraUnlocked = false; // Already cleared when the playtest ended, cleared again in case it never ran
    this.blockScaleMode = 'free';
    this.setOrbitLeftEnabled(true);
    this.setOrbitRightEnabled(true);
    this.setOrbitInteractionEnabled(true);
    app.level.deselectLevel();
    this.detachControls();
    this.clearCustomPivot();
    this.clearDuplicateOffset();
    app.selectedObject = null;
    this.setCurrentZ(0);
    this.selectedObjectType = 'cube';
    this.setMode('translate');

    // Editor-only visibility toggles go back to what their settings say
    var settings = app.storage.readSettings();
    app.level.showHelpers(settings.invalidatingSettings.hitboxes === true);
    app.level.showTeleportLines();
    app.level.resetPlayerRoute();

    // The page mirrors the tool, block type and current Z in its own fields, so let its listeners follow
    window.dispatchEvent(new CustomEvent('setTransformMode', { detail: 'translate' }));
    window.dispatchEvent(new CustomEvent('selectObjectType', { detail: { type: 'cube', checkNull: false, saveHistory: false } }));
    window.dispatchEvent(new CustomEvent('setSelectedObject'));
    this.updateRender();
    return true;
  }

  // "A" (held) shows the block-type picker: hovering live-previews a type, releasing commits it with one history entry.
  enterSelectBlockTypeMode() {
    if (this.canPerformEditorAction() == false) return;

    var action = this.startExclusiveAction('select-block-type', {
      confirm: () => this.exitSelectBlockTypeMode(),
      cancel: () => this.cancelSelectBlockTypeMode()
    });
    action.originalType = this.selectedObjectType;
    action.hoveredType = null;
  }

  // Live-previews `type` on the selected object without touching levelHistory; no-op if unchanged.
  hoverBlockType(type) {
    if (this.exclusiveAction?.name !== 'select-block-type') return;
    if (this.exclusiveAction.hoveredType === type) return;
    this.exclusiveAction.hoveredType = type;
    window.dispatchEvent(new CustomEvent('selectObjectType', { detail: { type, checkNull: true, saveHistory: false } }));
  }

  // Reverts the live preview to the type active before the submode was armed.
  clearHoveredBlockType() {
    if (this.exclusiveAction?.name !== 'select-block-type') return;
    this.hoverBlockType(this.exclusiveAction.originalType);
  }

  // "A" released: commit the currently-previewed type with one history entry, only if it differs from the original.
  exitSelectBlockTypeMode() {
    if (this.exclusiveAction?.name !== 'select-block-type') return;
    var action = this.exclusiveAction;
    if (action.hoveredType != null && action.hoveredType !== action.originalType) {
      app.levelHistory.save('Changed object to ' + action.hoveredType);
    }
    this.endExclusiveAction();
  }

  // "V" cancel: revert the live preview to the original type and end the submode without saving history.
  cancelSelectBlockTypeMode() {
    if (this.exclusiveAction?.name !== 'select-block-type') return;
    this.hoverBlockType(this.exclusiveAction.originalType);
    this.endExclusiveAction();
  }

  // Adds or removes an object's physics body from the live Matter world (only z==0 collides, static intangible blocks never do)
  updateObjectPhysicsState(target) {
    // Layered 3D physics decides membership for the whole level at once
    if (app.physicsLayers.isLayered()) {
      app.physicsLayers.sync(true);
      return;
    }
    if (app.physicsLayers.isInWorld(target)) {
      target.body.collisionFilter.mask = target.isIntangible ? 0 : -1;
      if (!Composite.get(app.engine.world, target.body.id, 'body')) {
        World.add(app.engine.world, target.body);
        app.level.helpers.add(target.helper);
        target.helper.updateMatrixWorld();
      }
    }
    else {
      target.body.collisionFilter.mask = 0; // Disable physics
      if (Composite.get(app.engine.world, target.body.id, 'body')) {
        World.remove(app.engine.world, target.body);
        target.helper.removeFromParent();
      }
    }
  }

  // Intangible property: sets it and adds or removes the body from the world right away (history is saved by the caller)
  setObjectIntangible(object, value) {
    object.setIntangible(value);
    this.updateObjectPhysicsState(object);
  }
}

export { LevelEditor };