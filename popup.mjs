import { createValidatedPlan } from "./gemini.mjs";

const form = document.querySelector("#profile");
const submit = form.querySelector("button[type=submit]");
const progress = document.querySelector("#progress");
const error = document.querySelector("#error");
const results = document.querySelector("#results");
const resultsTitle = document.querySelector("#results-title");
const target = document.querySelector("#target");
const meals = document.querySelector("#meals");
const totals = document.querySelector("#totals");
const copy = document.querySelector("#copy");
const copyStatus = document.querySelector("#copy-status");
const previousMenuKey = "daily-diet-previous-menu";
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const nutritionLabels = [
  ["Calories", "caloriesKcal", "kcal"],
  ["Carbs", "carbsG", "g"],
  ["Protein", "proteinG", "g"],
  ["Fat", "fatG", "g"],
];

let validatedJSON;
let previousMenu;
try {
  previousMenu = JSON.parse(localStorage.getItem(previousMenuKey));
} catch {
  previousMenu = null;
}

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function nutritionList(nutrition) {
  const list = element("dl", undefined, "nutrition");
  for (const [label, key, unit] of nutritionLabels) {
    const metric = element("div");
    metric.append(element("dt", label), element("dd", `${number.format(nutrition[key])} ${unit}`));
    list.append(metric);
  }
  return list;
}

function renderMeal(meal) {
  const item = element("li", undefined, "meal");
  const ingredients = element("ul", undefined, "ingredients");
  for (const { food, grams } of meal.ingredients) {
    ingredients.append(element("li", `${number.format(grams)} g ${food.toLowerCase()}`));
  }
  item.append(
    element("p", meal.slot, "slot"),
    element("h3", meal.name),
    ingredients,
    nutritionList(meal.nutrition),
  );
  return item;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  form.setAttribute("aria-busy", "true");
  progress.textContent = "Generating your meal plan…";
  progress.hidden = false;
  results.hidden = true;
  error.hidden = true;
  copyStatus.textContent = "";
  validatedJSON = undefined;

  const fields = form.elements;
  try {
    const { json, plan, style } = await createValidatedPlan({
      age: fields.age.valueAsNumber,
      heightCm: fields.height.valueAsNumber,
      weightKg: fields.weight.valueAsNumber,
      sex: fields.sex.value,
    }, () => {
      progress.textContent = "Checking the plan again…";
    }, previousMenu);

    target.textContent = number.format(plan.maintenanceCalories);
    meals.replaceChildren(...plan.meals.map(renderMeal));
    totals.replaceChildren(nutritionList(plan.dailyTotal));
    validatedJSON = json;
    previousMenu = { style, mealNames: plan.meals.map(({ name }) => name) };
    try {
      localStorage.setItem(previousMenuKey, JSON.stringify(previousMenu));
    } catch {
      // The in-memory history still works if storage is unavailable.
    }
    results.hidden = false;
    resultsTitle.focus();
  } catch (failure) {
    error.textContent = failure.message;
    error.hidden = false;
  } finally {
    progress.hidden = true;
    submit.disabled = false;
    form.removeAttribute("aria-busy");
  }
});

copy.addEventListener("click", async () => {
  if (!validatedJSON) return;
  try {
    await navigator.clipboard.writeText(validatedJSON);
    copyStatus.textContent = "JSON copied.";
  } catch {
    copyStatus.textContent = "Could not copy the JSON.";
  }
});
