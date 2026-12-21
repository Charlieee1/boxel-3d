import { Bodies, Body } from 'matter-js';
import { BufferGeometry, Line, LineBasicMaterial, Vector3 } from 'three';
import { Cube } from './Cube.js';

class Teleport extends Cube {
  constructor(options = {}) {
    super(options);
    this.body.class = 'teleport';
    this.textEnabled = true;
    this.text = '0,0';
    this.line = null; // Destination line, built only while the teleport block visualizer is on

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

  // Teleport block visualizer: the line to the destination follows every text edit
  setText(text) {
    super.setText(text);
    this.updateLine();
  }

  // Hitbox helpers are kept in step per frame, on gizmo drags and after a teleported static moves - the line rides along
  updateHelper() {
    super.updateHelper();
    if (this.line != null) this.updateLine();
  }

  // Thin line from this block's centre to where it sends blocks, built only while the visualizer is on
  createLine() {
    if (this.line != null) return this.line;
    var geometry = new BufferGeometry().setFromPoints([new Vector3(), new Vector3()]);
    this.line = new Line(geometry, new LineBasicMaterial({ color: '#00ffff' }));
    this.line.frustumCulled = false; // World-space geometry, so its own bounds mean nothing to the camera
    this.line.block = this; // Lets the level free a line from its group alone
    this.updateLine();
    return this.line;
  }

  // Puts the line's ends on the block and its destination, hidden when the text names no usable coordinates
  updateLine() {
    if (this.line == null) return;
    var destination = this.getDestination();
    var x = destination.x ?? this.position.x; // "#" keeps the block's own coordinate, so the line only spans what changes
    var y = destination.y ?? this.position.y;
    var z = destination.z ?? this.position.z;
    var isBlank = (this.text || '').trim() === '' || isNaN(x) || isNaN(y) || isNaN(z);
    this.line.visible = !isBlank;
    if (isBlank) return;
    var points = this.line.geometry.attributes.position;
    points.setXYZ(0, this.position.x, this.position.y, this.position.z);
    points.setXYZ(1, x, y, z);
    points.needsUpdate = true;
  }

  removeLine() {
    if (this.line == null) return;
    this.line.removeFromParent();
    this.line.geometry.dispose();
    this.line.material.dispose();
    this.line = null;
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