'use strict';

function exportJson(map, opts = {}) {
  const { pretty = true } = opts;
  // The map object is already clean (we built it that way). Just stringify.
  return pretty ? JSON.stringify(map, null, 2) : JSON.stringify(map);
}

module.exports = { exportJson };
