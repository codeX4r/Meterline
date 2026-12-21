(function () {
  "use strict";

  var script = document.currentScript;
  if (!(script instanceof HTMLScriptElement)) return;

  var source;
  try {
    source = new URL(script.src, document.baseURI);
  } catch {
    return;
  }
  if (source.protocol !== "http:" && source.protocol !== "https:") return;

  var origin = source.origin;
  var targetId = script.getAttribute("data-target");
  var target = targetId ? document.getElementById(targetId) : null;
  if (targetId && !target) return;

  var heightValue = Number(script.getAttribute("data-height") || 620);
  var height = Number.isFinite(heightValue) ? Math.min(1400, Math.max(240, Math.round(heightValue))) : 620;
  var widthValue = script.getAttribute("data-width") || "100%";
  var width = /^(?:\d+(?:\.\d+)?%|\d+(?:\.\d+)?px)$/.test(widthValue) ? widthValue : "100%";
  var mount = target || script.parentNode;
  if (!mount) return;

  var existing = target
    ? target.querySelector('iframe[data-meterline-widget="true"]')
    : script.nextElementSibling && script.nextElementSibling.matches && script.nextElementSibling.matches('iframe[data-meterline-widget="true"]')
      ? script.nextElementSibling
      : null;
  if (existing) return;

  var frame = document.createElement("iframe");
  frame.src = origin + "/widget/embed";
  frame.title = "Meterline savings estimator";
  frame.loading = "lazy";
  frame.referrerPolicy = "no-referrer";
  frame.setAttribute("data-meterline-widget", "true");
  frame.style.display = "block";
  frame.style.width = width;
  frame.style.height = height + "px";
  frame.style.minHeight = "240px";
  frame.style.border = "0";
  frame.style.maxWidth = "100%";

  function resize(event) {
    if (event.source !== frame.contentWindow || event.origin !== origin) return;
    var data = event.data;
    if (!data || data.type !== "meterline:resize" || !Number.isFinite(data.height)) return;
    var nextHeight = Math.min(1400, Math.max(240, Math.round(data.height)));
    frame.style.height = nextHeight + "px";
  }

  window.addEventListener("message", resize);
  frame.addEventListener("load", function () {
    if (frame.contentWindow) frame.contentWindow.postMessage({ type: "meterline:request-resize" }, origin);
  });
  if (target) mount.appendChild(frame);
  else mount.insertBefore(frame, script.nextSibling);
})();
