import { Detector, Events } from 'matter-js';

// Level "3D Physics" modes: one Matter world, bodies only collide when their z ranges overlap (one plane each for multi-layer, their depth for intersecting)

const canCollideFlat = Detector.canCollide;

// Matter's own filter check, plus overlapping z ranges (bodies without one, like rope joints, skip that part)
function canCollideLayered(filterA, filterB) {
  if (filterA.zMin !== undefined && filterB.zMin !== undefined && (filterA.zMin > filterB.zMax || filterB.zMin > filterA.zMax)) return false;
  return canCollideFlat(filterA, filterB);
}

class PhysicsLayers {
  constructor(engine) {
    this.engine = engine;
    this.builtMode = '2d'; // Mode the world was last built for
    this.builtVersion = -1; // Level staticVersion the world was last built from
    this.centers = new Set(); // Every z a moving object can be at
    this.pad = 0; // How far a moving object's depth reaches past those (intersecting only)
    Events.on(engine, 'beforeUpdate', () => this.sync()); // Registered before PhysicsGrid's, which reads the world this builds
  }

  // The level's mode as physics runs it, True 3D isn't implemented yet so it runs as 2D
  getMode() {
    var mode = app.level.physics3d;
    return (mode === 'multi-layer' || mode === 'intersecting multi-layer') ? mode : '2d';
  }

  isLayered() {
    return this.getMode() !== '2d';
  }

  isIntersecting() {
    return this.getMode() === 'intersecting multi-layer';
  }

  // Z range a body collides across at a given z and depth
  getRange(object, z = object.position.z, depth = object.scale.z) {
    var half = this.isIntersecting() ? Math.abs(depth) / 2 : 0;
    return [z - half, z + half];
  }

  // Keeps the body's collision range in step with its z and depth (called on every move and resize)
  updateObject(object) {
    if (object.body == null || !this.isLayered()) return;
    var range = this.getRange(object);
    var filter = object.body.collisionFilter;
    filter.zMin = range[0];
    filter.zMax = range[1];
  }

  // Whether two bodies in the world can collide by depth, 2D only has the z = 0 plane
  canTouch(object, other) {
    if (!this.isLayered()) return other.position.z == 0;
    var a = object.body.collisionFilter, b = other.body.collisionFilter;
    return !(a.zMin > b.zMax || b.zMin > a.zMax);
  }

  // Whether an object's body belongs in the world: moving ones always, static ones only where something moving can reach
  isInWorld(object) {
    if (object.isIntangible === true && object.body.isStatic === true) return false; // Static intangible blocks get no physical hitbox
    if (!this.isLayered()) return object.position.z == 0;
    if (!app.level.isStaticChild(object)) return true;
    return this.isReached(this.getRange(object, object.positionOrigin.z, object.scaleOrigin.z));
  }

  isReached(range) {
    if (!this.isIntersecting()) return this.centers.has(range[0]);
    for (var z of this.centers) {
      if (z - this.pad <= range[1] && z + this.pad >= range[0]) return true;
    }
    return false;
  }

  // Z a teleport sends blocks to (null keeps their own), or a checkpoint respawns the player at
  getTargetZ(object) {
    if (object.getClass() == 'teleport') return object.getDestination().z;
    return object.positionOrigin.z;
  }

  // Every z moving objects can reach, starting from each one and following the teleports and checkpoints they can touch
  computeReach(objects) {
    var centers = this.centers = new Set();
    this.pad = 0;
    if (!this.isLayered()) return;
    var level = app.level;
    var queue = [];
    var add = function(z) {
      if (z != null && !isNaN(z) && !centers.has(z)) {
        centers.add(z);
        queue.push(z);
      }
    };
    var depth = 0, grows = 0;
    var targets = []; // Static teleports and checkpoints, reached once something moving overlaps them
    objects.forEach(object => {
      if (object.isCube !== true) return;
      var type = object.getClass();
      var isMoving = !level.isStaticChild(object);
      if (isMoving) {
        add(object.positionOrigin.z);
        add(object.position.z); // A paused run may have moved it already
        depth = Math.max(depth, Math.abs(object.scaleOrigin.z), Math.abs(object.scale.z));
      }
      if (type == 'resize') depth = Math.max(depth, Math.abs(object.scaleOrigin.z));
      if (type == 'grow') grows++;
      if (type == 'teleport' || type == 'checkpoint') {
        if (isMoving) add(this.getTargetZ(object)); // Moves around, so counted as always reachable
        else targets.push(object);
      }
    });
    var tempSpawn = app.levelEditor ? app.levelEditor.tempSpawnPosition : null;
    if (tempSpawn != null) add(tempSpawn.z);
    if (this.isIntersecting()) this.pad = depth / 2 * Math.pow(2, grows); // Deepest a moving object can get, grow blocks double the player

    while (queue.length > 0) {
      var z = queue.pop();
      targets = targets.filter(target => {
        var range = this.getRange(target, target.positionOrigin.z, target.scaleOrigin.z);
        if (z - this.pad > range[1] || z + this.pad < range[0]) return true;
        add(this.getTargetZ(target));
        return false;
      });
    }
  }

  // Rebuilds which bodies are in the world after the level or its mode changed, before each physics step
  sync(force = false) {
    var level = app.level;
    var mode = this.getMode();
    Detector.canCollide = mode === '2d' ? canCollideFlat : canCollideLayered;
    if (mode === '2d' && this.builtMode === '2d') return; // 2D levels keep the world addObject() built, as always
    if (force !== true && mode === this.builtMode && level.staticVersion === this.builtVersion) return;
    this.builtMode = mode;
    this.builtVersion = level.staticVersion;
    level.setPhysicsObjects(level.children);
  }
}

export { PhysicsLayers };
