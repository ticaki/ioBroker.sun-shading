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
var zones_exports = {};
__export(zones_exports, {
  lightOf: () => lightOf,
  pointsLight: () => pointsLight,
  zoneCorners: () => zoneCorners,
  zoneLight: () => zoneLight,
  zonePoints: () => zonePoints,
  zoneWindows: () => zoneWindows
});
module.exports = __toCommonJS(zones_exports);
var import_trace = require("./trace");
function zoneCorners(zone) {
  const r = zone.rotation * Math.PI / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [
    [-zone.w / 2, -zone.d / 2],
    [zone.w / 2, -zone.d / 2],
    [zone.w / 2, zone.d / 2],
    [-zone.w / 2, zone.d / 2]
  ].map(([x, z]) => [zone.x + x * c - z * s, zone.z + x * s + z * c]);
}
function zonePoints(zone, elevation, grid) {
  const r = zone.rotation * Math.PI / 180;
  const ex = [Math.cos(r), 0, Math.sin(r)];
  const ez = [-Math.sin(r), 0, Math.cos(r)];
  const ey = [0, 1, 0];
  const y0 = elevation + Math.min(zone.bottom, zone.top);
  const h = Math.abs(zone.top - zone.bottom);
  const centre = [zone.x, y0 + h / 2, zone.z];
  const out = [];
  const faces = [
    [ex, zone.w, ez, zone.d, ey, h],
    [ez, zone.d, ex, zone.w, ey, h],
    [ey, h, ex, zone.w, ez, zone.d]
  ];
  const g = Math.max(0.01, grid);
  for (const [n, ln, a, la, b, lb] of faces) {
    if (!(la > 0) || !(lb > 0)) {
      continue;
    }
    const na = Math.max(1, Math.round(la / g));
    const nb = Math.max(1, Math.round(lb / g));
    for (const side of [1, -1]) {
      const normal = [n[0] * side, n[1] * side, n[2] * side];
      for (let i = 0; i < na; i++) {
        for (let j = 0; j < nb; j++) {
          const u = ((i + 0.5) / na - 0.5) * la;
          const v = ((j + 0.5) / nb - 0.5) * lb;
          const k = side * ln / 2;
          out.push({
            p: [
              centre[0] + n[0] * k + a[0] * u + b[0] * v,
              centre[1] + n[1] * k + a[1] * u + b[1] * v,
              centre[2] + n[2] * k + a[2] * u + b[2] * v
            ],
            n: normal
          });
        }
      }
    }
  }
  return out;
}
function pointsLight(scene, points, toSun, options) {
  var _a;
  const up = toSun[1] > 0;
  const mirrors = up ? ((_a = options.mirrors) != null ? _a : []).map((m) => ({ m, d: (0, import_trace.mirrored)(m, toSun) })) : [];
  return points.map(({ p, n }) => {
    const facing = up && n[0] * toSun[0] + n[1] * toSun[1] + n[2] * toSun[2] > 1e-6;
    const direct = facing ? (0, import_trace.trace)(scene, p, toSun, options) : void 0;
    if (direct && !direct.blocked) {
      return { p, facing, lit: true, through: direct.through };
    }
    for (const { m, d } of mirrors) {
      if (n[0] * d[0] + n[1] * d[1] + n[2] * d[2] <= 1e-6) {
        continue;
      }
      const hit = (0, import_trace.traceMirror)(scene, p, toSun, m, options);
      if (hit) {
        return { p, facing: true, lit: true, through: hit.through, mirror: hit.mirror, at: hit.at };
      }
    }
    return { p, facing, lit: false, through: [], by: direct == null ? void 0 : direct.by };
  });
}
function lightOf(points) {
  var _a;
  const out = { facing: 0, lit: 0, byWindow: {}, open: 0 };
  for (const point of points) {
    if (!point.facing) {
      continue;
    }
    out.facing++;
    if (!point.lit) {
      continue;
    }
    out.lit++;
    if (!point.through.length) {
      out.open++;
    }
    for (const key of point.through) {
      out.byWindow[key] = ((_a = out.byWindow[key]) != null ? _a : 0) + 1;
    }
  }
  return out;
}
function zoneLight(scene, points, toSun, options) {
  return lightOf(pointsLight(scene, points, toSun, options));
}
function zoneWindows(zone, light) {
  if (!light.facing) {
    return [];
  }
  const need = Math.max(0, zone.minShare) / 100;
  return Object.keys(light.byWindow).filter((key) => !zone.windows.length || zone.windows.includes(key)).filter((key) => {
    const share = light.byWindow[key] / light.facing;
    return share > 0 && share >= need;
  }).sort();
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  lightOf,
  pointsLight,
  zoneCorners,
  zoneLight,
  zonePoints,
  zoneWindows
});
//# sourceMappingURL=zones.js.map
