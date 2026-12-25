import { Bodies, Body } from 'matter-js';
import { Cube } from './Cube.js';

const DEFAULT_SPEED_CAP = 4; // The player's own top speed (Player controls.speed), the original direction block behavior

class Direction extends Cube {
  constructor(options = {}) {
    super(options);
    this.body.class = 'direction';
    this.speedCap = DEFAULT_SPEED_CAP; // The player is only pushed while slower than this
    this.speedCapOrigin = DEFAULT_SPEED_CAP;
    this.forceMultiplier = 1; // Scales the push, negative pushes the opposite way
    this.forceMultiplierOrigin = 1;

    // Add bounce sensor
    this.sensor = Bodies.rectangle(0, 0, options.scaleX, options.scaleY, { isSensor: true, density: 0, class: 'sensor' });
    Body.setParts(this.body, [this.hitbox, this.sensor]);
    
    // Update body properties
    this.setScale({ x: 16, y: 16, z: 16 });
    this.shapes.removeAllShapes();
    this.addShapes(options);
  }

  setColors() {
    // Prevent setting colors
  }

  setSpeedCap(value, updateOrigin = true) {
    if (updateOrigin == false) this.markModified();
    var speedCap = parseFloat(value);
    this.speedCap = isNaN(speedCap) ? DEFAULT_SPEED_CAP : speedCap;
    if (updateOrigin == true) this.setSpeedCapOrigin(this.speedCap);
  }

  setSpeedCapOrigin(value) {
    this.speedCapOrigin = value;
    this.markEdited();
  }

  getSpeedCap() {
    return this.speedCap;
  }

  setForceMultiplier(value, updateOrigin = true) {
    if (updateOrigin == false) this.markModified();
    var forceMultiplier = parseFloat(value);
    this.forceMultiplier = isNaN(forceMultiplier) ? 1 : forceMultiplier;
    if (updateOrigin == true) this.setForceMultiplierOrigin(this.forceMultiplier);
  }

  setForceMultiplierOrigin(value) {
    this.forceMultiplierOrigin = value;
    this.markEdited();
  }

  getForceMultiplier() {
    return this.forceMultiplier;
  }

  resetToOrigin() {
    super.resetToOrigin();
    this.setSpeedCap(this.speedCapOrigin, false);
    this.setForceMultiplier(this.forceMultiplierOrigin, false);
  }

  toJSON() {
    var json = super.toJSON();
    if (this.speedCap !== DEFAULT_SPEED_CAP) json.speedCap = this.speedCap; // Only when not the default
    if (this.forceMultiplier !== 1) json.forceMultiplier = this.forceMultiplier;
    return json;
  }

  // The arrow extrusion points along local +X and is symmetric about it - the axis its push force follows too
  getFlipSymmetryAxis() {
    return 0;
  }

  addShapes(options) {
    var u = (options.scaleZ * 0.2); // unit size
    this.shapes.addCube({ x: 0, y: 0, z: -(u * 0.5), scaleX: 1, scaleY: 1, scaleZ: (u * 4), color: '#0287ef' }); // Blue Box
    this.shapes.addExtrusion({
      position: { x: -0.5, y: -0.5, z: (u * 1.5) },
      points: [{ x: u, y: u }, { x: u * 4, y: 0.5 }, { x: u, y: u * 4 }, { x: 0.4, y: 0.5 }],
      depth: u,
      color: '#fff'
    });
  }
}

export { Direction };