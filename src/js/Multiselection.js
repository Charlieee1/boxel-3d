import { BoxGeometry, EdgesGeometry, Group, LineBasicMaterial, LineSegments, Object3D } from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

const BOX_EDGES = new EdgesGeometry(new BoxGeometry(1, 1, 1)); // Shared by every outline, never disposed
const BOX_EDGES_WIDE = new LineSegmentsGeometry().fromEdgesGeometry(BOX_EDGES); // Same, for the thick box outline
const BOX_OUTLINE_WIDTH = 3; // Pixels

// Blocks edited as one while selected: its members are blocks or nested multiselections, and it has no body, only a transform for the gizmo and outlines
class Multiselection extends Object3D {
  constructor(isStoredGroup = false) {
    super();
    this.isMultiselection = true;
    this.isStoredGroup = isStoredGroup; // A group kept in the level (Ctrl+G), not just the current selection
    this.boxRotation = 0; // Radians about z its selection box is remembered at, kept in the level file for stored groups
    this.members = []; // Its children (Three's children only hold its outline)
    this.parentGroup = null; // The stored group holding this one, stored groups also set it on their blocks
    this.outline = null; // Solid white edges of its box, made on first show
    this.memberOutlines = null; // 50% white edges of each block, kept in the scene
  }

  getClass() { return 'multiselection'; }

  addMember(member) {
    if (this.isStoredGroup ? member.parentGroup === this : this.members.includes(member)) return; // Stored groups skip the scan, big levels load whole groups
    this.members.push(member);
    if (this.isStoredGroup) member.parentGroup = this;
  }

  removeMember(member) {
    var index = this.members.indexOf(member);
    if (index < 0) return;
    this.members.splice(index, 1);
    if (this.isStoredGroup) member.parentGroup = null;
  }

  // Puts `replacement` where `member` was (ex: a block rebuilt with a new type)
  replaceMember(member, replacement) {
    var index = this.members.indexOf(member);
    if (index < 0) return;
    this.members[index] = replacement;
    if (this.isStoredGroup) {
      member.parentGroup = null;
      replacement.parentGroup = this;
    }
  }

  // Every block inside it, nested multiselections included
  getBlocks() {
    var blocks = [];
    this.members.forEach(member => {
      if (member.isMultiselection) blocks.push(...member.getBlocks());
      else blocks.push(member);
    });
    return blocks;
  }

  // Cube-like calls the editor makes on the selection
  getPosition() { return this.position.clone(); }
  setPosition(position) { this.position.set(position.x, position.y, position.z); }
  setScale(scale) { this.scale.set(scale.x, scale.y, scale.z); }
  updateHelper() {}
  select() {}

  // Shows the box outline and one outline per block, until hideOutlines()
  showOutlines(scene, showBox = true) {
    if (this.outline == null) {
      this.outline = new LineSegments2(BOX_EDGES_WIDE, new LineMaterial({ color: '#ffffff', linewidth: BOX_OUTLINE_WIDTH, depthTest: false, transparent: true }));
      this.outline.renderOrder = 1000;
      this.outline.raycast = () => {}; // Never picked by clicks
      this.add(this.outline);
    }
    this.outline.visible = showBox;
    if (this.memberOutlines == null) {
      this.memberOutlines = new Group();
      this.memberOutlines.material = new LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: 0.5 });
    }
    if (this.memberOutlines.parent !== scene) scene.add(this.memberOutlines);
    this.updateOutlines();
  }

  // Matches the block outlines to the current blocks and their transforms
  updateOutlines() {
    if (this.memberOutlines == null || this.memberOutlines.parent == null) return;
    var blocks = this.getBlocks();
    var lines = this.memberOutlines.children;
    while (lines.length < blocks.length) {
      var line = new LineSegments(BOX_EDGES, this.memberOutlines.material);
      line.matrixAutoUpdate = false;
      line.renderOrder = 999;
      this.memberOutlines.add(line);
    }
    while (lines.length > blocks.length) this.memberOutlines.remove(lines[lines.length - 1]);
    blocks.forEach((block, i) => {
      lines[i].matrix.copy(block.matrixWorld);
      lines[i].matrixWorld.copy(block.matrixWorld);
    });
  }

  // Removes the outlines and frees their materials
  hideOutlines() {
    if (this.memberOutlines) {
      this.memberOutlines.removeFromParent();
      this.memberOutlines.material.dispose();
      this.memberOutlines = null;
    }
    if (this.outline) {
      this.outline.removeFromParent();
      this.outline.material.dispose();
      this.outline = null;
    }
  }
}

export { Multiselection };
