"use strict";
var import_own_plan = require("./lib/own-plan");
var import_plan_read = require("./lib/plan-read");
var import_scene = require("./lib/scene");
var import_settings = require("./lib/settings");
var import_usages = require("./lib/usages");
let lastId = 0;
const waiting = /* @__PURE__ */ new Map();
process.on("message", (msg) => {
  const call2 = msg?.type === "reply" && msg.id !== void 0 ? waiting.get(msg.id) : void 0;
  if (call2) {
    waiting.delete(msg.id);
    if (msg.error) {
      call2.reject(new Error(msg.error));
    } else {
      call2.resolve(msg.result);
    }
  }
});
function call(method, ...args) {
  return new Promise((resolve, reject) => {
    const id = ++lastId;
    waiting.set(id, { resolve, reject });
    process.send?.({ type: "call", id, method, args });
  });
}
async function names(native) {
  try {
    const { source, ownPlan } = (0, import_settings.readSettings)(native);
    if (source.kind === "own") {
      return (0, import_usages.windowNames)((0, import_own_plan.buildOwnScene)(ownPlan).windows);
    }
    const { file } = await call(
      "readFile",
      source.instance,
      `${source.project}/data.json`
    );
    const text = typeof file === "string" ? file : Buffer.from(file ?? []).toString();
    return (0, import_usages.windowNames)((0, import_scene.buildScene)((0, import_plan_read.readBuilding)(JSON.parse(text), source.plan)).windows);
  } catch {
    return /* @__PURE__ */ new Map();
  }
}
async function collect() {
  const request = await call("getRequest");
  const object = await call("getObject", `system.adapter.${request.instance}`);
  return (0, import_usages.stateUsages)(request.instance, object?.native, request, await names(object?.native));
}
collect().then(
  (result) => process.send?.({ type: "result", result }),
  (e) => process.send?.({ type: "result", result: { version: 1, usages: [], error: e.message } })
);
//# sourceMappingURL=usages-collector.js.map
