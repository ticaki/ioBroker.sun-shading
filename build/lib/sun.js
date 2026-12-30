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
var sun_exports = {};
__export(sun_exports, {
  HORIZON: () => HORIZON,
  lightVector: () => lightVector,
  sunIsHighEnough: () => sunIsHighEnough,
  sunIsUp: () => sunIsUp,
  sunPosition: () => sunPosition,
  sunVector: () => sunVector
});
module.exports = __toCommonJS(sun_exports);
const RAD = Math.PI / 180;
function sunPosition(t, lat, lon) {
  const T = (t / 864e5 + 24405875e-1 - 2451545) / 36525;
  const L0 = ((280.46646 + T * (36000.76983 + T * 3032e-7)) % 360 + 360) % 360;
  const M = 357.52911 + T * (35999.05029 - 1537e-7 * T);
  const e = 0.016708634 - T * (42037e-9 + 1267e-10 * T);
  const C = Math.sin(M * RAD) * (1.914602 - T * (4817e-6 + 14e-6 * T)) + Math.sin(2 * M * RAD) * (0.019993 - 101e-6 * T) + Math.sin(3 * M * RAD) * 289e-6;
  const omega = 125.04 - 1934.136 * T;
  const lambda = L0 + C - 569e-5 - 478e-5 * Math.sin(omega * RAD);
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (59e-5 - T * 1813e-6))) / 60) / 60;
  const eps = eps0 + 256e-5 * Math.cos(omega * RAD);
  const decl = Math.asin(Math.sin(eps * RAD) * Math.sin(lambda * RAD));
  const y = Math.tan(eps / 2 * RAD) ** 2;
  const eot = 4 * (y * Math.sin(2 * L0 * RAD) - 2 * e * Math.sin(M * RAD) + 4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L0 * RAD) - 0.5 * y * y * Math.sin(4 * L0 * RAD) - 1.25 * e * e * Math.sin(2 * M * RAD)) / RAD;
  const utcMin = (t % 864e5 + 864e5) % 864e5 / 6e4;
  const tst = ((utcMin + eot + 4 * lon) % 1440 + 1440) % 1440;
  const ha = (tst / 4 - 180) * RAD;
  const phi = lat * RAD;
  const cosZ = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha);
  const elevation = 90 - Math.acos(Math.min(1, Math.max(-1, cosZ))) / RAD;
  const azimuth = (Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) / RAD + 540) % 360;
  return { azimuth, elevation };
}
function sunVector(sun, north) {
  const a = (north + sun.azimuth) * RAD;
  const c = Math.cos(sun.elevation * RAD);
  return [Math.sin(a) * c, Math.sin(sun.elevation * RAD), -Math.cos(a) * c];
}
const HORIZON = -0.6;
const LEVEL = 0.01;
function sunIsUp(sun) {
  return sun.elevation > HORIZON;
}
function sunIsHighEnough(sun, minElevation) {
  return minElevation === 0 ? sunIsUp(sun) : sun.elevation >= minElevation;
}
function lightVector(sun, north) {
  return sunVector(sunIsUp(sun) ? { ...sun, elevation: Math.max(sun.elevation, LEVEL) } : sun, north);
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  HORIZON,
  lightVector,
  sunIsHighEnough,
  sunIsUp,
  sunPosition,
  sunVector
});
//# sourceMappingURL=sun.js.map
