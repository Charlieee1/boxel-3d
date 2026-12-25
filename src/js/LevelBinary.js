// Compact binary level format: the same level data as the JSON file, without the key names (see versioning.md)

// 4-byte header written at the start of every file, kept equal to android/app/build.gradle's versionCode
const BINARY_VERSION_CODE = 38;

// Block classes by id, append-only: an id must never change meaning
const BLOCK_CLASSES = ['cube', 'player', 'tip', 'bounce', 'checkpoint', 'spike', 'shrink', 'grow', 'resize', 'direction', 'gravity', 'grapple', 'finish', 'reset', 'control', 'power', 'teleport'];
const CLASS_GROUP = 255; // A stored group, its children follow
const CLASS_NAMED = 254; // A class this build doesn't know, its name follows as a string
const CLASS_GROUP_ROTATED = 253; // A stored group left rotated, its box rotation follows, then its children
// Older builds read 253 as a block class instead, so BINARY_VERSION_CODE must be raised before files using it ship

// Level properties in file order, each with the type it is stored as
const PROPERTY_FIELDS = [
  ['theme', 'string'],
  ['defaultBlockColor', 'color'],
  ['description', 'string'],
  ['zoom', 'number'],
  ['disableManualCheckpointRespawn', 'boolean'],
  ['levelUIText', 'string'],
  ['author', 'string'],
  ['3dphysics', 'string'],
  ['gravity', 'number'],
  ['layers', 'json']
];

// Optional block fields in bit order, each with the type it is stored as
const BLOCK_FIELDS = [
  ['isStatic', 'boolean'],
  ['friction', 'number'],
  ['text', 'string'],
  ['color', 'color'],
  ['opacity', 'number'],
  ['isDeathBlock', 'boolean'],
  ['isIntangible', 'boolean'],
  ['resetConfig', 'json'],
  ['controlFriction', 'number'],
  ['speedCap', 'number'],
  ['forceMultiplier', 'number'],
  ['gravityStrength', 'number']
];

// Keys written by their own part of the format, anything else is kept in an extras blob
const BLOCK_KEYS = ['class', 'position', 'scale', 'rotation'].concat(BLOCK_FIELDS.map(field => field[0]));
const LEVEL_KEYS = ['name', 'version', 'properties', 'children'];
const PROPERTY_KEYS = PROPERTY_FIELDS.map(field => field[0]);

// ----- Writing -----

class Writer {
  constructor() {
    this.bytes = [];
  }

  byte(value) {
    this.bytes.push(value & 0xff);
  }

  // Unsigned LEB128
  uint(value) {
    value = Math.round(value);
    do {
      var part = value % 128;
      value = Math.floor(value / 128);
      this.byte(value > 0 ? part | 128 : part);
    } while (value > 0);
  }

  // Whole numbers cost one or two bytes, anything else falls back to a float64 (odd marker)
  number(value) {
    if (Number.isInteger(value) && Math.abs(value) <= 0x3fffffff) {
      this.uint((value < 0 ? -value * 2 - 1 : value * 2) * 2);
      return;
    }
    this.uint(1);
    var buffer = new DataView(new ArrayBuffer(8));
    buffer.setFloat64(0, value, true);
    for (var i = 0; i < 8; i++) this.byte(buffer.getUint8(i));
  }

  string(value) {
    var encoded = new TextEncoder().encode(value);
    this.uint(encoded.length);
    for (var i = 0; i < encoded.length; i++) this.byte(encoded[i]);
  }

  boolean(value) {
    this.byte(value === true ? 1 : 0);
  }

  json(value) {
    this.string(JSON.stringify(value));
  }

  // "#rrggbb" in lowercase packs into three bytes, any other colour value stays a string
  color(value) {
    if (typeof value === 'string' && /^#[0-9a-f]{6}$/.test(value)) {
      this.byte(0);
      for (var i = 0; i < 3; i++) this.byte(parseInt(value.substr(1 + i * 2, 2), 16));
      return;
    }
    this.byte(1);
    this.string(String(value));
  }

  value(type, value) {
    this[type](value);
  }

  toUint8Array() {
    return new Uint8Array(this.bytes);
  }
}

// Whether a value can be stored as the type its field asks for
function fitsType(type, value) {
  if (type === 'string') return typeof value === 'string';
  if (type === 'number') return typeof value === 'number';
  if (type === 'boolean') return typeof value === 'boolean';
  if (type === 'color') return typeof value === 'string';
  return true; // json takes anything
}

// Keys of an object that the format doesn't write itself, as a plain object (null when there are none)
function getExtras(source, known) {
  var extras = null;
  Object.keys(source || {}).forEach(function(key) {
    if (known.indexOf(key) >= 0) return;
    if (extras == null) extras = {};
    extras[key] = source[key];
  });
  return extras;
}

// A tag byte (0 absent, 1 string follows) keeps a missing name or version missing when it's read back
function writeOptionalString(writer, value) {
  if (typeof value !== 'string') return writer.byte(0);
  writer.byte(1);
  writer.string(value);
}

// Level properties: one tag byte per known key (0 absent, 1 null, 2 value follows), then the extras blob
function writeProperties(writer, properties) {
  var extras = getExtras(properties, PROPERTY_KEYS) || {};
  PROPERTY_FIELDS.forEach(function(field) {
    var key = field[0];
    var value = properties != null ? properties[key] : undefined;
    if (value === undefined || !Object.prototype.hasOwnProperty.call(properties || {}, key)) return writer.byte(0);
    if (value === null) return writer.byte(1);
    if (!fitsType(field[1], value)) { // Unexpected type: keep it in the extras blob instead
      extras[key] = value;
      return writer.byte(0);
    }
    writer.byte(2);
    writer.value(field[1], value);
  });
  writer.json(extras);
}

function writeChildren(writer, children) {
  children = Array.isArray(children) ? children : [];
  writer.uint(children.length);
  children.forEach(child => writeChild(writer, child));
}

function writeChild(writer, child) {
  if (child != null && child.class === 'group') {
    // An unrotated group keeps the plain marker, so files without one stay byte-for-byte what they always were
    if (child.boxRotation) {
      writer.byte(CLASS_GROUP_ROTATED);
      writer.number(child.boxRotation);
    }
    else writer.byte(CLASS_GROUP);
    writeChildren(writer, child.children);
    return;
  }

  var id = BLOCK_CLASSES.indexOf(child.class);
  if (id < 0) {
    writer.byte(CLASS_NAMED);
    writer.string(String(child.class));
  }
  else writer.byte(id);

  ['position', 'scale', 'rotation'].forEach(function(key) {
    var vector = child[key] || {};
    writer.number(typeof vector.x === 'number' ? vector.x : 0);
    writer.number(typeof vector.y === 'number' ? vector.y : 0);
    writer.number(typeof vector.z === 'number' ? vector.z : 0);
  });

  // One bit per optional field, then the fields that are present in the same order
  var extras = getExtras(child, BLOCK_KEYS) || {};
  var flags = 0;
  var present = [];
  BLOCK_FIELDS.forEach(function(field, bit) {
    var value = child[field[0]];
    if (value === undefined || value === null) return;
    if (!fitsType(field[1], value)) { // Unexpected type: keep it in the extras blob instead
      extras[field[0]] = value;
      return;
    }
    flags += Math.pow(2, bit);
    present.push([field[1], value]);
  });
  var hasExtras = Object.keys(extras).length > 0;
  if (hasExtras) flags += Math.pow(2, BLOCK_FIELDS.length);
  writer.uint(flags);
  present.forEach(entry => writer.value(entry[0], entry[1]));
  if (hasExtras) writer.json(extras);
}

// A level's export data as a compact binary file
function encodeLevel(levelData) {
  var writer = new Writer();
  for (var i = 0; i < 4; i++) writer.byte((BINARY_VERSION_CODE >> (i * 8)) & 0xff); // 4-byte little-endian version code
  writeOptionalString(writer, levelData.name);
  writeOptionalString(writer, levelData.version);
  var hasProperties = levelData.properties != null && typeof levelData.properties === 'object';
  writer.byte(hasProperties ? 1 : 0); // Levels saved before properties existed have none at all
  if (hasProperties) writeProperties(writer, levelData.properties);
  writer.json(getExtras(levelData, LEVEL_KEYS) || {});
  writeChildren(writer, levelData.children);
  return writer.toUint8Array();
}

// ----- Reading -----

class Reader {
  constructor(bytes) {
    this.bytes = bytes;
    this.at = 0;
  }

  byte() {
    if (this.at >= this.bytes.length) throw new Error('Unexpected end of level file');
    return this.bytes[this.at++];
  }

  uint() {
    var value = 0;
    var shift = 1;
    for (var i = 0; i < 8; i++) {
      var part = this.byte();
      value += (part & 127) * shift;
      if ((part & 128) === 0) return value;
      shift *= 128;
    }
    throw new Error('Malformed number in level file');
  }

  number() {
    var raw = this.uint();
    if (raw % 2 === 1) {
      var buffer = new DataView(new ArrayBuffer(8));
      for (var i = 0; i < 8; i++) buffer.setUint8(i, this.byte());
      return buffer.getFloat64(0, true);
    }
    var zigzag = raw / 2;
    return zigzag % 2 === 1 ? -(zigzag + 1) / 2 : zigzag / 2;
  }

  string() {
    var length = this.uint();
    var slice = this.bytes.subarray(this.at, this.at + length);
    if (slice.length < length) throw new Error('Unexpected end of level file');
    this.at += length;
    return new TextDecoder().decode(slice);
  }

  boolean() {
    return this.byte() === 1;
  }

  json() {
    return JSON.parse(this.string());
  }

  color() {
    if (this.byte() === 0) {
      var hex = '#';
      for (var i = 0; i < 3; i++) hex += ('0' + this.byte().toString(16)).slice(-2);
      return hex;
    }
    return this.string();
  }

  value(type) {
    return this[type]();
  }
}

function readProperties(reader) {
  var properties = {};
  PROPERTY_FIELDS.forEach(function(field) {
    var tag = reader.byte();
    if (tag === 1) properties[field[0]] = null;
    else if (tag === 2) properties[field[0]] = reader.value(field[1]);
  });
  Object.assign(properties, reader.json());
  return properties;
}

function readChildren(reader) {
  var count = reader.uint();
  var children = [];
  for (var i = 0; i < count; i++) children.push(readChild(reader));
  return children;
}

function readChild(reader) {
  var id = reader.byte();
  if (id === CLASS_GROUP || id === CLASS_GROUP_ROTATED) {
    var boxRotation = id === CLASS_GROUP_ROTATED ? reader.number() : 0; // Before the children, the order it was written in
    var group = { class: 'group', children: readChildren(reader) };
    if (boxRotation) group.boxRotation = boxRotation; // Groups without one read back exactly as they always did
    return group;
  }

  var child = { class: id === CLASS_NAMED ? reader.string() : BLOCK_CLASSES[id] };
  ['position', 'scale', 'rotation'].forEach(function(key) {
    child[key] = { x: reader.number(), y: reader.number(), z: reader.number() };
  });

  var flags = reader.uint();
  BLOCK_FIELDS.forEach(function(field, bit) {
    if (Math.floor(flags / Math.pow(2, bit)) % 2 === 1) child[field[0]] = reader.value(field[1]);
  });
  if (Math.floor(flags / Math.pow(2, BLOCK_FIELDS.length)) % 2 === 1) Object.assign(child, reader.json());
  return child;
}

// Whether these bytes start with a binary level header: a small version code, which no JSON text can start with
function isBinaryLevel(bytes) {
  if (bytes == null || bytes.length < 8) return false;
  return bytes[0] + bytes[1] * 256 > 0 && bytes[2] === 0 && bytes[3] === 0;
}

// Level export data read back from a compact binary file
function decodeLevel(bytes) {
  var reader = new Reader(bytes);
  var code = reader.byte() + reader.byte() * 256 + reader.byte() * 65536 + reader.byte() * 16777216;
  if (code > BINARY_VERSION_CODE) throw new Error('This level file was made by a newer version of the game');
  var levelData = {};
  if (reader.byte() === 1) levelData.name = reader.string();
  if (reader.byte() === 1) levelData.version = reader.string();
  if (reader.byte() === 1) levelData.properties = readProperties(reader);
  Object.assign(levelData, reader.json());
  levelData.children = readChildren(reader);
  return levelData;
}

export { encodeLevel, decodeLevel, isBinaryLevel, BINARY_VERSION_CODE };
