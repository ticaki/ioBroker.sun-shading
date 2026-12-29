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
var model_exports = {};
__export(model_exports, {
  doorStyle: () => doorStyle,
  pointInPolygon: () => pointInPolygon,
  polygonArea: () => polygonArea,
  sidelightLayout: () => sidelightLayout,
  signedArea: () => signedArea
});
module.exports = __toCommonJS(model_exports);
const DOOR_STYLES = [
  "interior",
  "front",
  "front_glass",
  "sidelight",
  "sidelights",
  "glass",
  "sliding",
  "passage"
];
function doorStyle(o, exterior) {
  return o.style && DOOR_STYLES.includes(o.style) ? o.style : exterior ? "front" : "interior";
}
function sidelightLayout(W, style, hingeAtStart, o) {
  if (style !== "sidelight" && style !== "sidelights") {
    return null;
  }
  const both = style === "sidelights";
  const total = W - 0.04;
  const autoLeaf = Math.min(1.05, Math.max(0.6, total - (both ? 0.6 : 0.3)));
  const autoSide = (total - autoLeaf) / (both ? 2 : 1);
  let s1 = Math.max(0.1, o.sidelight_width ?? autoSide);
  let s2 = both ? Math.max(0.1, o.sidelight_width2 ?? o.sidelight_width ?? autoSide) : 0;
  const room = total - 0.5;
  if (s1 + s2 > room) {
    const k = Math.max(0, room) / (s1 + s2);
    s1 *= k;
    s2 *= k;
  }
  if (both) {
    return {
      panels: [
        [0.02, 0.02 + s1],
        [W - 0.02 - s2, W - 0.02]
      ],
      x0: 0.02 + s1,
      x1: W - 0.02 - s2
    };
  }
  const atStart = hingeAtStart ? !!o.sidelight_hinge : !o.sidelight_hinge;
  return atStart ? { panels: [[0.02, 0.02 + s1]], x0: 0.02 + s1, x1: W - 0.02 } : { panels: [[W - 0.02 - s1, W - 0.02]], x0: 0.02, x1: W - 0.02 - s1 };
}
function signedArea(points) {
  let a = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, z0] = points[i];
    const [x1, z1] = points[(i + 1) % points.length];
    a += x0 * z1 - x1 * z0;
  }
  return a / 2;
}
function polygonArea(points) {
  return Math.abs(signedArea(points));
}
function pointInPolygon(p, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, zi] = points[i];
    const [xj, zj] = points[j];
    if (zi > p[1] !== zj > p[1] && p[0] < (xj - xi) * (p[1] - zi) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  doorStyle,
  pointInPolygon,
  polygonArea,
  sidelightLayout,
  signedArea
});
//# sourceMappingURL=model.js.map
