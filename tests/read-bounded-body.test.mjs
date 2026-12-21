import assert from "node:assert/strict";
import test from "node:test";
import { readBoundedBody } from "../src/lib/read-bounded-body.ts";

test("body limit counts UTF-8 bytes and decodes a character split across chunks", async () => {
  const bytes = new TextEncoder().encode("a€");
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, 2));
      controller.enqueue(bytes.slice(2));
      controller.close();
    },
  });
  assert.equal(await readBoundedBody(new Response(body), bytes.length), "a€");
});

test("body reader stops and cancels at the limit without waiting for end of stream", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(5)); },
    cancel() { cancelled = true; },
  });
  assert.equal(await readBoundedBody(new Response(body), 4), null);
  assert.equal(cancelled, true);
});
