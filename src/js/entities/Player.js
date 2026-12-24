import { DoubleSide, Mesh, MeshPhongMaterial, PlaneGeometry, SRGBColorSpace, TextureLoader, Vector2 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Body, Composite, Detector, Engine, Query, Vector } from 'matter-js';
import { Utility } from '../Utility.js';
import { Cube } from './Cube.js';
import { Rope } from '../Rope.js';

class Player extends Cube {
  constructor(options = {}) {
    super(options);
    this.body.class = 'player';

    // Update body
    this.setScale({ x: 16, y: 16, z: 16 });
    this.setStatic(false);
    this.color = '#dc265a';
    this.setColors('#dc265a');
    this.setMode('jump');
    this.setJumpMode('limited');
    this.util = new Utility();
    this.mass = 5;
    this.jumpReady = false;
    this.jumpBuffer = 0;
    this.inputBuffer = 0;
    this.addLight('#dc265a', 16000, 500, false);
    this.controls = { left: 0, right: 0, acceleration: 0.5, speed: 4 };
    // Tracks which movement keys are actually physically held, independent of this.controls - a Reset
    // block zeroes this.controls to stop momentum, but heldControls still reflects reality so a Control
    // block touched later (without ever releasing the key) can immediately resume movement
    this.heldControls = { left: 0, right: 0 };
    this.controlFriction = 0; // Set by the last Control block touched, 0 is the original control physics
    this.rope = new Rope();
    this.skin = { url: '' };

    // Add an invisible plane to player for rope raycaster mechanics
    this.plane = new Mesh(new PlaneGeometry(1000000, 1000000), new MeshPhongMaterial({ visible: false, side: DoubleSide }));
    this.add(this.plane);

    // Constructor-time physics state, restored per level in deterministic mode (see restoreConstructedBody)
    this.constructedBody = this.body.parts.map(function(part) { return this.copyPartPhysics(part); }.bind(this));
  }

  // Plain copy of a Matter part's numeric/vector physics fields
  copyPartPhysics(part) {
    var copy = {};
    for (var key in part) {
      var value = part[key];
      if (typeof value === 'number' || typeof value === 'boolean') copy[key] = value;
      else if (key === 'vertices' || key === 'axes') copy[key] = value.map(function(v) { return { x: v.x, y: v.y }; });
      else if (key === 'bounds') copy[key] = { min: { x: value.min.x, y: value.min.y }, max: { x: value.max.x, y: value.max.y } };
      else if (['position', 'positionPrev', 'velocity', 'force', 'positionImpulse', 'constraintImpulse'].indexOf(key) >= 0) copy[key] = Object.assign({}, value);
    }
    return copy;
  }

  // Deterministic mode: the player is reused across levels, so its geometry would otherwise carry the previous
  // level's scaling history (and a stale resyncBodyGeometry template) - reset it to the constructor-time state
  restoreConstructedBody() {
    this.body.parts.forEach(function(part, i) {
      var saved = this.constructedBody[i];
      for (var key in saved) {
        var value = saved[key];
        if (key === 'vertices' || key === 'axes') {
          part[key].length = value.length;
          for (var j = 0; j < value.length; j++) { part[key][j] = part[key][j] || {}; part[key][j].x = value[j].x; part[key][j].y = value[j].y; }
        }
        else if (key === 'bounds') { part.bounds.min.x = value.min.x; part.bounds.min.y = value.min.y; part.bounds.max.x = value.max.x; part.bounds.max.y = value.max.y; }
        else if (typeof value === 'object') Object.assign(part[key], value);
        else part[key] = value;
      }
    }.bind(this));
    this.position.set(0, 0, 0);
    this.rotation.set(0, 0, 0);
    this.scale.set(16, 16, 16);
    this.geometryTemplate = null;
  }

  setColors() {
    // Prevent setting colors
  }

  // Multiplayer name, stored without textEnabled (that would also write it into exported level JSON)
  setText(text) {
    if (text != null) this.text = text;
  }

  setScale(scale = {}, updateOrigin = true) {
    super.setScale(scale, updateOrigin);
  }

  update(delta, alpha) {
    // Calculate input buffer (deterministic mode does this per physics tick in updateJumpBuffer)
    var isDeterministic = (typeof app !== 'undefined' && app.storage) ? app.storage.readSettings().invalidatingSettings.deterministic === true : false;
    if (this.jumpBuffer > 0 && !isDeterministic) {
      this.jumpBuffer -= delta; // ms

      // Automatically jump if buffer is set
      if (this.jumpReady == true) {
        this.jumpBuffer = 0;
        this.jump();
      }
    }

    // Update cube properties
    super.update(delta, alpha);
  }

  // Deterministic-mode jump buffer: counted down by the fixed physics delay, fired before the tick
  updateJumpBuffer(delay) {
    if (this.jumpBuffer > 0) {
      this.jumpBuffer -= delay;
      if (this.jumpReady == true) {
        this.jumpBuffer = 0;
        this.jump();
      }
    }
  }

  // Deterministic-mode death respawn: counts physics ticks instead of a wall-clock setTimeout
  updateKillTimer() {
    if (this.killTicks > 0) {
      this.killTicks--;
      if (this.killTicks == 0) this.restart(true);
    }
  }

  // A jump is available when grounded or in unlimited jump mode (Power block)
  hasJump() {
    return this.jumpReady == true || this.jumpMode == 'unlimited';
  }

  jump() {
    // No jumping while dead, so no jump force or buffered jump carries through the respawn
    if (this.isFrozen() == true) return;

    if (this.mode == 'jump' || this.mode == 'control') {
      if (this.hasJump()) {
        this.jumpReady = false;
  
        // Define jump conditions
        var gravity = app.engine.world.gravity;
        var gravityAngle = (Math.PI / 2) - Vector.angle({ x: 0, y: 0 }, gravity);
        var velocity = this.body.velocity;
        var spinDirection = 1; // Default clockwise
        var angularVelocity = (Math.PI / 20);
        var forceScale = 0.025; // Default 0.025
        //var forceScale = 0.025 * 0.5; // Default 0.025
        var force = {
          x: -(gravity.x * forceScale * this.body.mass),
          y: -(gravity.y * forceScale * this.body.mass)
        };
  
        // Rotate velocity angle back to 0 degrees, remove y velocity, then rotate back to gravity angle
        velocity = Vector.rotate(velocity, gravityAngle);
        velocity.y = 0; // Reset vertical velocity to 0
        spinDirection = velocity.x >= 0 ? 1 : -1;
        angularVelocity *= spinDirection;
        velocity = Vector.rotate(velocity, -gravityAngle);
  
        // Disable angular velocity at slower speeds
        if (this.body.speed < this.controls.speed * 0.25) angularVelocity = 0;
  
        // Use engine to modulate object
        Body.setVelocity(this.body, velocity);
        Body.setAngularVelocity(this.body, angularVelocity);
        Body.applyForce(this.body, this.body.position, force);
        this.jumpPending = true; // Force is applied on the next engine tick, and survives a reset in between

        // Play jump sound
        app.assets.audio.play('pop2');
      }
      else {
        // Add jump buffer (ms)
        this.jumpBuffer = this.inputBuffer;
      }
    }
  }

  setControls(name, value) {
    this.controls[name] = value;
    this.heldControls[name] = value;
  }

  // Restores this.controls from the physically-held keys, without waiting for another keydown/keyup -
  // used when re-entering control mode (ex: a Control block) after a Reset block zeroed this.controls
  syncControlsFromHeld() {
    this.controls.left = this.heldControls.left;
    this.controls.right = this.heldControls.right;
  }

  setInputBuffer(value) {
    this.inputBuffer = value;
  }

  updateControls() {
    if (this.mode == 'control') {
      // Original credit: https://github.com/Charlieee1/
      var gravity = app.engine.world.gravity;
      if (this.controlFriction !== 0) this.applyControlFriction(gravity); // Level files may hold values outside the editor slider's range
      var direction = (this.controls.left + this.controls.right); // -1, 0, 1
      var force = { x: gravity.y * direction, y: -gravity.x * direction };
      var velocity = this.body.velocity;
      var speed = Vector.dot(velocity, force);
      var speedMax = 4;
      var speedNext = speed + this.controls.acceleration; // Ex: 0.5 to 4.5
      var speedClamped = Math.max(speed, Math.min(speedNext, speedMax));
      var acceleration = speedClamped - speed; // Ex: 0.5 (or 0 at max speed)

      // Update velocity using new force
      velocity.x += force.x * acceleration;
      velocity.y += force.y * acceleration;
      Body.setVelocity(this.body, velocity);
    }
  }

  // Control block "Platformer Friction": slows sideways movement by friction * acceleration unless the player holds toward it, stopping at 0
  applyControlFriction(gravity) {
    var right = { x: gravity.y, y: -gravity.x }; // Same sideways axis as updateControls
    var velocity = this.body.velocity;
    var speed = Vector.dot(velocity, right);
    if (speed == 0) return;
    var moveDirection = speed > 0 ? 1 : -1;
    var isHoldingToward = moveDirection > 0 ? this.controls.right != 0 : this.controls.left != 0;
    var isHoldingOpposite = moveDirection > 0 ? this.controls.left != 0 : this.controls.right != 0;
    if (isHoldingToward && !isHoldingOpposite) return;
    var speedNext = speed - moveDirection * this.controlFriction * this.controls.acceleration;
    if (speedNext * moveDirection < 0) speedNext = 0; // Never reverses the movement
    velocity.x += right.x * (speedNext - speed);
    velocity.y += right.y * (speedNext - speed);
    Body.setVelocity(this.body, velocity);
  }

  addRope(mouse) {
    // Add constraint
    if (this.mode == 'grapple' && this.isFrozen() == false){
      var spacing = 4; // Smaller = more precise
      var length = 400; // How far to check for objects beyond p2

      // Anchor from the true physics position in deterministic mode - this.position is a
      // render-interpolated value (see Cube.update's alpha blend) that can offset the rope's anchor
      // by a wall-clock-timing-dependent amount; non-deterministic mode keeps the original
      // (interpolated) source so existing runs/records made against that behavior stay comparable.
      var isDeterministic = (typeof app !== 'undefined' && app.storage) ? app.storage.readSettings().invalidatingSettings.deterministic === true : false;
      var originX = isDeterministic ? this.body.position.x : this.position.x;
      var originY = isDeterministic ? -this.body.position.y : this.position.y;

      var dx = mouse.x - originX;
      var dy = mouse.y - originY;
      var distance = Math.sqrt(dx * dx + dy * dy);
      var p1 = { x: originX, y: -originY };
      var p2 = {
        x: (originX + (mouse.x - originX) * length / distance),
        y: -(originY + (mouse.y - originY) * length / distance)
      };

      // Clear existing rope to prevent duplicate chains
      this.removeRope();

      for (var i = 0; i < length; i += spacing) {
        var percent = i / (length);
        var point = { 
          x: p1.x + ((p2.x - p1.x) * percent),
          y: p1.y + ((p2.y - p1.y) * percent)
        };
        var candidates = app.physicsGrid.getBodiesAt(point) || app.engine.world.bodies; // Only bodies around the point, same result as checking all of them
        var collision = Query.point(candidates, point);

        // Add rope if collision detected
        if (collision.length > 0 && collision[0].class != "player") {
          // Check if object is visible and on a plane the player collides with
          var hit = collision[0].object3D;
          var obj = (hit != null && hit.parent === app.level) ? hit : app.level.getObjectByName(collision[0].name);
          if (obj.visible == true) {
            if (app.physicsLayers.canTouch(this, obj)) {
              app.level.add(this.rope);
              this.rope.addJoints(this.body, collision[0], point); // bodyA, bodyB, point
              this.updateRope();
              break;
            }
          }
        }
      }

      // Play ice sound
      app.assets.audio.play('ice');
    }
  }

  updateForce() {
    // Apply force to body until it reaches the direction block's speed cap (default: its own max speed)
    var speedCap = this.force.speedCap != null ? this.force.speedCap : this.controls.speed;
    if (this.body.speed < speedCap) {
      Body.applyForce(this.body, this.body.position, {
        x: this.force.x,
        y: this.force.y
      });
    }
  }

  updateRope() {
    this.rope.updateJoints();
  }

  renderRope(alpha) {
    this.rope.renderJoints(alpha);
  }

  removeRope() {
    this.rope.removeJoints();
    app.level.remove(this.rope);
  }

  // The light lives in the scene (see App) so hiding the player never changes the light count, which rebuilds every material
  syncLight() {
    var light = this.light;
    if (light == null || light.parent === this) return;
    if (this.lightIntensity == null) this.lightIntensity = light.intensity;
    var isShown = true; // Dark whenever the player itself wouldn't be drawn, like before
    for (var node = this; node != null; node = node.parent) {
      if (node.visible === false || (node.parent == null && node.isScene !== true)) isShown = false;
    }
    light.intensity = isShown ? this.lightIntensity : 0;
    light.position.copy(this.position);
    light.updateMatrixWorld();
  }

  kill() {
    if (this.isFrozen() == false) {
      this.freeze(true);
      this.visible = false;
      var settings = app.storage.readSettings();
      var isDeterministic = settings.invalidatingSettings.deterministic === true;
      // Respawn in 1 second (bypasses manual respawn gate, this is automatic); deterministic mode counts 60 ticks
      if (isDeterministic) this.killTicks = 60;
      else {
        this.killTimeRemaining = 1000;
        this.resumeRestart();
      }
      var particleColor = settings.general.deathParticleColour || this.color; // Fallback to player color
      var rows = 4, cols = 4, layers = 4;
      var scale = { x: this.scale.x / cols, y: this.scale.y / rows, z: this.scale.z / layers }

      // Spawn from the true physics position in deterministic mode - this.position is a
      // render-interpolated value (see Cube.update's alpha blend) that can offset where these new
      // physics bodies spawn by a wall-clock-timing-dependent amount; non-deterministic mode keeps
      // the original (interpolated) source so existing runs/records made against that behavior stay
      // comparable.
      var originX = isDeterministic ? this.body.position.x : this.position.x;
      var originY = isDeterministic ? -this.body.position.y : this.position.y;

      for (var row = -rows / 2; row < rows / 2; row++) {
        for (var col = -cols / 2; col < cols / 2; col++) {
          var randAngle = this.util.randomNumber(0, 360 * (Math.PI / 180));
          var particleData = {
            color: particleColor,
            position: {
              x: originX + (col * scale.x) + (scale.x / 2),
              y: originY + (row * scale.y) + (scale.y / 2),
              z: app.physicsLayers.isLayered() ? this.position.z : 0 // Layered 3D physics keeps them on the player's layer
            },
            rotation: { x: 0, y: 0, z: randAngle },
            scale: { x: scale.x, y: scale.y, z: scale.z },
            isStatic: false,
            friction: 0
          };
          var particle = app.level.entityFactory.createObject('cube');
          app.level.setObjectProperties(particle, particleData);
          app.level.addObject(particle);
          particle.isParticle = true;
          particle.setColors(particleColor);
          Body.setVelocity(particle.body, this.body.velocity);
        }
      }
    }

    // Dispatch kill event
    window.dispatchEvent(new CustomEvent('playerKill', { detail: { player: this }}));

    // Play kill sound
    app.assets.audio.play('glass');
  }

  cancelRestart() {
    // Clear potential timeout/tick countdown from player kill
    clearTimeout(this.killTimeout);
    this.killTimeout = null;
    this.killTimeRemaining = 0;
    this.killTicks = 0;
  }

  // Non-deterministic death respawn is a wall-clock timeout, so it's paused/resumed with the game (ticks only count while playing)
  pauseRestart() {
    if (this.killTimeout == null) return;
    clearTimeout(this.killTimeout);
    this.killTimeout = null;
    this.killTimeRemaining = Math.max(1, this.killTimeRemaining - (Date.now() - this.killTimeoutStart));
  }

  resumeRestart() {
    if (this.killTimeout != null || !(this.killTimeRemaining > 0)) return;
    this.killTimeoutStart = Date.now();
    this.killTimeout = setTimeout(function() {
      this.killTimeout = null;
      this.killTimeRemaining = 0;
      this.restart(true);
    }.bind(this), this.killTimeRemaining);
  }

  saveCheckpoint(position) {
    if (this.checkpoint == null) this.checkpoint = {};
    this.checkpoint.x = position.x;
    this.checkpoint.y = position.y;
    this.checkpoint.z = position.z;
    app.level.markPlayerRouteCheckpoint(this.checkpoint); // Player route: where to cut back to if this checkpoint is respawned at
  }

  removeCheckpoint() {
    this.checkpoint = null;
  }

  setPositionToCheckpoint() {
    if (this.checkpoint != null) {
      this.setPosition({
        x: this.position.x = this.checkpoint.x,
        y: this.position.y = this.checkpoint.y,
        z: this.position.z = this.checkpoint.z
      }, false);
    }
  }

  // Zero every body's warm-start solver bias (not just the player's) and clear the pair cache -
  // Matter's Resolver carries positionImpulse/constraintImpulse across ticks to smooth out
  // resolution (see Resolver.postSolvePosition), so leftover bias on nearby blocks would still
  // nudge them post-respawn even though Engine.clear() itself only resets contact/pair history
  resetDeterministicPhysics() {
    var bodies = Composite.allBodies(app.engine.world);
    for (var i = 0; i < bodies.length; i++) {
      var body = bodies[i];
      body.positionImpulse.x = 0;
      body.positionImpulse.y = 0;
      body.constraintImpulse.x = 0;
      body.constraintImpulse.y = 0;
      body.constraintImpulse.angle = 0;
      body.motion = 0; // Sleeping.update's biased average, not reset by resetToOrigin's setVelocity(0)
      body.sleepCounter = 0; // ticks-below-threshold counter, same as a freshly-built body starts with
      body.isSleeping = false; // a body asleep from the last run stays asleep - Engine skips gravity/integration for it entirely
    }
    Engine.clear(app.engine);

    // Engine.clear() empties the detector's own body list (Detector.clear), but Matter only
    // repopulates it inside Engine.update() when world.isModified is true (a body was added/removed) -
    // resetToOrigin() only repositions existing bodies, it never adds/removes any, so without this,
    // world.isModified stays false and detector.bodies would stay empty forever, silently disabling
    // all collision detection from this point on.
    Detector.setBodies(app.engine.detector, bodies);
  }

  respawn(override = false) {
    // Override is used when a checkpoint set
    if (this.isFrozen() == true || override == true) {
      // Deterministic mode's impulse/pair-cache reset happens in Level.retryLevel() - this is only
      // ever called from its checkpoint branch, which runs after that reset already.
      app.level.removeParticles();
      this.resetToOrigin();
      this.setPositionToCheckpoint();

      // Dispatch respawn event
      window.dispatchEvent(new CustomEvent('playerRespawn', { detail: { player: this }}));
    }
  }

  restart(isAutomatic = false) {
    // Gate manual checkpoint respawn if disabled at level - automatic death respawn (from kill()) and the death animation (frozen) bypass this
    if (isAutomatic !== true && app.level.disableManualCheckpointRespawn === true && this.isFrozen() == false) return;

    // Deterministic mode's impulse/pair-cache reset happens in Level.retryLevel() below, which this
    // always calls - a single canonical reset point for every restart path (R key, automatic
    // kill-restart, checkpoint respawn).
    app.level.retryLevel(true);

    // Dispatch restart event
    window.dispatchEvent(new CustomEvent('playerRestart', { detail: { player: this }}));
  }

  finish() {
    if (app.play == true) {
      // Set time values
      var levelKey = app.level.publishedFileId || app.level.name;
      var time = app.timer.toString();
      var hasNewScore = app.storage.saveScore(levelKey, time);
  
      // Rerender timer
      app.timer.render(time);
  
      // Show new record text
      app.play = false;
  
      // Dispatch finished event
      window.dispatchEvent(new CustomEvent('levelFinish', { detail: { time: time, level: levelKey }}));

      // Add verified badge for speedrunners
      if (app.isVerified()) {
        time = '<span class="material-symbols-rounded">verified</span><br>' + time;
      }
  
      // Dispatch new popup from event
      window.dispatchEvent(new CustomEvent('openPopup', {
        detail: {
          class: 'finish',
          title: time,
          text: 'popup.text.seconds',
          description: hasNewScore ? 'popup.description.new_record' : null,
          inputs: [
            { value: 'popup.button.retry', type: 'button', class: 'retry', shortcut: 'retry', callback: function() { app.level.retryLevel(); window.dispatchEvent(new CustomEvent('closePopup')); }},
            { value: 'popup.button.continue', type: 'button', shortcut: 'menuConfirm', callback: function() { app.level.exitLevel(); window.dispatchEvent(new CustomEvent('closePopup')); }}
          ]
        }
      }));

      // Play success sound
      app.assets.audio.play('clap');
      app.assets.audio.play('success');
    }
  }

  shrink() {
    this.setScale({ 
      x: this.scale.x / 2, 
      y: this.scale.y / 2, 
      z: this.scale.z / 2 
    }, false);
  }

  grow() {
    this.setScale({ 
      x: this.scale.x * 2, 
      y: this.scale.y * 2, 
      z: this.scale.z * 2 
    }, false);
  }

  renderSpeed() {
    var speed = this.body.speed;
    var maxSpeed = 10;
    var newSpeed = 0;
    var width = newSpeed + '%;';

    // Clamp speed and update style attribute
    if (speed > maxSpeed) speed = maxSpeed;
    newSpeed = (speed / maxSpeed) * 100;
    width = 'width: calc(' + newSpeed + '% - 8px)';
    if (app.document.getElementById('speed')) {
      app.document.getElementById('speed').setAttribute('style', width);
    }
  }

  setSkin(skin = {}) {
    // Add texture
    this.addTexture(skin);
  }

  reset(config = {}) {
    // Matches old pre-config reset() behavior: only size, player mode, force, jump mode
    var resetConfig = {
      resetSize: true,
      resetPlayerMode: true,
      resetForce: true,
      resetRotation: false,
      resetVelocity: false,
      resetAngularVelocity: false,
      resetPlayerCheckpoint: false,
      resetInfiniteJumpMode: true,
      resetGravity: true,
      resetCameraRotationAnimation: false,
      ...config
    };
    if (resetConfig.resetGravity) app.updateGravity();
    if (resetConfig.resetCameraRotationAnimation) app.resetCameraRotation();
    if (resetConfig.resetForce) this.setForceDirection(this.forceOrigin, false);
    if (resetConfig.resetSize) this.setScale({ x: this.scaleOrigin.x, y: this.scaleOrigin.y, z: this.scaleOrigin.z }, false);
    if (resetConfig.resetPlayerMode) this.setMode(this.modeOrigin, false);
    if (resetConfig.resetInfiniteJumpMode) this.setJumpMode(this.jumpModeOrigin, false);
    if (resetConfig.resetRotation) this.setRotation(this.rotationOrigin, false);
    if (resetConfig.resetVelocity) Body.setVelocity(this.body, { x: 0, y: 0 });
    if (resetConfig.resetAngularVelocity) Body.setAngularVelocity(this.body, 0);
    if (resetConfig.resetPlayerCheckpoint) this.removeCheckpoint();
    this.controls.left = this.controls.right = 0;
    this.jumpBuffer = 0;

    // Play teleport audio
    app.assets.audio.play('teleport');
  }

  addTexture(skin, onLoad) {
    // Check if skin URL exists
    if (skin.url) {
      // Load texture using url
      var loader = new TextureLoader();
      loader.load(skin.url, 
        function(texture){
          texture.colorSpace = SRGBColorSpace;
          this.remove(this.skin); // Reset skin
          this.shapes.visible = false;
          var geometry = new RoundedBoxGeometry(1, 1, 1, 1, 0.1); // width, height, depth, segments, radius
          var material = new MeshPhongMaterial({ map: texture, transparent: true, opacity: 1 });
          this.shapes.setOpacities(0);
          this.skin = new Mesh(geometry, material);
          this.skin.url = skin.url;
          this.add(this.skin);
          this.updateMatrixWorld(); // Compute world matrix for new skin child
          if (onLoad) onLoad();
        }.bind(this),
        undefined,
        function(err) {
          console.error( 'An error happened: ', err );
        }.bind(this)
      );
    }
  }
}

const _vector = new Vector2();

export { Player };