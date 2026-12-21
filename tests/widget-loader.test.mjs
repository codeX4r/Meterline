import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const loader = await readFile(new URL("../public/widget.js", import.meta.url), "utf8");

function runLoader({ targetId = null, targetExists = true, height = null } = {}) {
  class Element {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.attributes = {}; this.style = {}; this.listeners = {}; this.parentNode = null; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    getAttribute(name) { return this.attributes[name] ?? null; }
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
    insertBefore(child, sibling) { child.parentNode = this; if (!sibling) this.children.push(child); else this.children.splice(Math.max(0, this.children.indexOf(sibling)), 0, child); return child; }
    querySelector(selector) { return selector.includes('iframe[data-meterline-widget="true"]') ? this.children.find((child) => child.tagName === "IFRAME" && child.attributes["data-meterline-widget"] === "true") ?? null : null; }
    addEventListener(type, handler) { this.listeners[type] = handler; }
    matches(selector) { return selector === 'iframe[data-meterline-widget="true"]' && this.tagName === "IFRAME" && this.attributes["data-meterline-widget"] === "true"; }
  }
  class HTMLScriptElement extends Element {}
  const parent = new Element("div");
  const script = new HTMLScriptElement("script");
  script.src = "https://meterline.example/widget.js";
  script.getAttribute = (name) => ({ "data-target": targetId, "data-height": height }[name] ?? null);
  parent.appendChild(script);
  const target = targetId && targetExists ? new Element("div") : null;
  const messages = [];
  const window = { addEventListener(type, handler) { if (type === "message") messages.push(handler); } };
  const document = { currentScript: script, baseURI: "https://host.example/", getElementById() { return target; }, createElement(tag) { const frame = new Element(tag); frame.contentWindow = {}; return frame; } };
  vm.runInNewContext(loader, { document, window, URL, HTMLScriptElement, Number, Math });
  return { parent, target, frame: (target ?? parent).children.find((child) => child.tagName === "IFRAME"), messages };
}

test("loader mounts an isolated iframe beside the script", () => {
  const { parent, frame } = runLoader({ height: "700" });
  assert.equal(parent.children[1], frame);
  assert.equal(frame.src, "https://meterline.example/widget/embed");
  assert.equal(frame.style.height, "700px");
});

test("loader mounts into an explicit target and rejects missing targets safely", () => {
  const mounted = runLoader({ targetId: "meterline-widget" });
  assert.equal(mounted.target.children.length, 1);
  assert.equal(runLoader({ targetId: "missing", targetExists: false }).parent.children.length, 1);
});

test("loader only accepts resize messages from its own iframe and origin", () => {
  const { frame, messages } = runLoader();
  messages[0]({ source: {}, origin: "https://meterline.example", data: { type: "meterline:resize", height: 900 } });
  assert.equal(frame.style.height, "620px");
  messages[0]({ source: frame.contentWindow, origin: "https://other.example", data: { type: "meterline:resize", height: 900 } });
  assert.equal(frame.style.height, "620px");
  messages[0]({ source: frame.contentWindow, origin: "https://meterline.example", data: { type: "meterline:resize", height: 900 } });
  assert.equal(frame.style.height, "900px");
});
