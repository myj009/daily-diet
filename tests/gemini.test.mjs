import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { createValidatedPlan } from "../gemini.mjs";
import { planSchema } from "../plan.mjs";

const fixture = await readFile(new URL("../example-plan.json", import.meta.url), "utf8");
const profile = { age: 30, heightCm: 175, weightKg: 75, sex: "male" };
const configURL = "chrome-extension://test/.env";
const geminiURL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:streamGenerateContent?alt=sse";
const streamHeaders = { "content-type": "text/event-stream" };
const encoder = new TextEncoder();

function mockTransport(t, ...responses) {
  const prompts = [];
  const previousChrome = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    value: { runtime: { getURL: (name) => {
      assert.equal(name, ".env");
      return configURL;
    } } },
  });
  t.after(() => {
    if (previousChrome) Object.defineProperty(globalThis, "chrome", previousChrome);
    else delete globalThis.chrome;
  });

  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === configURL) return new Response("GEMINI_API_KEY=test-key");
    assert.equal(url, geminiURL, "Unexpected request in offline test");
    assert.equal(options.method, "POST");
    assert.equal(options.headers["x-goog-api-key"], "test-key");
    const body = JSON.parse(options.body);
    assert.deepEqual(body.generationConfig.responseFormat.text, {
      mimeType: "APPLICATION_JSON",
      schema: planSchema,
    });
    prompts.push(body.contents[0].parts[0].text);
    assert.ok(responses.length, "Unexpected additional request");
    return responses.shift();
  });
  return prompts;
}

function event(parts, finishReason) {
  return `data: ${JSON.stringify({
    candidates: [{ content: { parts }, finishReason }],
  })}\r\n\r\n`;
}

function completedStream(text, finishReason = "STOP") {
  return new Response(event([{ text }], finishReason), { headers: streamHeaders });
}

test("buffers SSE chunks, handles split UTF-8, and ignores thought parts", async (t) => {
  const plan = JSON.parse(fixture);
  plan.meals[0].name = "Açaí and oats";
  const json = JSON.stringify(plan);
  const endOfFirstPart = json.indexOf("Açaí and oats") + "Açaí and oats".length;
  const firstEvent = encoder.encode(event([
    { text: "This thought is not part of the JSON.", thought: true },
    { text: json.slice(0, endOfFirstPart) },
  ]));
  const split = firstEvent.indexOf(0xc3) + 1;
  assert.ok(split > 0);

  let feed;
  const stream = new ReadableStream({
    start(controller) {
      feed = controller;
    },
  });
  const prompts = mockTransport(t, new Response(stream, { headers: streamHeaders }));
  const result = createValidatedPlan(profile, () => assert.fail("Unexpected retry"));
  let settled = false;
  result.then(() => { settled = true; }, () => { settled = true; });

  feed.enqueue(firstEvent.slice(0, split));
  feed.enqueue(firstEvent.slice(split));
  try {
    await setImmediate();
    assert.equal(settled, false, "A partial stream must not produce a plan");
    assert.equal(prompts.length, 1);
  } finally {
    feed.enqueue(encoder.encode(event([{ text: json.slice(endOfFirstPart) }], "STOP")));
    feed.close();
  }

  assert.deepEqual((await result).plan, plan);
  assert.equal(prompts.length, 1);
});

test("retries invalid JSON once with corrective feedback", async (t) => {
  const prompts = mockTransport(t, completedStream("{"), completedStream(fixture));
  let retries = 0;
  const { plan } = await createValidatedPlan(profile, () => retries++);
  assert.deepEqual(plan, JSON.parse(fixture));
  assert.equal(retries, 1);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /Retry the plan\. Return valid JSON only/);
});

test("rejects an incomplete stream and stops after a second invalid response", async (t) => {
  const prompts = mockTransport(t, completedStream(fixture, "MAX_TOKENS"), completedStream("{}"));
  let retries = 0;
  await assert.rejects(createValidatedPlan(profile, () => retries++), /failed validation twice/);
  assert.equal(retries, 1);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /Return one complete JSON object/);
});

test("reports a Gemini rate limit without spending the validation retry", async (t) => {
  const prompts = mockTransport(t, new Response(null, { status: 429 }));
  await assert.rejects(createValidatedPlan(profile, () => assert.fail("Unexpected retry")), /quota or rate limit/);
  assert.equal(prompts.length, 1);
});

test("changes the cuisine and includes previous dish names for the same profile", async (t) => {
  t.mock.method(Math, "random", () => 0);
  const prompts = mockTransport(t, completedStream(fixture), completedStream(fixture));
  const first = await createValidatedPlan(profile);
  const mealNames = first.plan.meals.map(({ name }) => name);
  const second = await createValidatedPlan(profile, undefined, { style: first.style, mealNames });

  assert.notEqual(second.style, first.style);
  assert.ok(prompts[0].includes(`Use ${first.style} as inspiration`));
  assert.ok(prompts[1].includes(`Use ${second.style} as inspiration`));
  assert.ok(prompts[1].includes(JSON.stringify(mealNames)));
  assert.match(prompts[1], /Avoid repeating those dishes/);
});
