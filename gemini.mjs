import { estimateMaintenance, mealPlanPrompt, planSchema, validatePlanJSON } from "./plan.mjs";

const model = "gemini-3.1-flash-lite";
const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`;
const menuStyles = [
  "Mediterranean home cooking",
  "South Asian home cooking",
  "Mexican home cooking",
  "Japanese home cooking",
  "Caribbean home cooking",
  "Middle Eastern home cooking",
];

class InvalidResponse extends Error {}

async function readApiKey() {
  let response;
  try {
    response = await fetch(chrome.runtime.getURL(".env"), { cache: "no-store" });
  } catch {
    throw new Error("Could not read the extension’s .env file.");
  }
  if (!response.ok) throw new Error("Could not read the extension’s .env file.");

  const env = await response.text();
  const value = env.match(/^\s*GEMINI_API_KEY[ \t]*=([^\r\n]*)/m)?.[1].trim();
  const key = value?.replace(/^(['"])(.*)\1$/, "$2").trim();
  if (!key) throw new Error("Add GEMINI_API_KEY to the extension’s .env file.");
  return key;
}

async function readStream(response) {
  if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) {
    throw new InvalidResponse("The response was not a readable Gemini event stream.");
  }

  let pending = "";
  let finishReason;
  let text = "";
  const decoder = new TextDecoderStream();
  try {
    for await (const chunk of response.body.pipeThrough(decoder)) {
      const events = (pending + chunk).split(/\r?\n\r?\n/);
      pending = events.pop();
      for (const event of events) {
        const data = event.split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        if (!data || data === "[DONE]") continue;
        const candidate = JSON.parse(data)?.candidates?.[0];
        finishReason = candidate?.finishReason ?? finishReason;
        for (const part of candidate?.content?.parts ?? []) {
          if (!part.thought && typeof part.text === "string") text += part.text;
        }
      }
    }
  } catch {
    throw new InvalidResponse("The Gemini response stream was interrupted or unreadable.");
  }

  if (finishReason !== "STOP" || pending.trim() || !text.trim()) {
    throw new InvalidResponse("Return one complete JSON object and finish the response.");
  }
  return text;
}

async function requestPlan(apiKey, prompt) {
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseFormat: { text: { mimeType: "APPLICATION_JSON", schema: planSchema } },
        },
      }),
      redirect: "error",
      signal: AbortSignal.timeout(45_000),
    });
  } catch {
    throw new Error("Could not reach Gemini. Check your connection and try again.");
  }
  if (response.status === 429) throw new Error("Gemini’s quota or rate limit was reached. Try again later.");
  if (response.status === 401 || response.status === 403) {
    throw new Error("Gemini rejected the request. Check your key and project access in Google AI Studio.");
  }
  if (!response.ok) throw new Error(`Gemini returned HTTP ${response.status}. Try again shortly.`);
  return readStream(response);
}

export async function createValidatedPlan(profile, onRetry, previousMenu) {
  const maintenanceCalories = estimateMaintenance(profile);
  if (maintenanceCalories < 1200 || maintenanceCalories > 5000) {
    throw new Error(`Estimated maintenance is ${maintenanceCalories} kcal/day. Plans are available for estimates from 1,200 to 5,000 kcal/day.`);
  }

  const apiKey = await readApiKey();
  const styles = menuStyles.filter((style) => style !== previousMenu?.style);
  const style = styles[Math.floor(Math.random() * styles.length)];
  const previousMealNames = Array.isArray(previousMenu?.mealNames)
    ? previousMenu.mealNames.filter((name) => typeof name === "string").slice(0, 4)
    : [];
  const prompt = mealPlanPrompt(profile, { style, previousMealNames });
  let correction = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const json = await requestPlan(apiKey, prompt + correction);
      try {
        return { json, plan: validatePlanJSON(json), style };
      } catch (error) {
        throw new InvalidResponse(error.message);
      }
    } catch (error) {
      if (!(error instanceof InvalidResponse)) throw error;
      if (attempt === 1) throw new Error(`The meal plan failed validation twice. ${error.message}`);
      correction = `\n\nRetry the plan. ${error.message} Check all fields and totals before returning JSON.`;
      onRetry?.();
    }
  }
}
