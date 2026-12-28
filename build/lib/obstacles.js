"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var obstacles_exports = {};
__export(obstacles_exports, {
  withObstacles: () => withObstacles
});
module.exports = __toCommonJS(obstacles_exports);
var import_zones = require("./zones");
function withObstacles(scene, obstacles) {
  const prisms = [];
  for (const o of obstacles) {
    const floor = scene.floors.find((f) => f.id === o.floor);
    if (!floor || !o.enabled) {
      continue;
    }
    const footprint = (0, import_zones.zoneCorners)(o);
    const xs = footprint.map((p) => p[0]);
    const zs = footprint.map((p) => p[1]);
    prisms.push({
      kind: "obstacle",
      id: o.id,
      floor: o.floor,
      footprint,
      y0: floor.elevation + o.bottom,
      y1: floor.elevation + o.top,
      box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]
    });
  }
  return prisms.length ? { ...scene, prisms: [...scene.prisms, ...prisms] } : scene;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  withObstacles
});
//# sourceMappingURL=obstacles.js.map
