# Daily Diet

Daily Diet is a Chrome extension that uses Gemini 3.1 Flash-Lite to estimate daily maintenance calories and propose four meals with portions, calories, carbs, protein, and fat.

## Setup

1. Clone this repository or download its source.
2. Create a file named `.env` next to `manifest.json` and set the key as shown.

   ```dotenv
   GEMINI_API_KEY=your_key_here
   ```

3. Open `chrome://extensions`, enable **Developer mode**, then choose **Load unpacked** and select the Daily Diet folder.
4. Open the extension, enter your age, height in centimeters, weight in kilograms, and the sex-specific formula, then select **Generate meal plan**. Use **Copy JSON** to copy the validated response.

`.env` is excluded from Git. Keep it local. The extension sends the profile inputs to Google Gemini to generate the plan.

## How it works

- The prompt asks Gemini to estimate maintenance using Mifflin–St Jeor with a sedentary activity multiplier of 1.2. Plans cover ages 19–78 and estimated maintenance from 1,200 to 5,000 kcal/day.
- The extension buffers the Gemini response stream, then parses the completed JSON and validates the required keys, field types, and meal structure.
- Invalid responses get one retry with corrective feedback. A valid plan is displayed as breakfast, lunch, snack, dinner, and daily totals.
- The extension varies the cuisine inspiration and asks Gemini to avoid dishes from the previous plan. The last cuisine and dish names are stored locally.
- Calories, portions, and macros are model estimates. The validator checks the JSON structure and displays the calorie estimate and daily totals as supplied by the model.

See [example-plan.json](example-plan.json) for the response format.

## Benchmark

Both models received the same 10 sample profiles and JSON schema, with one request per profile and no retries. Qwen ran locally on an M1 GPU. These runs used the original prompt before menu variation was added.

| Model | Requests | Valid JSON | Schema passes | Schema failures | Median latency | Estimated API cost |
|---|---:|---:|---:|---:|---:|---:|
| Gemini 3.1 Flash-Lite | 10 | 10/10 | 10/10 | 0 | 3.22 s | $0.011959 |
| Qwen3 0.6B (local) | 10 | 10/10 | 10/10 | 0 | 5.47 s | $0.00 |

See [benchmark.md](benchmark.md) for per-run latency and cost, including how the Gemini estimate was calculated.

## Tests

Run `node --test` with Node.js 22 or newer. The tests use a dummy API key and mock every Gemini response.
