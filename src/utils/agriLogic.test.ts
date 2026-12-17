import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateCartBreakdown,
  generateDemandForecast,
  generatePricePrediction,
  matchRfqToListings,
  optimizeLogisticsRoutes,
  validateListingInput,
  validateRfqInput,
} from "./agriLogic";
import type { CropListing, Order, UserAccount } from "../types/agri";

const SAMPLE_LISTINGS: CropListing[] = [
  {
    id: "l-1",
    sellerId: "u-f1",
    sellerName: "Ramesh Patel",
    sellerRole: "farmer",
    cropName: "Fresh Hybrid Tomatoes",
    category: "Vegetables",
    stockKg: 500,
    minBulkKg: 50,
    pricePerKg: 15,
    bulkPricePerKg: 13,
    harvestDate: "2026-12-15",
    location: "Sehore",
    distanceKm: 38,
    grade: "Grade A",
    imageUrl: "",
    rating: 4.8,
    reviewCount: 24,
  },
  {
    id: "l-2",
    sellerId: "u-fpo1",
    sellerName: "Malwa Kisan FPO",
    sellerRole: "fpo",
    cropName: "Fresh Hybrid Tomatoes",
    category: "Vegetables",
    stockKg: 1400,
    minBulkKg: 100,
    pricePerKg: 16,
    bulkPricePerKg: 12,
    harvestDate: "2026-12-16",
    location: "Vidisha",
    distanceKm: 54,
    grade: "Grade A",
    imageUrl: "",
    rating: 4.9,
    reviewCount: 41,
  },
];

test("calculateCartBreakdown computes middleman savings and bulk vs retail rates", () => {
  const retailCart = [{ listingId: "l-1", quantityKg: 10, isBulkMode: false }];
  const retail = calculateCartBreakdown(retailCart, SAMPLE_LISTINGS);
  assert.equal(retail.produceSubtotal, 150);
  assert.equal(retail.middlemanSaved, Math.round(150 * 0.18));
  assert.equal(retail.totalAmount, retail.produceSubtotal + retail.logisticsFee);

  const bulkCart = [
    { listingId: "l-1", quantityKg: 100, isBulkMode: true },
    { listingId: "l-2", quantityKg: 200, isBulkMode: true },
  ];
  const bulk = calculateCartBreakdown(bulkCart, SAMPLE_LISTINGS);
  assert.equal(bulk.produceSubtotal, 100 * 13 + 200 * 12);
  assert.equal(bulk.uniqueSellerCount, 2);
  assert.ok(bulk.consolidationDiscount > 0);
});

test("generateDemandForecast detects shortage under heatwave and returns valid series", () => {
  const normal = generateDemandForecast("Tomato", "Bhopal", "7d", "Normal");
  const heatwave = generateDemandForecast("Tomato", "Bhopal", "7d", "Heatwave");
  assert.equal(normal.series.length, 7);
  assert.ok(heatwave.totalPredictedDemandKg > normal.totalPredictedDemandKg);
  assert.equal(heatwave.status, "Shortage");
  assert.ok(heatwave.netGapKg < 0);
  assert.ok(heatwave.recommendedHubs.includes("Sehore"));
});

test("generatePricePrediction separates current reference vs predicted prices and sets confidence", () => {
  const pred = generatePricePrediction("Tomato", "Bhopal", "Grade A");
  assert.ok(pred.predicted7dPrice > pred.currentReferencePrice);
  assert.ok(pred.minRange <= pred.predicted7dPrice);
  assert.ok(pred.maxRange >= pred.predicted7dPrice);
  assert.equal(pred.sellingWindow, "Hold 4–6 Days");
  assert.equal(pred.cityComparison.length, 5);
});

test("matchRfqToListings ranks full-fulfillment competitive listings highest", () => {
  const matches = matchRfqToListings(
    {
      cropName: "Tomato",
      category: "Vegetables",
      quantityKg: 800,
      targetPricePerKg: 14,
    },
    SAMPLE_LISTINGS
  );
  assert.equal(matches.length, 2);
  assert.equal(matches[0].listing.id, "l-2");
  assert.equal(matches[0].canFulfillFull, true);
});

test("optimizeLogisticsRoutes consolidates multiple farm pickups to same city", () => {
  const orders: Order[] = [
    {
      id: "ord-1",
      buyerId: "b-1",
      buyerName: "Hotel Taj Lakefront",
      buyerRole: "bulk_buyer",
      items: [
        {
          listingId: "l-1",
          cropName: "Tomatoes",
          sellerId: "u-f1",
          sellerName: "Ramesh Patel",
          sellerLocation: "Sehore",
          quantityKg: 100,
          unitPricePerKg: 13,
          lineTotal: 1300,
        },
        {
          listingId: "l-2",
          cropName: "Tomatoes",
          sellerId: "u-fpo1",
          sellerName: "Malwa Kisan FPO",
          sellerLocation: "Vidisha",
          quantityKg: 150,
          unitPricePerKg: 12,
          lineTotal: 1800,
        },
      ],
      produceSubtotal: 3100,
      logisticsFee: 260,
      middlemanSaved: 558,
      totalAmount: 3360,
      paymentMethod: "UPI",
      paymentStatus: "Paid",
      status: "Assigned",
      deliveryAddress: "Bhadbhada Road",
      deliveryCity: "Bhopal",
      createdAt: "2026-12-16",
      timeline: [],
    },
  ];
  const partners: UserAccount[] = [
    {
      id: "del-1",
      name: "Vikram Logistics",
      role: "delivery",
      phone: "9876543210",
      email: "vikram@krishi.ai",
      location: "Bhopal",
      district: "Bhopal",
      verified: true,
      otpVerified: true,
      vehicleInfo: "Tata Ace 1.5T",
      rating: 4.9,
      createdAt: "2026-12-01",
    },
  ];
  const routes = optimizeLogisticsRoutes(orders, SAMPLE_LISTINGS, partners);
  assert.equal(routes.length, 1);
  assert.ok(routes[0].unbundledFee > routes[0].consolidatedFee);
  assert.ok(routes[0].co2SavedKg > 0);
  assert.ok(routes[0].stops.some((s) => s.type === "hub"));
});

test("input validators reject empty or invalid values", () => {
  assert.ok(
    validateListingInput({
      cropName: "",
      stockKg: 100,
      pricePerKg: 20,
      bulkPricePerKg: 18,
      harvestDate: "2026-12-16",
      location: "Bhopal",
    }) !== null
  );
  assert.equal(
    validateListingInput({
      cropName: "Organic Spinach",
      stockKg: 120,
      pricePerKg: 32,
      bulkPricePerKg: 26,
      harvestDate: "2026-12-16",
      location: "Bhopal",
    }),
    null
  );
  assert.ok(
    validateRfqInput({
      cropName: "Tomato",
      quantityKg: 5,
      targetPricePerKg: 15,
      deliveryLocation: "Indore",
      requiredByDate: "2026-12-20",
    }) !== null
  );
});
