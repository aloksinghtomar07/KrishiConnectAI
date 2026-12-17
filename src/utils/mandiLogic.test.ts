import test from "node:test";
import assert from "node:assert/strict";
import {
  computeAverageModalPerKg,
  getListingMandiComparison,
  mapCropToAgmarknetCommodity,
  normalizeAgmarknetRecord,
  quintalToKgPrice,
} from "./mandiLogic";

test("mapCropToAgmarknetCommodity maps KrishiConnect crop labels to Agmarknet names", () => {
  assert.equal(mapCropToAgmarknetCommodity("Fresh Hybrid Tomatoes"), "Tomato");
  assert.equal(mapCropToAgmarknetCommodity("Soybean"), "Soyabean");
  assert.equal(mapCropToAgmarknetCommodity("Sharbati Wheat"), "Wheat");
  assert.equal(mapCropToAgmarknetCommodity("Alphonso Mangoes"), "Mango");
});

test("quintalToKgPrice converts INR per quintal accurately to INR per kg", () => {
  assert.equal(quintalToKgPrice(1850), 18.5);
  assert.equal(quintalToKgPrice("2400"), 24);
  assert.equal(quintalToKgPrice(0), 0);
});

test("normalizeAgmarknetRecord parses valid records and drops invalid modal prices", () => {
  const rec = normalizeAgmarknetRecord(
    {
      state: "Madhya Pradesh",
      district: "Bhopal",
      market: "Bhopal (F&V)",
      commodity: "Tomato",
      variety: "Hybrid",
      grade: "FAQ",
      arrival_date: "16/12/2026",
      min_price: "1500",
      max_price: "2100",
      modal_price: "1800",
    },
    0
  );
  assert.ok(rec !== null);
  assert.equal(rec.modalPricePerKg, 18);
  assert.equal(rec.minPricePerKg, 15);
  assert.equal(rec.maxPricePerKg, 21);

  const invalid = normalizeAgmarknetRecord({ market: "Empty", modal_price: "0" }, 1);
  assert.equal(invalid, null);
});

test("computeAverageModalPerKg and getListingMandiComparison compute live benchmark deltas", () => {
  const records = [
    normalizeAgmarknetRecord({ market: "Bhopal", modal_price: "1800" }, 0)!,
    normalizeAgmarknetRecord({ market: "Sehore", modal_price: "1600" }, 1)!,
  ];
  const avg = computeAverageModalPerKg(records);
  assert.equal(avg, 17);

  const cmp = getListingMandiComparison(15, avg);
  assert.ok(cmp !== null);
  assert.equal(cmp.savingsPerKg, 2);
  assert.ok(cmp.label.includes("Save ₹2/kg"));
});
