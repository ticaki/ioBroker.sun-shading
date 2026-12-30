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
var sensor_light_exports = {};
__export(sensor_light_exports, {
  newSensorPlace: () => newSensorPlace,
  sensorPoint: () => sensorPoint,
  sensorSays: () => sensorSays,
  sensorSun: () => sensorSun,
  sunShines: () => sunShines
});
module.exports = __toCommonJS(sensor_light_exports);
var import_sun = require("./sun");
var import_trace = require("./trace");
const GRAZING = 10;
const MARGIN = 15 * 6e4;
function sensorPoint(scene, place) {
  const floor = scene.floors.find((f) => f.id === place.floor);
  return floor && [place.x, floor.elevation + place.height, place.z];
}
function sensorSun(scene, place, t, where, options) {
  const point = sensorPoint(scene, place);
  if (!point) {
    return void 0;
  }
  const sunAt = (time) => (0, import_sun.lightVector)((0, import_sun.sunPosition)(time, where.latitude, where.longitude), scene.north);
  const toSun = sunAt(t);
  if (toSun[1] <= 0) {
    return { sees: "night" };
  }
  const looks = (0, import_sun.sunVector)({ azimuth: place.direction, elevation: 90 - place.tilt }, scene.north);
  const cos = toSun[0] * looks[0] + toSun[1] * looks[1] + toSun[2] * looks[2];
  const least = Math.sin(GRAZING * Math.PI / 180);
  if (cos < least) {
    return { sees: "grazing", factor: 1 / Math.max(toSun[1], least) };
  }
  const shaded = [t, t - MARGIN, t + MARGIN].some((time) => {
    const ray = sunAt(time);
    return ray[1] > 0 && (0, import_trace.trace)(scene, point, ray, options).blocked;
  });
  return { sees: shaded ? "shade" : "sun", factor: 1 / cos };
}
function sensorSays(limits, value, seen, covered = false) {
  if (seen?.sees === "night") {
    return void 0;
  }
  const counts = value * (seen?.factor ?? 1);
  if (counts >= limits.on) {
    return true;
  }
  return counts < limits.off && !covered && (!seen || seen.sees === "sun") ? false : void 0;
}
function sunShines(words) {
  const yes = Math.max(0, ...words.map((w) => w.yes));
  return yes > 0 && yes >= Math.max(0, ...words.map((w) => w.no));
}
function newSensorPlace(scene) {
  const points = scene.prisms.filter((p) => p.kind === "wall").flatMap((p) => p.footprint);
  const [sx, , sz] = (0, import_sun.sunVector)({ azimuth: 180, elevation: 0 }, scene.north);
  const reach = (x, z) => x * sx + z * sz;
  const front = points.length ? Math.max(...points.map((p) => reach(p[0], p[1]))) : 0;
  const side = points.map((p) => p[0] * -sz + p[1] * sx);
  const middle = side.length ? (Math.min(...side) + Math.max(...side)) / 2 : 0;
  const cm = (v) => Math.round(v * 100) / 100;
  return {
    floor: (scene.floors.find((f) => f.elevation >= 0) ?? scene.floors[0])?.id ?? "",
    x: cm(sx * (front + 2) - sz * middle),
    z: cm(sz * (front + 2) + sx * middle),
    height: 2,
    tilt: 0,
    direction: 180
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  newSensorPlace,
  sensorPoint,
  sensorSays,
  sensorSun,
  sunShines
});
//# sourceMappingURL=sensor-light.js.map
