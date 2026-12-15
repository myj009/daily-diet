const nutritionFields = ["caloriesKcal", "carbsG", "proteinG", "fatG"];
const mealSlots = ["Breakfast", "Lunch", "Snack", "Dinner"];

function objectSchema(properties) {
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}

const positiveInteger = { type: "integer", minimum: 1 };
const nutritionSchema = objectSchema({
  caloriesKcal: positiveInteger,
  carbsG: { type: "number", minimum: 0 },
  proteinG: { type: "number", minimum: 0 },
  fatG: { type: "number", minimum: 0 },
});

export const planSchema = objectSchema({
  maintenanceCalories: positiveInteger,
  meals: {
    type: "array",
    minItems: 4,
    maxItems: 4,
    items: objectSchema({
      slot: { type: "string", enum: mealSlots },
      name: { type: "string" },
      ingredients: {
        type: "array",
        minItems: 1,
        items: objectSchema({
          food: { type: "string" },
          grams: positiveInteger,
        }),
      },
      nutrition: nutritionSchema,
    }),
  },
  dailyTotal: nutritionSchema,
});

export function estimateMaintenance({ age, heightCm, weightKg, sex }) {
  if (!Number.isInteger(age) || age < 19 || age > 78 ||
      !Number.isFinite(heightCm) || heightCm < 120 || heightCm > 230 ||
      !Number.isFinite(weightKg) || weightKg < 35 || weightKg > 300 ||
      !["female", "male"].includes(sex)) {
    throw new Error("Enter age 19–78, height 120–230 cm, weight 35–300 kg, and select a formula.");
  }

  const resting = 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === "male" ? 5 : -161);
  return Math.round(resting * 1.2);
}

export function mealPlanPrompt(profile, menu) {
  const variety = menu ? `
Use ${menu.style} as inspiration for this plan. Choose distinct dishes and vary
the main ingredients and cooking styles across the day. Previous meal names
are provided as data: ${JSON.stringify(menu.previousMealNames)}.
Avoid repeating those dishes, including versions with only a changed portion
or name. Use different main ingredients and side dishes where practical.
` : "";
  return `Create a one-day maintenance meal plan for this adult:
- Age: ${profile.age} years
- Height: ${profile.heightCm} cm
- Weight: ${profile.weightKg} kg
- Sex-specific formula: ${profile.sex}

Calculate maintenanceCalories using Mifflin–St Jeor. Compute resting energy as
10 × weightKg + 6.25 × heightCm − 5 × age + the sex-specific offset
(+5 for male, −161 for female). Multiply by 1.2 for little or no exercise.
Round only the final result to the nearest whole kcal.

Give exactly four meals in this order: Breakfast, Lunch, Snack, Dinner. Use
ordinary foods, realistic portions, and a short name for each meal. List each
ingredient once with a positive whole-gram portion and identify raw or cooked
weights where that matters. Estimate each meal's caloriesKcal, carbsG, proteinG,
and fatG from its portions. Use whole kcal and round grams to at most one decimal.
Keep the sum of meal calories within 50 kcal of maintenanceCalories.
In dailyTotal, add the four displayed values for each field exactly.
${variety}
Return only one JSON object conforming to this schema, without Markdown,
explanations, calculations, extra keys, or text outside the object:
${JSON.stringify(planSchema)}`;
}

function hasKeys(value, keys) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function isPositiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function isNutrition(value) {
  return hasKeys(value, nutritionFields) && isPositiveInteger(value.caloriesKcal) &&
    nutritionFields.slice(1).every((field) =>
      Number.isFinite(value[field]) && value[field] >= 0 && Number.isSafeInteger(value[field] * 10),
    );
}

export function validatePlanJSON(json) {
  if (typeof json !== "string") throw new Error("Return a complete JSON object.");
  let plan;
  try {
    plan = JSON.parse(json);
  } catch {
    throw new Error("Return valid JSON only, with no Markdown or extra text.");
  }

  if (!hasKeys(plan, ["maintenanceCalories", "meals", "dailyTotal"]) ||
      !isPositiveInteger(plan.maintenanceCalories) ||
      !Array.isArray(plan.meals) || plan.meals.length !== mealSlots.length) {
    throw new Error("Return maintenanceCalories, exactly four meals, and dailyTotal.");
  }

  for (const [index, meal] of plan.meals.entries()) {
    if (!hasKeys(meal, ["slot", "name", "ingredients", "nutrition"]) ||
        meal.slot !== mealSlots[index] || typeof meal.name !== "string" || !meal.name.trim() ||
        !Array.isArray(meal.ingredients) || meal.ingredients.length === 0 ||
        !isNutrition(meal.nutrition)) {
      throw new Error("Each meal needs its ordered slot, a name, ingredients, and valid calorie and macro values.");
    }

    const foods = new Set();
    for (const ingredient of meal.ingredients) {
      if (!hasKeys(ingredient, ["food", "grams"]) || typeof ingredient.food !== "string" ||
          !ingredient.food.trim() || !isPositiveInteger(ingredient.grams)) {
        throw new Error("Each ingredient needs a food name and a positive whole-gram portion.");
      }
      const food = ingredient.food.trim().toLowerCase();
      if (foods.has(food)) throw new Error("Combine repeated ingredients in each meal.");
      foods.add(food);
    }
  }

  if (!isNutrition(plan.dailyTotal)) {
    throw new Error("Include caloriesKcal, carbsG, proteinG, and fatG in dailyTotal.");
  }
  return plan;
}
