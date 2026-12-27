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
var mirrors_exports = {};
__export(mirrors_exports, {
  ownMirror: () => ownMirror,
  trackedMirrors: () => trackedMirrors
});
module.exports = __toCommonJS(mirrors_exports);
function ownMirror(mirror, elevation) {
  const r = mirror.rotation * Math.PI / 180;
  const t = mirror.tilt * Math.PI / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const ev = [s * Math.sin(t), Math.cos(t), -c * Math.sin(t)];
  const k = mirror.h / 2;
  return {
    key: `own/${mirror.id}`,
    name: mirror.name,
    floor: mirror.floor,
    o: [mirror.x + ev[0] * k, elevation + mirror.bottom + ev[1] * k, mirror.z + ev[2] * k],
    eu: [c, 0, s],
    ev,
    n: [-s * Math.cos(t), Math.sin(t), c * Math.cos(t)],
    w: mirror.w,
    h: mirror.h
  };
}
function trackedMirrors(scene, settings) {
  const out = scene.mirrors.filter((m) => settings.mirrors.includes(m.key));
  for (const mirror of settings.ownMirrors) {
    const floor = scene.floors.find((f) => f.id === mirror.floor);
    if (floor && mirror.enabled) {
      out.push(ownMirror(mirror, floor.elevation));
    }
  }
  return out;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ownMirror,
  trackedMirrors
});
//# sourceMappingURL=mirrors.js.map
