import { Bodies, Body } from 'matter-js';
import { Cube } from './Cube.js';

class Teleport extends Cube {
  constructor(options = {}) {
    super(options);
    this.body.class = 'teleport';
    this.textEnabled = true;
    this.text = '0,0';
    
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

  // Where this sends blocks from its "x,y" or "x,y,z" text, null for a "#" coordinate (kept as is) or a missing z
  getDestination() {
    const position = this.text?.split(',') || [];
    const isKept = value => value != null && value.trim() === '#';
    const z = (position.length > 2 && position[2].trim() !== '') ? Number(position[2]) : NaN;
    return {
      x: isKept(position[0]) ? null : Number(position[0] || 0),
      y: isKept(position[1]) ? null : Number(position[1] || 0),
      z: isNaN(z) ? null : z
    };
  }
}

export { Teleport };