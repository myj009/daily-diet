import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { validatePlanJSON } from "../plan.mjs";

const fixture = await readFile(new URL("../example-plan.json", import.meta.url), "utf8");
const example = JSON.parse(fixture);

test("accepts the documented JSON response", () => {
  assert.deepEqual(validatePlanJSON(fixture), example);
});

test("rejects malformed JSON and Markdown wrappers", () => {
  assert.throws(() => validatePlanJSON("{"), /valid JSON only/);
  assert.throws(() => validatePlanJSON("```json\n" + fixture + "\n```"), /valid JSON only/);
});

const invalidCases = [
  ["an extra top-level key", (plan) => { plan.extra = true; }, /exactly four meals/],
  ["an invalid maintenance type", (plan) => { plan.maintenanceCalories = "2039"; }, /maintenanceCalories/],
  ["fewer than four meals", (plan) => { plan.meals.pop(); }, /exactly four meals/],
  ["meals out of order", (plan) => { plan.meals.reverse(); }, /ordered slot/],
  ["an empty meal name", (plan) => { plan.meals[0].name = " "; }, /ordered slot/],
  ["a fractional portion", (plan) => { plan.meals[0].ingredients[0].grams = 1.5; }, /whole-gram/],
  ["duplicate ingredients", (plan) => {
    const items = plan.meals[0].ingredients;
    items.push({ food: items[0].food.toUpperCase(), grams: 5 });
  }, /repeated ingredients/],
  ["a negative macro", (plan) => { plan.meals[0].nutrition.proteinG = -1; }, /valid calorie and macro/],
  ["a missing daily macro", (plan) => { delete plan.dailyTotal.carbsG; }, /dailyTotal/],
];

for (const [label, mutate, message] of invalidCases) {
  test(`rejects ${label}`, () => {
    const plan = structuredClone(example);
    mutate(plan);
    assert.throws(() => validatePlanJSON(JSON.stringify(plan)), message);
  });
}

test("accepts well-formed estimates without checking calorie or macro arithmetic", () => {
  const plan = structuredClone(example);
  plan.maintenanceCalories = 480;
  plan.dailyTotal = { caloriesKcal: 120, carbsG: 30, proteinG: 15, fatG: 0 };
  assert.deepEqual(validatePlanJSON(JSON.stringify(plan)), plan);
});
