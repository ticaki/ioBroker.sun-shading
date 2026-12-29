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
var doors_exports = {};
__export(doors_exports, {
  doorLeaf: () => doorLeaf
});
module.exports = __toCommonJS(doors_exports);
var import_model = require("./home3d/model");
const FRONT = ["front", "front_glass", "sidelight", "sidelights"];
const LEAST = 0.01;
function doorLeaf(o, style, at) {
  const { wall, width: W } = at;
  const len = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]) || 1;
  const ax = [(wall.b[0] - wall.a[0]) / len, (wall.b[1] - wall.a[1]) / len];
  const [p, q] = at.room.points;
  const roomLeft = wall.free ? ax[0] * (q[0] - p[0]) + ax[1] * (q[1] - p[1]) > 0 : wall.exterior || wall.roomLeft === o.room_id;
  const side = roomLeft ? 1 : -1;
  const toRoom = [-ax[1] * side, ax[0] * side];
  const startIsLeft = ax[0] * toRoom[1] - ax[1] * toRoom[0] > 0;
  const hingeAtStart = o.hinge !== "right" === startIsLeft;
  const thick = FRONT.includes(style) ? 0.06 : 0.04;
  const faceRoom = roomLeft ? wall.left : wall.right;
  const faceOut = roomLeft ? wall.right : wall.left;
  const [n0, n1] = o.swing === "out" ? [-faceOut, -faceOut + thick] : [faceRoom - thick, faceRoom];
  const [d0, d1] = roomLeft ? [n0, n1] : [-n1, -n0];
  const top = at.y1 - at.floor;
  const glass = [];
  const add = (x0, x1, y0, y1) => {
    if (x1 - x0 > LEAST && y1 - y0 > LEAST) {
      glass.push({ s0: at.s0 + x0, s1: at.s0 + x1, y0: at.floor + y0, y1: at.floor + y1 });
    }
  };
  if (style === "front_glass") {
    const [x0, x1] = [0.02, W - 0.02];
    const lw = o.leaves === 2 ? (x1 - x0) / 2 - 4e-3 : x1 - x0;
    add(x0 + 0.12, x0 + lw - 0.12, top * 0.55, top - 0.18);
    if (o.leaves === 2) {
      add(x1 - lw + 0.12, x1 - 0.12, top * 0.55, top - 0.18);
    }
  }
  for (const [x0, x1] of (0, import_model.sidelightLayout)(W, style, hingeAtStart, o)?.panels ?? []) {
    add(x0 + 0.06, x1 - 0.06, 0.12, top - 0.02);
  }
  return { d0, d1, glass };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  doorLeaf
});
//# sourceMappingURL=doors.js.map
