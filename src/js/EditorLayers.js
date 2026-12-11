// Level editor layers ("Manage Layers"): z ranges whose visibility hides the blocks inside them while editing

// A new visible layer covering just one z value
export function createLayer(z = 0) {
  return { visible: true, minInclusive: true, min: z, max: z, maxInclusive: true };
}

// Layers of a level that has none saved
export function getDefaultLayers() {
  return [
    { visible: true, minInclusive: true, min: 0, max: 0, maxInclusive: true },
    { visible: true, minInclusive: true, min: -56, max: 0, maxInclusive: false },
    { visible: true, minInclusive: false, min: -Infinity, max: -56, maxInclusive: false },
    { visible: true, minInclusive: false, min: 0, max: 56, maxInclusive: true },
    { visible: true, minInclusive: false, min: 56, max: Infinity, maxInclusive: false }
  ];
}

// Level file data of layers, JSON has no Infinity so infinite ends are null
export function layersToJSON(layers) {
  return layers.map(layer => ({ ...layer, min: Number.isFinite(layer.min) ? layer.min : null, max: Number.isFinite(layer.max) ? layer.max : null }));
}

// Layers from level file data, defaults when it has none
export function layersFromJSON(data) {
  if (data == null) return getDefaultLayers();
  return data.map(layer => ({ ...layer, min: layer.min ?? -Infinity, max: layer.max ?? Infinity }));
}

// Whether z is inside the layer's range, a range whose min is above its max holds nothing
export function layerContains(layer, z) {
  var aboveMin = layer.minInclusive ? z >= layer.min : z > layer.min;
  var belowMax = layer.maxInclusive ? z <= layer.max : z < layer.max;
  return aboveMin && belowMax;
}

export function hasHiddenLayers(layers) {
  return layers.some(layer => layer.visible == false);
}

// Hidden only when at least one layer holds z and every layer holding it is hidden
export function isZHidden(layers, z) {
  var isInHiddenLayer = false;
  for (var i = 0; i < layers.length; i++) {
    if (layerContains(layers[i], z) == false) continue;
    if (layers[i].visible) return false;
    isInHiddenLayer = true;
  }
  return isInHiddenLayer;
}

// The closest z that isn't hidden (a range's exclusive end, or the nearest whole number past an inclusive one), past z in `direction` (1 or -1) when given
export function getVisibleZ(layers, z, direction = 0) {
  if (isZHidden(layers, z)) {
    var candidates = [];
    layers.forEach(layer => [layer.min, layer.max].forEach(end => {
      if (Number.isFinite(end) == false) return;
      candidates.push(end);
      for (var k = Math.floor(end) - 1; k <= Math.ceil(end) + 1; k++) candidates.push(k);
    }));
    var visible = candidates.filter(candidate => isZHidden(layers, candidate) == false);
    var ahead = visible.filter(candidate => direction * (candidate - z) > 0);
    var pool = (direction != 0 && ahead.length > 0) ? ahead : visible;
    var best = null;
    pool.forEach(candidate => { if (best == null || Math.abs(candidate - z) < Math.abs(best - z)) best = candidate; });
    if (best != null) return best;
  }
  return z;
}
