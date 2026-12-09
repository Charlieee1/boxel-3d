import { Box3, OrthographicCamera, Scene } from 'three';
import { Multiselection } from './Multiselection.js';
import { flattenLevelChildren } from './Level.js';

const THUMBNAIL_PREFIX = 'savedGroup_'; // Thumbnail key prefix, must not contain "level_"
const THUMBNAIL_SIZE = 200;
const THUMBNAIL_PADDING = 0.08; // Margin around the group, as a fraction of its framed size
const LONG_BLOCK_FACTOR = 8; // A block this many times longer than a typical one can be cut off in the thumbnail
const MAX_CUT_BLOCKS = 2; // Only a couple of long blocks are cut off, more are part of the group's shape
const SQUASH_THRESHOLD = 4; // Thumbnails keep true proportions up to this aspect ratio, then squash the long axis
const MAX_SQUASH = 8;
const AXES = ['x', 'y', 'z'];
const MAX_GROUPS = 16; // Saving more deletes the oldest

// Level editor saved groups: copied blocks (stored groups nested like level files) kept between levels, pasted from a grid of thumbnails
class SavedGroups {
  constructor() {
    this.editing = null; // The level a saved group was opened from, restored on exit
  }

  getGroups() {
    return app.storage.getSavedGroups();
  }

  getThumbnail(id) {
    return app.storage.getThumbnail(THUMBNAIL_PREFIX + id);
  }

  isEditing() {
    return this.editing != null;
  }

  // What to copy: the multiselection being transformed (a stored group copies as itself) or the selected block
  getSelectedMembers() {
    var editor = app.levelEditor;
    if (editor.isMultiselectTransform()) {
      var selection = editor.exclusiveAction.group;
      return selection.isStoredGroup ? [selection] : selection.members;
    }
    if (app.selectedObject?.isCube === true && app.selectedObject !== app.player) return [app.selectedObject];
    return [];
  }

  // Saves the selection as the first saved group
  copySelection() {
    if (app.levelEditor.isEditorPaused() == false) return;
    var members = this.getSelectedMembers();
    if (members.length === 0) return;
    var group = { id: app.storage.generateUUID(), children: this.centreBlocks(app.level.membersToJSON(members)) };
    var groups = this.getGroups();
    groups.unshift(group);
    this.setGroups(groups);
    this.saveThumbnail(group);
  }

  // Stores the list after adding to its front, the oldest groups past MAX_GROUPS (at the end) are deleted
  setGroups(groups) {
    var removed = groups.splice(MAX_GROUPS);
    app.storage.setSavedGroups(groups);
    if (removed.length > 0) app.storage.removeThumbnails(removed.map(group => THUMBNAIL_PREFIX + group.id));
  }

  // Moves block data so the group is centred on the origin, by a grid-snapped amount so pasted blocks stay on the grid
  centreBlocks(children) {
    var blocks = flattenLevelChildren(children);
    if (blocks.length === 0) return children;
    var min = { x: Infinity, y: Infinity, z: Infinity };
    var max = { x: -Infinity, y: -Infinity, z: -Infinity };
    blocks.forEach(data => AXES.forEach(axis => {
      var half = 0.5 * Math.abs(data.scale[axis]);
      min[axis] = Math.min(min[axis], data.position[axis] - half);
      max[axis] = Math.max(max[axis], data.position[axis] + half);
    }));
    AXES.forEach(axis => {
      var offset = app.mouse.snapToValue(0.5 * (min[axis] + max[axis]), app.mouse.snap);
      blocks.forEach(data => data.position[axis] -= offset);
    });
    return children;
  }

  // Front-on orthographic picture of only the group's blocks
  saveThumbnail(group) {
    var key = THUMBNAIL_PREFIX + group.id;
    var blocks = flattenLevelChildren(group.children);
    if (blocks.length === 0) return app.storage.removeThumbnails([key]);

    var scene = new Scene();
    scene.add(app.light.clone());
    var objects = blocks.map(data => {
      var object = app.level.entityFactory.createObject(data.class);
      app.level.setObjectProperties(object, data);
      scene.add(object);
      return object;
    });
    scene.updateMatrixWorld(true);

    var camera = this.getThumbnailCamera(objects.map(object => new Box3().setFromObject(object)));
    var src = app.storage.screenshot({ width: THUMBNAIL_SIZE, height: THUMBNAIL_SIZE, scene: scene, camera: camera, badge: false });
    objects.forEach(object => app.level.disposeObject(object));
    app.storage.setThumbnails([[key, src]]);
  }

  // Camera framing the blocks; very long groups squash their long axis so the short side stays readable
  getThumbnailCamera(boxes) {
    var x = this.getFramingRange(boxes, 'x');
    var y = this.getFramingRange(boxes, 'y');
    var z = this.getRange(boxes, 'z');
    var width = Math.max(x.max - x.min, 1);
    var height = Math.max(y.max - y.min, 1);
    var long = Math.max(width, height);
    var squash = Math.min(Math.max(long / Math.min(width, height) / SQUASH_THRESHOLD, 1), MAX_SQUASH);
    var frame = long * (1 + 2 * THUMBNAIL_PADDING);
    var halfWidth = 0.5 * (width >= height ? frame : frame / squash);
    var halfHeight = 0.5 * (width >= height ? frame / squash : frame);
    var depth = Math.max(z.max - z.min, 1);
    var camera = new OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 0, depth + 2);
    camera.position.set(0.5 * (x.min + x.max), 0.5 * (y.min + y.max), z.max + 1);
    camera.updateMatrixWorld();
    return camera;
  }

  // Extent of boxes on one axis, leaving out a couple of blocks far longer than the rest so they're cut off instead
  getFramingRange(boxes, axis) {
    var size = box => box.max[axis] - box.min[axis];
    var sizes = boxes.map(size).sort((a, b) => a - b);
    var limit = LONG_BLOCK_FACTOR * Math.max(sizes[Math.floor((sizes.length - 1) / 2)], 1);
    var longCount = sizes.filter(value => value > limit).length;
    var isCut = longCount > 0 && longCount <= MAX_CUT_BLOCKS && longCount < boxes.length;
    return this.getRange(isCut ? boxes.filter(box => size(box) <= limit) : boxes, axis);
  }

  getRange(boxes, axis) {
    return boxes.reduce((range, box) => ({ min: Math.min(range.min, box.min[axis]), max: Math.max(range.max, box.max[axis]) }), { min: Infinity, max: -Infinity });
  }

  // Pastes a group centred on the orbit centre at the current Z with its stored groups, then selects it for moving
  paste(id) {
    var editor = app.levelEditor;
    var group = this.getGroups().find(group => group.id === id);
    var tree = [];
    var children = group != null ? flattenLevelChildren(group.children, tree) : [];
    if (children.length === 0) return;
    if (editor.isMultiselectTransform() && editor.exclusiveAction.purpose !== 'chain') editor.confirmMultiselectTransform();
    if (editor.canPerformEditorAction() == false) return;

    var centre = editor.getOrbitCentreOnZ(editor.currentZ);
    var offset = { x: app.mouse.snapToValue(centre.x, app.mouse.snap), y: app.mouse.snapToValue(centre.y, app.mouse.snap), z: centre.z };
    editor.detachControls();
    app.level.deselectLevel();
    var blocks = children.map(data => {
      var copy = structuredClone(data);
      AXES.forEach(axis => copy.position[axis] += offset[axis]);
      var block = app.level.createObjectFromJSON(copy);
      app.level.addObject(block);
      return block;
    });
    app.level.addGroupTree(tree, blocks);
    app.levelHistory.save('Pasted group');

    var members = app.level.getOuterMembers(blocks);
    if (members.length === 1 && members[0].isStoredGroup) editor.selectMultiselection(members[0]);
    else if (blocks.length === 1) {
      app.selectedObject = blocks[0];
      blocks[0].select(true);
      editor.attachControls(blocks[0]);
      window.dispatchEvent(new CustomEvent('setSelectedObject', { detail: blocks[0] }));
    }
    else {
      var selection = new Multiselection();
      members.forEach(member => selection.addMember(member));
      editor.selectMultiselection(selection);
    }
    editor.updateRender();
  }

  pasteFirst() {
    var group = this.getGroups()[0];
    if (group != null) this.paste(group.id);
  }

  remove(id) {
    app.storage.setSavedGroups(this.getGroups().filter(group => group.id !== id));
    app.storage.removeThumbnails([THUMBNAIL_PREFIX + id]);
  }

  removeAll() {
    var keys = this.getGroups().map(group => THUMBNAIL_PREFIX + group.id);
    app.storage.setSavedGroups([]);
    app.storage.removeThumbnails(keys);
  }

  move(fromIndex, toIndex) {
    var groups = this.getGroups();
    groups.splice(toIndex, 0, groups.splice(fromIndex, 1)[0]);
    app.storage.setSavedGroups(groups);
  }

  // Opens a group in the editor as its own level, exiting the editor comes back to the current level
  startEditing(id) {
    var editor = app.levelEditor;
    var group = this.getGroups().find(group => group.id === id);
    if (group == null || this.isEditing()) return;
    if (editor.isMultiselectTransform() && editor.exclusiveAction.purpose !== 'chain') editor.confirmMultiselectTransform();
    if (editor.canPerformEditorAction() == false) return;

    this.editing = {
      id: id,
      history: app.levelHistory.history,
      historyIndex: app.levelHistory.historyIndex,
      key: app.level.key,
      savedHistoryIndex: editor.savedHistoryIndex,
      cameraPosition: app.camera.position.clone(),
      cameraQuaternion: app.camera.quaternion.clone(),
      cameraZDefault: app.camera.position.zDefault,
      orbitTarget: editor.controlsOrbit.target.clone()
    };

    // Same level properties, with the player standing on top of the group
    var levelData = app.level.exportToJSON(false);
    var player = app.player.toJSON();
    var top = flattenLevelChildren(group.children).reduce((y, data) => Math.max(y, data.position.y + 0.5 * Math.abs(data.scale.y)), 0);
    player.position = { x: 0, y: top + 0.5 * Math.abs(player.scale.y), z: 0 };
    levelData.children = [player, ...group.children];

    editor.detachControls();
    app.player.cancelRestart();
    app.player.removeCheckpoint();
    app.level.clearLevel();
    app.level.importFromJSON(levelData);
    app.level.key = null;
    app.levelHistory.clear();
    app.levelHistory.save('Edited saved group');
    editor.savedHistoryIndex = null;
    app.resetScene();
    editor.resetCameraToOrigin();
    editor.updateRender();
    window.dispatchEvent(new CustomEvent('savedGroupEditingChanged', { detail: true }));
  }

  // Writes the edited level's blocks and stored groups back to its group, re-adding the group if it was deleted meanwhile
  saveEditedGroup() {
    var blocks = app.level.children.filter(child => child.isCube === true && child !== app.player && child.isParticle == null);
    var groups = this.getGroups();
    var group = groups.find(group => group.id === this.editing.id);
    if (group == null) {
      group = { id: this.editing.id };
      groups.unshift(group);
    }
    group.children = this.centreBlocks(app.level.membersToJSON(app.level.getOuterMembers(blocks)));
    this.setGroups(groups);
    this.saveThumbnail(group);
  }

  // Left the editor some other way (ex: multiplayer), so later saves mustn't go to the group
  forgetEditing() {
    this.editing = null;
  }

  // Back to the level the group was opened from, with its undo history and camera
  stopEditing() {
    var stash = this.editing;
    if (stash == null) return;
    this.editing = null;
    var editor = app.levelEditor;
    app.player.cancelRestart();
    app.player.removeCheckpoint();
    app.levelHistory.history = stash.history;
    app.levelHistory.historyIndex = stash.historyIndex;
    app.levelHistory.load(stash.history[stash.historyIndex]);
    app.level.key = stash.key;
    editor.savedHistoryIndex = stash.savedHistoryIndex;
    app.resetScene();
    app.camera.position.copy(stash.cameraPosition);
    app.camera.position.zDefault = stash.cameraZDefault;
    app.camera.quaternion.copy(stash.cameraQuaternion);
    editor.controlsOrbit.target.copy(stash.orbitTarget);
    editor.controlsOrbit.update();
    app.camera.updateMatrixWorld();
    editor.updateRender();
    window.dispatchEvent(new CustomEvent('savedGroupEditingChanged', { detail: false }));
  }
}

export { SavedGroups };
