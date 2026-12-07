import { Bodies, Body } from 'matter-js';
import { Cube } from './Cube.js';

class Control extends Cube {
  constructor(options = {}) {
    super(options);
    this.body.class = 'control';
    this.controlFriction = 0; // "Platformer Friction" given to the player, 0 is the original control physics
    this.controlFrictionOrigin = 0;

    // Set sensor the same size as rectangle
    this.hitbox.isSensor = true;
    this.sensor = Bodies.rectangle(0, 0, options.scaleX, options.scaleY, { isSensor: true, density: 0, class: 'sensor' });
    Body.setParts(this.body, [this.hitbox, this.sensor]);

    // Update body properties
    this.setScale({ x: 16, y: 16, z: 16 });
    this.shapes.removeAllShapes();
    this.add(options.model);
  }

  setColors() {
    // Prevent setting colors
  }

  setControlFriction(value, updateOrigin = true) {
    if (updateOrigin == false) this.markModified();
    this.controlFriction = parseFloat(value) || 0;
    if (updateOrigin == true) this.setControlFrictionOrigin(this.controlFriction);
  }

  setControlFrictionOrigin(value) {
    this.controlFrictionOrigin = value;
    this.markEdited();
  }

  getControlFriction() {
    return this.controlFriction;
  }

  resetToOrigin() {
    super.resetToOrigin();
    this.setControlFriction(this.controlFrictionOrigin, false);
  }

  toJSON() {
    var json = super.toJSON();
    if (this.controlFriction !== 0) json.controlFriction = this.controlFriction; // Only when not the default
    return json;
  }
}

export { Control };
