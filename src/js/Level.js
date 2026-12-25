import { BufferAttribute, BufferGeometry, Group, Line, LineBasicMaterial, Matrix4 } from 'three';
import { Common, Composite, Constraint, World } from 'matter-js';
import { EntityFactory } from './entities/EntityFactory.js';
import { themes } from '../js/Data.js';
import { convertLevel } from './LevelCompatibility.js';
import { sanitizeLevelHtml } from './SafeHtml.js';
import { Multiselection } from './Multiselection.js';
import { getDefaultLayers, layersFromJSON, layersToJSON } from './EditorLayers.js';

// Level file children with groups replaced by their blocks in order, `tree` (if given) gets the groups as nested arrays of block indices
function flattenLevelChildren(children, tree = null) {
  var blocks = [];
  var visit = (list, members) => list.forEach(child => {
    if (child.class === 'group') {
      var group = [];
      visit(child.children || [], group);
      if (group.length > 0) {
        if (child.boxRotation) group.boxRotation = child.boxRotation; // Travels on the entry itself, files without one load as 0
        members.push(group);
      }
    }
    else {
      members.push(blocks.length);
      blocks.push(child);
    }
  });
  var top = [];
  visit(children, top);
  if (tree != null) top.forEach(member => { if (Array.isArray(member)) tree.push(member); });
  return blocks;
}

// Passes every number a reset can rewrite on a body and its parts to visit(), in a fixed order
function visitBodyState(body, visit) {
  visit(body.positionPrev.x); visit(body.positionPrev.y); visit(body.anglePrev);
  visit(body.velocity.x); visit(body.velocity.y); visit(body.speed);
  visit(body.angularVelocity); visit(body.angularSpeed); visit(body.circleRadius);
  for (var i = 0; i < body.parts.length; i++) {
    var part = body.parts[i];
    visit(part.position.x); visit(part.position.y); visit(part.angle);
    visit(part.area); visit(part.mass); visit(part.inverseMass); visit(part.density); visit(part.inertia); visit(part.inverseInertia);
    visit(part.bounds.min.x); visit(part.bounds.min.y); visit(part.bounds.max.x); visit(part.bounds.max.y);
    for (var j = 0; j < part.vertices.length; j++) { visit(part.vertices[j].x); visit(part.vertices[j].y); }
    for (var k = 0; k < part.axes.length; k++) { visit(part.axes[k].x); visit(part.axes[k].y); }
  }
}

// Every number a reset can rewrite on a body and its parts, to tell whether a reset changed anything
function getBodyState(body) {
  var state = [];
  visitBodyState(body, value => state.push(value));
  return state;
}

const _matrix = new Matrix4();

// Player route: points the line holds before it is halved, about 9 minutes of ticks
const PLAYER_ROUTE_CAPACITY = 32768;

// Moves a child out of or into a Three parent without its array splices, events included
function detachChild(parent, child) {
  child.parent = null;
  child.dispatchEvent({ type: 'removed' });
  parent.dispatchEvent({ type: 'childremoved', child: child });
}

function attachChild(parent, child) {
  if (child.parent != null) child.removeFromParent();
  child.parent = parent;
  child.dispatchEvent({ type: 'added' });
  parent.dispatchEvent({ type: 'childadded', child: child });
}
const hashFloat = new Float64Array(1);
const hashWords = new Uint32Array(hashFloat.buffer);
var hashA = 0, hashB = 0;

function hashValue(value) {
  hashFloat[0] = +value;
  hashA = Math.imul(Math.imul(hashA ^ hashWords[0], 16777619) ^ hashWords[1], 16777619);
  hashB = Math.imul(Math.imul(hashB ^ hashWords[1], 2246822519) ^ hashWords[0], 3266489917);
}

// Hash of everything physics reads from a body (its reset state can be passed in), signed zeros included, to tell whether it's still exactly as built
function getBodyHash(body, state = null) {
  hashA = 0x811c9dc5;
  hashB = 0x9e3779b9;
  if (state != null) state.forEach(hashValue);
  else visitBodyState(body, hashValue);
  var filter = body.collisionFilter;
  [body.isStatic, body.isSleeping, body.sleepCounter, body.motion, body.friction, body.frictionStatic, body.frictionAir, body.restitution, body.slop, body.timeScale, body.deltaTime, filter.category, filter.mask, filter.group].forEach(hashValue);
  for (var i = 0; i < body.parts.length; i++) {
    var part = body.parts[i];
    hashValue(part.isSensor); hashValue(part.isStatic); hashValue(part.friction); hashValue(part.restitution);
  }
  return (hashA >>> 0) * 4294967296 + (hashB >>> 0);
}

// Writes a getBodyState() array back into the body
function setBodyState(body, state) {
  var k = 0;
  body.positionPrev.x = state[k++]; body.positionPrev.y = state[k++]; body.anglePrev = state[k++];
  body.velocity.x = state[k++]; body.velocity.y = state[k++]; body.speed = state[k++];
  body.angularVelocity = state[k++]; body.angularSpeed = state[k++]; body.circleRadius = state[k++];
  for (var i = 0; i < body.parts.length; i++) {
    var part = body.parts[i];
    part.position.x = state[k++]; part.position.y = state[k++]; part.angle = state[k++];
    part.area = state[k++]; part.mass = state[k++]; part.inverseMass = state[k++]; part.density = state[k++]; part.inertia = state[k++]; part.inverseInertia = state[k++];
    part.bounds.min.x = state[k++]; part.bounds.min.y = state[k++]; part.bounds.max.x = state[k++]; part.bounds.max.y = state[k++];
    for (var j = 0; j < part.vertices.length; j++) { part.vertices[j].x = state[k++]; part.vertices[j].y = state[k++]; }
    for (var m = 0; m < part.axes.length; m++) { part.axes[m].x = state[k++]; part.axes[m].y = state[k++]; }
  }
}

function isSameBodyState(a, b) {
  if (a.length !== b.length) return false;
  for (var i = 0; i < a.length; i++) {
    if (!Object.is(a[i], b[i])) return false; // Signed zeros count as different, to stay exact
  }
  return true;
}

class Level extends Group {
  constructor() {
    super();
    this.name = this.defaultName = 'My Level';
    this.theme = this.defaultTheme = 'classic';
    this.defaultBlockColor = null;
    this.entityFactory = new EntityFactory();
    this.publishedFileId = null; // Reserved for Steam itemIds
    this.zoom = undefined;
    this.disableManualCheckpointRespawn = false;
    this.levelUIText = '';
    this.author = ''; // Overrides the level pack's author when set
    this.physics3d = '2d'; // "3D Physics" mode, see PhysicsLayers
    this.gravity = 1; // Gravity strength multiplier, see setGravity
    this.isLevel = true;
    this.helpers = new Group(); // Hitbox helpers of z=0 blocks, added to the scene next to the level
    this.helpers.visible = false;
    this.teleportLines = new Group(); // Teleport block visualizer lines, added to the scene next to the level
    this.teleportLines.visible = false;
    this.teleportLinesOverride = null; // Editor "ttv" visibility override, null follows the setting
    this.playerRoute = new Group(); // Player route visualizer line, added to the scene next to the level
    this.playerRoute.visible = false;
    this.playerRouteEnabled = false; // Editor "tpr" toggle, the only thing the route's visibility follows
    this.playerRouteLine = null; // Built on the first tick it's needed, freed when the route goes off
    this.playerRoutePoints = 0; // Points recorded into the line's geometry
    this.playerRouteStale = false; // A reset happened, the drawn route belongs to the attempt before it
    this.playerRouteCheckpoints = new Map(); // Checkpoint position -> point count when it was first touched, the route is cut back to it on a respawn
    this.playerRouteStride = 1; // Ticks per recorded point, doubled each time a full route is halved
    this.playerRouteTick = 0;
    this.dynamicObjects = []; // Children that can move (or have no body), always reset and updated
    this.dynamicObjectsDirty = true;
    this.modifiedObjects = new Set(); // Static objects changed during play, the only statics a minimal reset touches
    this.driftingObjects = new Set(); // Static objects a non-deterministic reset still changes (see resetLevel)
    this.resetMode = null; // Deterministic setting of the last reset
    this.needsFullReset = true; // Next reset touches every child (level loaded or edited)
    this.staticVersion = 0; // Bumped whenever static objects are added, removed, moved or edited
    this.groups = []; // Outermost stored groups (Ctrl+G), editor-only: gameplay loads their blocks flat
    this.editorLayers = getDefaultLayers(); // Editor-only z range layers (Manage Layers), see EditorLayers.js; not "layers", which Object3D uses for camera masks
    this.addEventListener('childadded', e => this.onChildAdded(e.child));
    this.addEventListener('childremoved', e => this.onChildRemoved(e.child));
  }

  // Static at its origin, so it only moves if gameplay changes it (and marks it modified)
  isStaticChild(child) {
    if (child.body == null) return false;
    return (child.isStaticOrigin != null ? child.isStaticOrigin : child.body.isStatic) === true;
  }

  onChildAdded(child) {
    if (this.isStaticChild(child)) this.invalidateStatics();
    else if (this.dynamicObjectsDirty == false) this.dynamicObjects.push(child);
  }

  onChildRemoved(child) {
    if (child.parentGroup != null) this.removeFromGroup(child);
    this.modifiedObjects.delete(child);
    this.driftingObjects.delete(child);
    if (this.isStaticChild(child)) this.invalidateStatics();
    else if (this.dynamicObjectsDirty == false) {
      var index = this.dynamicObjects.indexOf(child);
      if (index >= 0) this.dynamicObjects.splice(index, 1);
    }
  }

  // Static objects changed outside of gameplay (load, editor), so rebuild lists, grids and do a full reset
  invalidateStatics() {
    this.staticVersion++;
    this.dynamicObjectsDirty = true;
    this.needsFullReset = true;
  }

  // A static object was changed by gameplay, so the next reset has to restore it
  markModified(object) {
    if (this.isResetting !== true && object.parent === this && this.isStaticChild(object)) this.modifiedObjects.add(object);
  }

  getDynamicObjects() {
    if (this.dynamicObjectsDirty == true) {
      this.dynamicObjects = this.children.filter(child => !this.isStaticChild(child));
      this.dynamicObjectsDirty = false;
    }
    return this.dynamicObjects;
  }

  // Puts every moving block's drawn matrix and hitbox helper back in step with its transform
  // (scene.matrixWorldAutoUpdate is off, and outside the play loop nothing else refreshes them)
  syncRenderMatrices() {
    var children = this.getDynamicObjects();
    for (var i = 0; i < children.length; i++) {
      children[i].updateMatrixWorld();
      children[i].updateHelper();
    }
  }

  addObject(object) {
    // Prevent multiple player objects from being added to the level
    if (object.getClass() == 'player' && object !== app.player) return

    // Update body state (-1 == active physics)
    if (app.physicsLayers.isInWorld(object)) {
      World.add(app.engine.world, object.body); // Add hitbox to world
      this.helpers.add(object.helper);
    }

    // Add to group and compute world matrix once (scene.matrixWorldAutoUpdate is off)
    this.add(object);
    object.updateMatrixWorld();
    var hitboxes = app.storage.readSettings().invalidatingSettings.hitboxes === true;
    object.helper.visible = hitboxes; // New blocks follow debug mode
    this.helpers.visible = hitboxes;
    object.updateHelper();
    if (this.teleportLines.visible && object.createLine) this.teleportLines.add(object.createLine()); // New teleport blocks follow the visualizer
  }

  removeObject(object, override = false, deselect = true) {
    // Prevent deleting the player
    if ((app.selectedObject != null && app.selectedObject.getClass() != 'player') || override == true) {
      if (object != undefined) {
        World.remove(app.engine.world, object.body);
        if (object.helper) object.helper.removeFromParent();
        if (object.removeLine) object.removeLine();
        this.remove(object);
        if (object !== app.player) this.disposeObject(object);
        if (deselect == true) this.deselectLevel();
      }
    }
  }

  // Frees GPU memory the object created itself, model geometry and materials shared between blocks are kept
  disposeObject(object) {
    var dispose = function(node) {
      if (node.geometry) node.geometry.dispose();
      if (node.material) node.material.dispose();
    };
    if (object.shapes) object.shapes.children.forEach(dispose);
    if (object.helper) object.helper.traverse(dispose);
    object.traverse(function(node) {
      if (node.userData.opacityMaterialCloned === true) node.material.dispose(); // Per-block copy made by setOpacity()
    });
    dispose(object);
  }

  clearLevel() {
    this.resetProperties();
    this.removeAllObjects();
    this.deselectLevel();
  }

  // Level properties and session state back to defaults, the part of clearLevel() that isn't objects
  resetProperties() {
    this.name = this.defaultName;
    this.theme = this.defaultTheme;
    this.defaultBlockColor = null;
    this.zoom = undefined;
    this.disableManualCheckpointRespawn = false;
    this.levelUIText = '';
    this.author = '';
    this.physics3d = '2d';
    this.setGravity(1);
    this.editorLayers = getDefaultLayers();
    if (app.levelUIText) app.levelUIText.innerHTML = '';
    app.player.removeRope();
    // Clear the session-only "Set as start position" playtest override - never persisted, cleared on exit/level-switch.
    if (app.levelEditor) {
      app.levelEditor.tempSpawnPosition = null;
      app.levelEditor.tempSpawnRotation = null;
    }
  }

  // Same as removeObject() on every child, in one pass (removing one at a time shifts whole arrays each time, quadratic on big levels)
  removeAllObjects() {
    this.clearGroups(); // At once, instead of each removal pruning them
    var children = this.children.slice();
    var bodies = new Set();
    children.forEach(child => { if (child.body) bodies.add(child.body); });
    var world = app.engine.world;
    world.bodies = world.bodies.filter(body => !bodies.has(body)); // Bodies added by anything else (mods) stay
    Composite.setModified(world, true, true, false);

    var detach = function(parent, child) {
      child.parent = null;
      child.dispatchEvent({ type: 'removed' });
      parent.dispatchEvent({ type: 'childremoved', child: child });
    };
    var helpers = this.helpers.children.slice();
    this.helpers.children.length = 0;
    helpers.forEach(helper => detach(this.helpers, helper));
    this.teleportLinesOverride = null; // A new level starts from the setting again
    this.buildTeleportLines(false); // The next load syncs them back on
    this.playerRouteEnabled = false; // A new level starts with the route off, like the editor's other own toggles
    this.syncPlayerRoute();
    this.children.length = 0;
    children.forEach(child => {
      detach(this, child);
      if (child !== app.player) this.disposeObject(child);
    });
    this.dynamicObjects = []; // Already marked for rebuilding, but would keep the old ones in memory until then
    if (app.collision) app.collision.reconcileAfterReset(); // Contacts with removed blocks, pruned now instead of at the next reset
    if (app.releaseLevelReferences) app.releaseLevelReferences();
  }

  // Attempts to link exactly one pair of blocks whose nearest ends coincide (within 1e-6, float-rounding
  // tolerance) - creates a Matter Constraint (added to app.engine.world) and returns { constraint, endIndexA,
  // endIndexB }, or null if no ends coincide. endIndexA/endIndexB is the index (0 or 1) into that block's own
  // getBlockEndCandidates().locals that was used for the link - i.e. which local end actually participated -
  // or null if that block has no real end-centres (squarish/anchor block, linked via its plain centre instead).
  // Purely transient: this is a one-time level-authoring aid (see LevelEditor.confirmChain), not a
  // persistent feature - the caller is responsible for removing the constraint once the settle simulation
  // it was created for is done, and for baking the settled result into the blocks' static positions.
  linkBlockPair(a, b) {
    // Matter's body is purely 2D (x/y/angle) - a tilted (x/y-rotated) block's local X/Y axes no longer match the
    // physics plane, so neither its end-centre math nor a 2D constraint can represent it correctly (same restriction as cut-out).
    if (a.rotation.x !== 0 || a.rotation.y !== 0 || b.rotation.x !== 0 || b.rotation.y !== 0) return null;

    // Only z==0 blocks are ever added to engine.world (see addObject/updateObjectPhysicsState) - a constraint
    // referencing a body that was never added to the world is never gravity/velocity-integrated by Engine.update,
    // so it would silently do nothing (same reason Player.addRope checks this before adding a rope joint).
    if (a.position.z !== 0 || b.position.z !== 0) return null;

    var endsA = app.util.getBlockEndCandidates(a), endsB = app.util.getBlockEndCandidates(b);
    var bestFa = -1, bestFb = -1, bestDist = 1e-6;
    for (var fa = 0; fa < endsA.points.length; fa++) {
      for (var fb = 0; fb < endsB.points.length; fb++) {
        var d = endsA.points[fa].distanceTo(endsB.points[fb]);
        if (d < bestDist) { bestDist = d; bestFa = fa; bestFb = fb; }
      }
    }
    if (bestFa === -1) return null; // no coincident ends between this pair

    // Matter rotates pointA/pointB by the body's angle DELTA since constraint creation, not its absolute angle
    // (see Constraint.solve) - so the offset must be the current WORLD end-centre relative to the body, not the
    // canonical unrotated local (which silently drops the block's own rotation at link time, if any, before settling).
    var worldA = endsA.points[bestFa], worldB = endsB.points[bestFb];
    var offsetA = { x: worldA.x - a.position.x, y: -(worldA.y - a.position.y) };
    var offsetB = { x: worldB.x - b.position.x, y: -(worldB.y - b.position.y) };

    // length is left unset so Matter derives it from the points' actual (near-zero) initial distance, same as
    // Rope.js's joints - avoids hardcoding a literal 0 target length that doesn't quite match the true (within-1e-6) initial gap.
    var constraint = Constraint.create({
      bodyA: a.body, bodyB: b.body,
      pointA: offsetA,
      pointB: offsetB,
      stiffness: 1
    });
    World.add(app.engine.world, constraint);
    return {
      constraint,
      endIndexA: endsA.locals.length > 1 ? bestFa : null,
      endIndexB: endsB.locals.length > 1 ? bestFb : null
    };
  }

  // Builds Matter constraints for every coincident-end pair found WITHIN candidates (the confirmed "P" chain
  // flow selection) - never scans the whole level. Returns { constraints, linkedEnds, linkPairs }: constraints is
  // the array of created constraints, for the caller (LevelEditor.confirmChain) to remove from the world again
  // once the one-time settle simulation they were created for finishes; linkedEnds is a Map from each
  // candidate block to a Set of its own local end indices (0 and/or 1, see getBlockEndCandidates) that
  // actually took part in a link - used by the baking step to know which of a block's ends (if any) need
  // shortening to remove the end-centre overlap at each joint (see LevelEditor.finishChainSettle); linkPairs is
  // the per-pair objA/objB/endIndexA/endIndexB detail behind linkedEnds, kept only for chain-bake debug logging.
  buildChainLinksForCandidates(candidates) {
    var constraints = [];
    var linkedEnds = new Map();
    var linkPairs = []; // per-pair objA/objB/endIndexA/endIndexB detail, kept only for chain-bake debug logging (see LevelEditor.logChainBakeDebugInfo)
    var addLinkedEnd = (obj, index) => {
      if (index == null) return;
      if (!linkedEnds.has(obj)) linkedEnds.set(obj, new Set());
      linkedEnds.get(obj).add(index);
    };

    for (var i = 0; i < candidates.length; i++) {
      for (var j = i + 1; j < candidates.length; j++) {
        var link = this.linkBlockPair(candidates[i], candidates[j]);
        if (link) {
          constraints.push(link.constraint);
          addLinkedEnd(candidates[i], link.endIndexA);
          addLinkedEnd(candidates[j], link.endIndexB);
          linkPairs.push({ objA: candidates[i].uuid, objB: candidates[j].uuid, endIndexA: link.endIndexA, endIndexB: link.endIndexB });
        }
      }
    }
    return { constraints, linkedEnds, linkPairs };
  }

  removeParticles() {
    // Particles are always dynamic, so only the dynamic list needs searching
    var particles = this.getDynamicObjects().filter(child => child.isParticle != null);
    particles.forEach(particle => this.removeObject(particle, true, false));
    var hasSelection = app.selectedObject != null || this.children.some(child => child.selected === true);
    if (particles.length > 0 && hasSelection) this.deselectLevel(); // Once, and only if something is selected
  }

  refreshLevel() {
    // Useful for updating all static objects
    var levelData = this.exportToJSON();
    this.clearLevel();
    this.importFromJSON(levelData);
  }

  refreshObject(object) {
    var group = object.parentGroup;
    object.parentGroup = null; // Its replacement takes its place in the group, so removing it mustn't prune the group
    this.removeObject(object); // Clear old object from world/engine
    var newObject = this.duplicateObject(object);
    if (group != null) {
      group.replaceMember(object, newObject);
      this.orderGroupedBlocks();
    }
    return newObject;
  }

  changeObjectType(object, type) {
    var newObject = object; // Default as self
    if (object.getClass() != 'player') {
      object.body.class = type;
      newObject = this.refreshObject(object);
    }
    return newObject;
  }

  duplicateObject(object) {
    // Prevent duplicating the player object
    if (object.getClass() == 'player') return object;

    var objectData = object.toJSON();
    var newObject = this.entityFactory.createObject(objectData.class);
    this.setObjectProperties(newObject, objectData);
    this.addObject(newObject);
    return newObject;
  }

  // ----- Stored groups: blocks and nested groups kept together in the editor and the level file -----

  // The outermost group holding an object, or null
  getOuterGroup(object) {
    var group = object.parentGroup || null;
    while (group != null && group.parentGroup != null) group = group.parentGroup;
    return group;
  }

  // Each object, or the outermost group holding it, once each in first-seen order
  getOuterMembers(objects) {
    var members = new Set();
    objects.forEach(object => members.add(this.getOuterGroup(object) || object));
    return Array.from(members);
  }

  // Makes a stored group of blocks and outermost groups, a block in another group leaves it
  createGroup(members) {
    var group = new Multiselection(true);
    members.forEach(member => {
      this.removeFromGroup(member);
      group.addMember(member);
    });
    this.groups.push(group);
    this.orderGroupedBlocks();
    return group;
  }

  // Splits a group one level: its members join the group around it, or become outermost
  ungroup(group) {
    var parent = group.parentGroup;
    group.members.slice().forEach(member => {
      group.removeMember(member);
      if (parent != null) parent.addMember(member);
      else if (member.isStoredGroup) this.groups.push(member);
    });
    this.removeFromGroup(group);
  }

  // Takes a block or group out of the group holding it, groups left empty go too and groups left with one member collapse into it
  removeFromGroup(member) {
    var parent = member.parentGroup;
    if (parent == null) {
      var index = this.groups.indexOf(member);
      if (index >= 0) this.groups.splice(index, 1);
      return;
    }
    parent.removeMember(member);
    if (parent.members.length === 0) this.removeFromGroup(parent);
    else if (parent.members.length === 1) this.collapseGroup(parent);
  }

  // A group of one member dissolves, the member takes its place
  collapseGroup(group) {
    var member = group.members[0];
    var outer = group.parentGroup;
    group.removeMember(member);
    if (outer != null) outer.replaceMember(group, member);
    else {
      var index = this.groups.indexOf(group);
      if (index >= 0 && member.isStoredGroup) this.groups[index] = member;
      else if (index >= 0) this.groups.splice(index, 1);
    }
  }

  clearGroups() {
    var clear = group => group.members.forEach(member => {
      member.parentGroup = null;
      if (member.isStoredGroup) clear(member);
    });
    this.groups.forEach(clear);
    this.groups = [];
  }

  // Copies a selection's grouping onto copies of its blocks (`copies`: block -> copy), new groups are stored
  copyGroups(selection, copies) {
    var copyMember = member => {
      if (member.isStoredGroup !== true) return copies.get(member);
      var group = new Multiselection(true);
      group.boxRotation = member.boxRotation; // A copy of a rotated group keeps its box rotation
      member.members.forEach(child => {
        var copy = copyMember(child);
        if (copy != null) group.addMember(copy);
      });
      return group;
    };
    var copy = selection.isStoredGroup ? copyMember(selection) : new Multiselection();
    if (selection.isStoredGroup !== true) selection.members.forEach(member => {
      var memberCopy = copyMember(member);
      if (memberCopy != null) copy.addMember(memberCopy);
    });
    (copy.isStoredGroup ? [copy] : copy.members.filter(member => member.isStoredGroup)).forEach(group => this.groups.push(group));
    this.orderGroupedBlocks();
    return copy;
  }

  // Level-ordered objects nested by group: an object, or { group, items } for each group directly inside `parent`, placed at its first object
  nestObjects(objects, parent = null) {
    var items = [];
    var nested = new Map();
    objects.forEach(object => {
      var member = object;
      while (member.parentGroup != parent) member = member.parentGroup;
      if (member === object) {
        items.push(object);
        return;
      }
      if (nested.has(member) == false) {
        var item = { group: member, objects: [], items: null };
        nested.set(member, item);
        items.push(item);
      }
      nested.get(member).objects.push(object);
    });
    nested.forEach(item => item.items = this.nestObjects(item.objects, item.group));
    return items;
  }

  // Puts blocks in the order the level file lists them (each group's blocks together), so the editor plays the same order as the file
  orderGroupedBlocks() {
    if (this.groups.length === 0) return;
    var isBlock = child => child.type == "Mesh" && child.isParticle == null;
    var blocks = this.children.filter(isBlock);
    var flatten = items => items.flatMap(item => Array.isArray(item.items) ? flatten(item.items) : [item]);
    var ordered = flatten(this.nestObjects(blocks));
    if (ordered.every((block, i) => block === blocks[i])) return;
    var k = 0;
    this.children = this.children.map(child => isBlock(child) ? ordered[k++] : child);
    this.setPhysicsObjects(this.children); // Bodies follow the new order
    this.invalidateStatics();
  }

  // Groups as nested arrays of indices into the level's objects as LevelHistory lists them
  getGroupTree() {
    if (this.groups.length === 0) return [];
    var indices = new Map();
    this.children.filter(object => object.type == "Mesh").forEach((object, i) => indices.set(object, i));
    var toTree = group => {
      var entry = group.members.map(member => member.isStoredGroup ? toTree(member) : indices.get(member)).filter(member => member != null);
      if (group.boxRotation) entry.boxRotation = group.boxRotation; // Same place flattenLevelChildren() puts it
      return entry;
    };
    return this.groups.map(toTree);
  }

  // Rebuilds groups from getGroupTree() or flattenLevelChildren() indices into `objects`
  setGroupTree(tree, objects) {
    this.clearGroups();
    this.addGroupTree(tree, objects);
  }

  // Adds groups from indices into `objects` (ex: a pasted saved group's blocks), keeping the level's other groups
  addGroupTree(tree, objects) {
    var build = members => {
      var group = new Multiselection(true);
      if (members.boxRotation) group.boxRotation = members.boxRotation; // Entries without one stay at 0
      members.forEach(member => {
        var child = Array.isArray(member) ? build(member) : objects[member];
        if (child == null || child === app.player) return;
        group.addMember(child);
      });
      if (group.members.length !== 1) return group.members.length > 0 ? group : null;
      var only = group.members[0]; // A group of one is just its member
      group.removeMember(only);
      return only;
    };
    (tree || []).map(build).forEach(group => { if (group?.isStoredGroup) this.groups.push(group); });
    this.orderGroupedBlocks();
  }

  // Level file data of blocks and stored groups (nested), each list in level order like exportToJSON()
  membersToJSON(members) {
    var indices = new Map();
    this.children.forEach((child, i) => indices.set(child, i));
    var first = member => member.isStoredGroup ? member.getBlocks().reduce((min, block) => Math.min(min, indices.get(block)), Infinity) : indices.get(member);
    var groupToJSON = group => {
      var data = { class: 'group', children: toJSON(group.members) };
      if (group.boxRotation) data.boxRotation = group.boxRotation; // Only a rotated group adds the key, so other files don't change
      return data;
    };
    var toJSON = list => list.map(member => [first(member), member]).sort((a, b) => a[0] - b[0])
      .map(([, member]) => member.isStoredGroup ? groupToJSON(member) : member.toJSON());
    return toJSON(members);
  }

  createNewLevel() {
    // Reset player properties
    app.player.setPosition({ x: 0, y: 0, z: 0 });
    app.player.setScale({ x: 16, y: 16, z: 16 });
    app.player.setRotation(0);
    app.player.setFriction(0);

    // Prepare level with a single floor
    this.clearLevel();
    this.add(app.player); // Add player object
    var floor = this.entityFactory.createObject('cube', { x: 0, y: -64, z: 0 });
    floor.setScale({ x: 64, y: 16, z: 16 });
    floor.setStatic(true);
    this.add(floor);
  }

  deselectLevel() {
    app.selectedObject = null;
    for (var i=0; i < this.children.length; i++) {
      var child = this.children[i];
      // Untouched blocks already have their original look, so skip them (this runs on many editor clicks)
      if (child.body != null && (child.selected === true || child.hasTemporaryLook === true)) {
        child.select(false);
      }
    }
  }

  exportToJSON(includeObjects = true) {
    var levelJSON = {};
    levelJSON.name = this.name;
    levelJSON.version = app.version;
    levelJSON.properties = {
      theme: this.theme,
      defaultBlockColor: this.defaultBlockColor,
      description: this.description,
      zoom: this.zoom,
      disableManualCheckpointRespawn: this.disableManualCheckpointRespawn,
      levelUIText: this.levelUIText,
      author: this.author,
      '3dphysics': this.physics3d,
      gravity: this.gravity,
      layers: layersToJSON(this.editorLayers)
    };
    levelJSON.children = [];
    if (includeObjects == false) return levelJSON; // Level history stores objects on its own

    // Blocks in level order, stored groups nested as { class: 'group', children }
    var objects = this.children.filter(object => object.type == "Mesh" && object.isParticle == null); // Death particles aren't part of the level
    var toJSON = items => items.map(item => {
      if (Array.isArray(item.items) == false) return item.toJSON();
      var data = { class: 'group', children: toJSON(item.items) };
      if (item.group?.boxRotation) data.boxRotation = item.group.boxRotation; // Only a rotated group adds the key, so other files don't change
      return data;
    });
    levelJSON.children = toJSON(this.nestObjects(objects));

    return levelJSON;
  }

  saveLevelData() {
    this.key = app.storage.setLevelData(this.key, this.exportToJSON());
    return this.key;
  }

  // Builds stored groups too, gameplay passes children already flattened (see App.playLevel)
  importFromJSON(levelData) {
    this.importProperties(levelData);
    var tree = [];
    var children = flattenLevelChildren(levelData.children, tree);
    var objects = [];
    for (var i = 0; i < children.length; i++) {
      var object = this.createObjectFromJSON(children[i]);
      this.addObject(object);
      objects.push(object);
    }
    if (tree.length > 0) this.setGroupTree(tree, objects);
    this.syncTeleportLines();
    this.syncPlayerRoute();
  }

  importProperties(levelData) {
    var properties = convertLevel(levelData).properties; // Old level formats can reach here from mods and history
    this.name = levelData.name;
    this.theme = properties.theme || this.defaultTheme;
    this.defaultBlockColor = properties.defaultBlockColor || null;
    this.description = properties.description;
    this.zoom = properties.zoom;
    this.disableManualCheckpointRespawn = properties.disableManualCheckpointRespawn || false;
    this.levelUIText = properties.levelUIText || '';
    this.author = properties.author || '';
    this.physics3d = properties['3dphysics'] || '2d';
    this.setGravity(typeof properties.gravity === 'number' ? properties.gravity : 1); // 0 is a valid strength
    this.editorLayers = layersFromJSON(properties.layers);
    if (app.levelUIText) app.levelUIText.innerHTML = sanitizeLevelHtml(this.levelUIText); // Intentional: allows formatting HTML tags
  }

  // Scales gravity's strength, direction (gravity blocks) stays in gravity.x/y so jumps and controls are unaffected
  setGravity(value) {
    this.gravity = value;
    app.engine.world.gravity.scale = 0.001 * value; // Matter's default scale
  }

  // A level object built from its exported data, not yet added (the player is reused)
  createObjectFromJSON(objectData) {
    var settings = app.storage.readSettings();
    var object = this.entityFactory.createObject(objectData.class);
    if (objectData.class == 'player') {
      object = app.player;
      if (settings.invalidatingSettings.deterministic === true) object.restoreConstructedBody();
    }
    object.helper.visible = settings.invalidatingSettings.hitboxes;
    this.setObjectProperties(object, objectData);
    object.sourceData = objectData; // What it was built from and how, so undo can tell whether a rebuild would give the same object
    object.sourceHash = getBodyHash(object.body);
    object.sourceDeterministic = settings.invalidatingSettings.deterministic === true;
    return object;
  }

  // Whether a static block is still exactly as createObjectFromJSON() built it, so a rebuild from the same data can keep it
  isAsBuilt(object) {
    if (object.sourceData == null || object === app.player || !this.isStaticChild(object)) return false;
    if (object.visible !== true || object.hasTemporaryLook === true || object.geometryTemplate != null || this.modifiedObjects.has(object)) return false;
    if (object.sourceDeterministic !== (app.storage.readSettings().invalidatingSettings.deterministic === true)) return false;
    if (getBodyHash(object.body) === object.sourceHash) return true;
    if (object.sourceState == null) return false;
    setBodyState(object.body, object.sourceState); // Only reset drift differs, which a rebuild would undo too
    return getBodyHash(object.body) === object.sourceHash;
  }

  // New ids in the order a rebuilt body's parts would get them, since Matter picks a collision's first body by lowest id
  renewBodyIds(object) {
    object.body.parts.slice().sort((a, b) => a.id - b.id).forEach(part => part.id = Common.nextId());
  }

  // Same result as removeAllObjects() then addObject() on each object in order, but objects already in the level stay instead of being rebuilt
  setObjects(objects) {
    this.invalidateStatics(); // Before the events below, so they don't patch the moving list out of order
    this.modifiedObjects.clear(); // Every object counts as freshly added
    this.driftingObjects.clear();
    var oldChildren = this.children;
    this.setPhysicsObjects(objects, oldChildren);

    var detach = detachChild;
    var attach = attachChild;
    var objectSet = new Set(objects);
    var kept = oldChildren.filter(child => child !== app.player && objectSet.has(child));
    if (kept.length > 0) app.collision.forgetObjects(kept); // Their old contacts belong to the objects they stand in for
    this.children = objects;
    oldChildren.forEach(child => {
      if (objectSet.has(child)) return;
      detach(this, child);
      if (child !== app.player) this.disposeObject(child);
    });
    var hitboxes = app.storage.readSettings().invalidatingSettings.hitboxes === true;
    objects.forEach(object => {
      var isKept = object.parent === this;
      if (!isKept) attach(this, object);
      object.updateMatrix();
      _matrix.multiplyMatrices(this.matrixWorld, object.matrix);
      var isInPlace = isKept && object !== app.player && _matrix.elements.every((value, i) => Object.is(value, object.matrixWorld.elements[i]));
      if (!isInPlace) object.updateMatrixWorld(); // A kept block already in place has up-to-date children too
      object.helper.visible = hitboxes;
      object.updateHelper();
    });
    if (objects.length > 0) this.helpers.visible = hitboxes;
    this.syncTeleportLines();
    this.syncPlayerRoute();
    this.deselectLevel();
  }

  // Puts the bodies and hitbox helpers of the objects that collide into the world in level order, after bodies added by anything else (mods)
  setPhysicsObjects(objects, removed = []) {
    var layers = app.physicsLayers;
    layers.computeReach(objects);
    var levelBodies = new Set();
    removed.concat(objects).forEach(child => { if (child.body) levelBodies.add(child.body); });
    var world = app.engine.world;
    var bodies = world.bodies.filter(body => !levelBodies.has(body));
    var helpers = [];
    objects.forEach(object => {
      if (object.body == null) return;
      layers.updateObject(object);
      if (layers.isInWorld(object)) {
        if (layers.isLayered() && object.body.collisionFilter.mask === 0 && object.isIntangible !== true) object.body.collisionFilter.mask = -1; // Made intangible by the editor's 2D rule
        bodies.push(object.body);
        helpers.push(object.helper);
      }
    });
    world.bodies = bodies;
    Composite.setModified(world, true, true, false);

    var helperSet = new Set(helpers);
    var oldHelpers = this.helpers.children;
    this.helpers.children = helpers;
    oldHelpers.forEach(helper => { if (!helperSet.has(helper)) detachChild(this.helpers, helper); });
    helpers.forEach(helper => { if (helper.parent !== this.helpers) attachChild(this.helpers, helper); });
  }

  // Static objects changed since the last reset, then everything that moves (the player last, so its mode event wins)
  getMinimalResetObjects(isDeterministic) {
    var statics = new Set(this.modifiedObjects);
    if (!isDeterministic) this.driftingObjects.forEach(object => statics.add(object)); // Old resets still nudge these, so keep applying them
    var objects = Array.from(statics);
    var dynamics = this.getDynamicObjects();
    for (var i = 0; i < dynamics.length; i++) {
      if (dynamics[i] !== app.player) objects.push(dynamics[i]);
    }
    if (app.player.parent === this) objects.push(app.player);
    return objects;
  }

  resetLevel() {
    // Reset counter read by tools/determinism-test to split recordings into attempts
    window.__detAttempt = (window.__detAttempt == null) ? 0 : window.__detAttempt + 1;

    // Gets called every time the level starts (including checkpoints), only moving and changed objects need it once the level has been fully reset
    var isDeterministic = app.storage.readSettings().invalidatingSettings.deterministic === true;
    if (this.resetMode !== isDeterministic) this.needsFullReset = true; // Drift tracking only holds for the mode it was measured in
    var isFullReset = this.needsFullReset;
    var resetObjects = isFullReset ? this.children.slice() : this.getMinimalResetObjects(isDeterministic);
    if (isFullReset) this.driftingObjects.clear();
    this.isResetting = true; // Restoring origins isn't a gameplay change
    for (var i = 0; i < resetObjects.length; i++) {
      var child = resetObjects[i];
      var before = (!isDeterministic && this.isStaticChild(child)) ? getBodyState(child.body) : null;
      // A throw from any one child (ex: a bad resyncBodyGeometry() case) must not abort the loop -
      // every later child would silently stay un-reset (wrong position, stale velocity, etc), which is
      // far worse and harder to diagnose than one object being skipped. Log which one failed so it's
      // traceable from a single report instead of needing a repro round-trip.
      try {
        child.resetToOrigin();
        child.updateMatrixWorld();
        // Not every child has a helper (ex: Rope)
        if (child.updateHelper) child.updateHelper();

        // Non-deterministic resets re-scale static bodies, which nudges some for a while: keep resetting those until a reset changes nothing
        if (before != null) {
          if (isSameBodyState(before, getBodyState(child.body))) this.driftingObjects.delete(child);
          else {
            this.driftingObjects.add(child);
            if (child.sourceState == null && child.sourceHash === getBodyHash(child.body, before)) child.sourceState = before; // The as-built body, for undo to restore
          }
        }
      } catch (e) {
        console.error('resetLevel(): failed to reset child', child.getClass ? child.getClass() : child, e);
      }
    }
    this.isResetting = false;
    this.modifiedObjects.clear(); // Everything is back at its origin
    this.needsFullReset = false;
    this.resetMode = isDeterministic;

    // Every body is now at its final post-reset position - prune any activeSensorPairs entries that
    // no longer correspond to genuine contact (see Collision.reconcileAfterReset for why this is
    // needed: a deterministic-mode reset can teleport a body away from a sensor it was touching,
    // without Matter ever getting the chance to fire a real collisionEnd for that pair).
    app.collision.reconcileAfterReset();

    // A jump made just before this reset still launches the player, so don't also hand out a fresh one
    if (app.player.jumpPending !== true) app.player.jumpReady = true;
  }

  retryLevel(keepCheckpoint = false, respawnToTemp = true) {
    app.updateGravity();
    app.play = true;
    app.level.removeParticles();
    app.player.cancelRestart();

    // Reset impulses and collision-pair cache if deterministic mode enabled - retryLevel() is the
    // path the "R" key uses directly (PageCampaign.vue), bypassing Player.restart()/respawn() and
    // their existing resetDeterministicPhysics() call entirely. resetScene() below zeroes each body's
    // position/velocity via resetToOrigin(), but never touches positionImpulse/constraintImpulse or
    // Matter's pair cache (warm-started contact impulses), so without this, an "R" restart carries
    // that residual solver bias straight over from whatever happened before the restart.
    if (app.storage.readSettings().invalidatingSettings.deterministic === true) {
      app.player.resetDeterministicPhysics();
    }

    var jumpReady = app.player.jumpReady; // resetScene() refreshes the jump, which checkpoint respawns don't get
    app.resetScene(false); // Rendered once at the end instead, at the real spawn point
    window.dispatchEvent(new CustomEvent('closePopup'));

    // Remove checkpoint, or respawn to checkpoint
    if (keepCheckpoint == false || app.player.checkpoint == null) {
      this.playerRouteStale = true; // The last attempt's route stays drawn, the new attempt's first tick replaces it
      app.timer.reset();
      app.timer.start();
      app.player.removeCheckpoint();
      // resetScene() above reset the player to its real saved position - re-apply the level editor's
      // temp spawn override (if any) so "R" mid-playtest respects it too (see LevelEditor.applyTempSpawn).
      if (respawnToTemp && app.levelEditor) app.levelEditor.applyTempSpawn();
    }
    else {
      app.player.jumpReady = jumpReady;
      this.truncatePlayerRouteToCheckpoint(); // The failed try out of this checkpoint is cut from the route
      app.player.respawn(true);
    }

    // The one render of this reset, at the real respawn point
    app.updateRender({ delta: 0, alpha: 0 });
  }

  exitLevel() {
    app.timer.reset();
    app.player.cancelRestart(); // A pending death respawn must not fire after leaving
    app.player.removeCheckpoint();

    // Check current state
    if (app.state == 'campaign') {
      var settings = app.storage.getSettings();
      if (app.levelOrigin == 'level-picker') settings.selectedLevel = parseInt(settings.selectedLevel) + 1; // Only the campaign's own carousel tracks progress
      app.level.clearLevel(); // Clear the level's zoom (and lock) before settings re-apply the camera zoom
      app.updateSettings(settings);
      window.dispatchEvent(new CustomEvent('setPage', { detail: app.levelOrigin })); // Back to the page this run was started from
    }
    else if (app.state == 'level-editor') {
      app.updateGravity();
      app.resetScene();
      app.levelEditor.controlsOrbit.enabled = true;
      if (app.isGameplayCamera()) app.levelEditor.controlsOrbit.reset(); // A kept editor camera stays where the user left it, like pausing a run

      app.background.visible = false;
      app.levelEditor.setPlaytesting(false); // Finish screen's continue goes back to editing
    }

    // Dispatch event after exiting level
    window.dispatchEvent(new CustomEvent('exitLevel', { detail: app.state }));
  }

  setObjectProperties(object, objectData) {
    object.setPosition({ x: objectData.position.x, y: objectData.position.y, z: objectData.position.z });
    object.setScale({ x: objectData.scale.x, y: objectData.scale.y, z: objectData.scale.z });
    object.setRotation({ x: objectData.rotation.x, y: objectData.rotation.y, z: objectData.rotation.z });
    object.setStatic(objectData.isStatic);
    object.setText(objectData.text);
    object.setFriction(objectData.friction);
    object.setColors(objectData.color || app.level.entityFactory.color);
    object.setOpacity(objectData.opacity != null ? objectData.opacity : 1, true);
    if (objectData.isDeathBlock != null && object.getClass() === 'cube') object.setDeathBlock(objectData.isDeathBlock, true);
    if (objectData.isIntangible != null) object.setIntangible(objectData.isIntangible, true);
    if (objectData.resetConfig != null && object.getClass() === 'reset') object.setResetConfig(objectData.resetConfig, true);
    if (objectData.controlFriction != null && object.getClass() === 'control') object.setControlFriction(objectData.controlFriction, true);
    if (objectData.speedCap != null && object.getClass() === 'direction') object.setSpeedCap(objectData.speedCap, true);
    if (objectData.forceMultiplier != null && object.getClass() === 'direction') object.setForceMultiplier(objectData.forceMultiplier, true);
    if (objectData.gravityStrength != null && object.getClass() === 'gravity') object.setGravityStrength(objectData.gravityStrength, true);
  }

  showTip(text) {
    // Pause game
    app.play = false;
    app.timer.pause();

    // Dispatch new popup from event
    window.dispatchEvent(new CustomEvent('openPopup', {
      detail: {
        class: 'textbox',
        text: sanitizeLevelHtml(text),
        inputs: [{ type: 'button', value: 'popup.button.continue', callback: function() {
          app.resumeLevel();
        }}]
      }
    }));

    // Play tip sound
    app.assets.audio.play('tip');
  }

  showHelpers(visible = true) {
    this.traverse(function(obj) {
      if (obj.helper) obj.helper.visible = visible;
    });
    this.helpers.visible = visible; // Skips the whole group while hitboxes are off

    // Hidden helpers aren't kept in place, so reposition them and redraw now (the loop doesn't render while paused)
    this.updateHelpers();
    app.graphics.render();
  }

  // Teleport block visualizer: (re)builds the destination lines, or frees them - nothing is drawn or kept in step while it's off
  buildTeleportLines(visible) {
    this.teleportLines.visible = visible === true;
    this.teleportLines.children.slice().forEach(line => line.block.removeLine());
    if (visible !== true) return;
    this.children.forEach(child => {
      if (child.getClass && child.getClass() == 'teleport') this.teleportLines.add(child.createLine());
    });
  }

  // Whether the visualizer should be drawn right now: the setting, or the editor's own toggle while that overrides it
  shouldShowTeleportLines() {
    if (this.teleportLinesOverride != null) return this.teleportLinesOverride === true;
    return app.storage.readSettings().invalidatingSettings.teleportLines === true;
  }

  // Puts the lines in step with the current state - every state change calls this instead of setting visibility itself
  syncTeleportLines() {
    this.buildTeleportLines(this.shouldShowTeleportLines());
  }

  // Settings entry: a setting change drops the editor's own toggle, then draws now since the loop doesn't render while paused
  showTeleportLines() {
    this.teleportLinesOverride = null;
    this.syncTeleportLines();
    app.graphics.render();
  }

  // Editor "ttv": visibility only, kept until the setting changes or another level loads
  toggleTeleportLines() {
    this.teleportLinesOverride = this.shouldShowTeleportLines() !== true;
    this.syncTeleportLines();
    app.graphics.render();
  }

  // Player route: builds the line while the route is on, or frees it - nothing is recorded, drawn or allocated while it's off
  buildPlayerRoute(visible) {
    this.playerRoute.visible = visible === true;
    if (visible === true) {
      if (this.playerRouteLine != null) return; // Already built, its recorded points stay
      var geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(PLAYER_ROUTE_CAPACITY * 3), 3));
      geometry.setDrawRange(0, 0);
      this.playerRouteLine = new Line(geometry, new LineBasicMaterial({ color: '#ffd700' }));
      this.playerRouteLine.frustumCulled = false; // World-space geometry, so its own bounds mean nothing to the camera
      this.playerRoute.add(this.playerRouteLine);
      return;
    }
    if (this.playerRouteLine == null) return;
    this.playerRouteLine.removeFromParent();
    this.playerRouteLine.geometry.dispose();
    this.playerRouteLine.material.dispose();
    this.playerRouteLine = null;
    this.clearPlayerRoute();
  }

  // Whether the route should be drawn right now: its own toggle, which is all that turns it on
  shouldShowPlayerRoute() {
    return this.playerRouteEnabled === true;
  }

  // Puts the route in step with the current state - every state change calls this instead of setting visibility itself
  syncPlayerRoute() {
    this.buildPlayerRoute(this.shouldShowPlayerRoute());
  }

  // Editor "tpr": starts a fresh route, kept until it's toggled off, the editor state is reset or another level loads
  togglePlayerRoute() {
    this.playerRouteEnabled = this.shouldShowPlayerRoute() !== true;
    this.clearPlayerRoute();
    this.syncPlayerRoute();
    app.graphics.render();
  }

  // Reset Editor State: the route has no setting of its own, so off is where it goes back to
  resetPlayerRoute() {
    this.playerRouteEnabled = false;
    this.syncPlayerRoute();
  }

  // Drops every recorded point, the line itself stays while the route is on
  clearPlayerRoute() {
    this.playerRouteStale = false;
    this.playerRouteCheckpoints.clear();
    this.playerRoutePoints = 0;
    this.playerRouteStride = 1;
    this.playerRouteTick = 0;
    if (this.playerRouteLine != null) this.playerRouteLine.geometry.setDrawRange(0, 0);
  }

  // A checkpoint is identified by where it put the player, the same values Player.saveCheckpoint keeps
  getPlayerRouteCheckpointKey(position) {
    return position == null ? null : position.x + ',' + position.y + ',' + position.z;
  }

  // Every checkpoint touch comes through here, only the first one for a given checkpoint sets the route's cut point
  markPlayerRouteCheckpoint(position) {
    if (this.playerRouteLine == null) return;
    var key = this.getPlayerRouteCheckpointKey(position);
    if (key == null || this.playerRouteCheckpoints.has(key)) return;
    this.playerRouteCheckpoints.set(key, this.playerRoutePoints);
  }

  // Respawning drops the failed excursion: the route goes back to where this checkpoint was first touched
  truncatePlayerRouteToCheckpoint() {
    if (this.playerRouteLine == null) return;
    var index = this.playerRouteCheckpoints.get(this.getPlayerRouteCheckpointKey(app.player.checkpoint));
    if (index == null || index >= this.playerRoutePoints) return;
    this.playerRoutePoints = index;
    this.playerRouteLine.geometry.attributes.position.clearUpdateRanges(); // The points past the cut are no longer drawn
    this.playerRouteLine.geometry.setDrawRange(0, index);
  }

  // One physics tick of the player's real (not render-interpolated) position, ignored while the route is off
  recordPlayerRoutePoint() {
    if (this.playerRouteLine == null) return;
    if (this.playerRouteStale === true) this.clearPlayerRoute(); // A reset left the old route on screen, this tick is the new attempt's first
    if (this.playerRouteTick++ % this.playerRouteStride !== 0) return;
    if (this.playerRoutePoints >= PLAYER_ROUTE_CAPACITY) this.halvePlayerRoute();
    var points = this.playerRouteLine.geometry.attributes.position;
    points.setXYZ(this.playerRoutePoints, app.player.body.position.x, -app.player.body.position.y, app.player.position.z);
    this.playerRoutePoints++;
    if (points.updateRanges.length < 256) points.addUpdateRange((this.playerRoutePoints - 1) * 3, 3); // Upload just the new point, a long gap between frames falls back to the whole buffer
    else points.clearUpdateRanges();
    points.needsUpdate = true;
    this.playerRouteLine.geometry.setDrawRange(0, this.playerRoutePoints);
  }

  // A full route keeps every other point and records half as often, so a long run keeps its whole shape at lower resolution
  halvePlayerRoute() {
    var array = this.playerRouteLine.geometry.attributes.position.array;
    var kept = 0;
    for (var i = 0; i < this.playerRoutePoints; i += 2, kept++) {
      array[kept * 3] = array[i * 3];
      array[kept * 3 + 1] = array[i * 3 + 1];
      array[kept * 3 + 2] = array[i * 3 + 2];
    }
    this.playerRoutePoints = kept;
    this.playerRouteStride *= 2;
    this.playerRouteCheckpoints.forEach((index, key) => this.playerRouteCheckpoints.set(key, Math.ceil(index / 2))); // Half the points are gone, so every cut point moves with them

    this.playerRouteLine.geometry.attributes.position.clearUpdateRanges(); // The whole buffer moved
  }

  updateHelpers() {
    this.children.forEach(function(child) {
      if (child.helper) child.updateHelper();
    })
  }

  getTheme(name) {
    // Return theme object by name
    return themes[name];
  }
}

export { Level, flattenLevelChildren };