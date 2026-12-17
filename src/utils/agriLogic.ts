import type {
  BulkRFQ,
  CartItem,
  CityPriceRow,
  CropListing,
  DeliveryRoute,
  DemandForecastResult,
  ForecastCrop,
  ForecastHorizon,
  ForecastPoint,
  ForecastRegion,
  Order,
  PricePoint,
  PricePredictionResult,
  QualityGrade,
  RouteStop,
  UserAccount,
  WeatherScenario,
} from "../types/agri";

export interface CartBreakdown {
  produceSubtotal: number;
  logisticsFee: number;
  middlemanSaved: number;
  totalAmount: number;
  totalWeightKg: number;
  uniqueSellerCount: number;
  consolidationDiscount: number;
}

const CROP_BASE_DEMAND_KG: Record<ForecastCrop, number> = {
  Tomato: 4200,
  Onion: 5100,
  Potato: 4800,
  Wheat: 6400,
  Soybean: 3600,
  Banana: 2900,
};

const REGION_MULTIPLIER: Record<ForecastRegion, number> = {
  Bhopal: 1.0,
  Indore: 1.24,
  Vidisha: 0.72,
  Jabalpur: 0.91,
  Nagpur: 1.15,
};

const SCENARIO_DEMAND_FACTOR: Record<WeatherScenario, number> = {
  Normal: 1.0,
  Heatwave: 1.18,
  "Heavy Monsoon": 0.92,
  "Festive Peak": 1.32,
};

const SCENARIO_SUPPLY_FACTOR: Record<WeatherScenario, number> = {
  Normal: 1.0,
  Heatwave: 0.84,
  "Heavy Monsoon": 0.76,
  "Festive Peak": 0.96,
};

const REGION_HUBS: Record<ForecastRegion, string[]> = {
  Bhopal: ["Sehore", "Vidisha", "Raisen"],
  Indore: ["Dewas", "Ujjain", "Dhar"],
  Vidisha: ["Sagar", "Sehore", "Raisen"],
  Jabalpur: ["Narsinghpur", "Katni", "Mandla"],
  Nagpur: ["Nashik", "Wardha", "Amravati"],
};

const BASE_PRICES: Record<ForecastCrop, number> = {
  Tomato: 18,
  Onion: 20,
  Potato: 16,
  Wheat: 28,
  Soybean: 46,
  Banana: 24,
};

const CITY_ANCHORS: Array<{ name: string; x: number; y: number }> = [
  { name: "Sehore", x: 250, y: 230 },
  { name: "Vidisha", x: 430, y: 120 },
  { name: "Bhopal", x: 350, y: 210 },
  { name: "Dewas", x: 160, y: 280 },
  { name: "Indore", x: 110, y: 310 },
  { name: "Nashik", x: 90, y: 410 },
  { name: "Jabalpur", x: 590, y: 190 },
  { name: "Nagpur", x: 540, y: 380 },
];

export function getCityCoords(city: string): { x: number; y: number } {
  const lower = city.toLowerCase();
  const found = CITY_ANCHORS.find((c) => lower.includes(c.name.toLowerCase()));
  return found ? { x: found.x, y: found.y } : { x: 350, y: 210 };
}

export function calculateCartBreakdown(
  cart: CartItem[],
  listings: CropListing[]
): CartBreakdown {
  if (cart.length === 0) {
    return {
      produceSubtotal: 0,
      logisticsFee: 0,
      middlemanSaved: 0,
      totalAmount: 0,
      totalWeightKg: 0,
      uniqueSellerCount: 0,
      consolidationDiscount: 0,
    };
  }

  let produceSubtotal = 0;
  let totalWeightKg = 0;
  const sellerIds = new Set<string>();

  for (const item of cart) {
    const listing = listings.find((l) => l.id === item.listingId);
    if (!listing || item.quantityKg <= 0) continue;
    const unitPrice = item.isBulkMode ? listing.bulkPricePerKg : listing.pricePerKg;
    produceSubtotal += unitPrice * item.quantityKg;
    totalWeightKg += item.quantityKg;
    sellerIds.add(listing.sellerId);
  }

  const uniqueSellerCount = sellerIds.size;
  // Base logistics fee: ₹2.2/kg for retail, ₹1.1/kg for bulk (>50kg), min ₹35
  const perKgRate = totalWeightKg >= 50 ? 1.1 : 2.2;
  const unbundledFee = Math.max(40, Math.round(totalWeightKg * perKgRate + uniqueSellerCount * 28));
  const consolidationDiscount = uniqueSellerCount > 1 ? Math.round(unbundledFee * 0.22) : Math.round(unbundledFee * 0.1);
  const logisticsFee = Math.max(25, unbundledFee - consolidationDiscount);

  // Traditional mandi commission + broker spread avoided (~18% of farmgate subtotal)
  const middlemanSaved = Math.round(produceSubtotal * 0.18);

  return {
    produceSubtotal: Math.round(produceSubtotal),
    logisticsFee,
    middlemanSaved,
    totalAmount: Math.round(produceSubtotal + logisticsFee),
    totalWeightKg,
    uniqueSellerCount,
    consolidationDiscount,
  };
}

export function generateDemandForecast(
  crop: ForecastCrop,
  region: ForecastRegion,
  horizon: ForecastHorizon,
  scenario: WeatherScenario
): DemandForecastResult {
  const baseDaily = (CROP_BASE_DEMAND_KG[crop] * REGION_MULTIPLIER[region]) / 7;
  const demandFactor = SCENARIO_DEMAND_FACTOR[scenario];
  const supplyFactor = SCENARIO_SUPPLY_FACTOR[scenario];
  const pointsCount = horizon === "7d" ? 7 : 6; // 7 days or 6 x 5-day buckets for 30d

  const series: ForecastPoint[] = [];
  let totalDemand = 0;
  let totalSupply = 0;
  let totalBaseline = 0;

  for (let i = 0; i < pointsCount; i++) {
    const label = horizon === "7d" ? `Day ${i + 1}` : `Days ${i * 5 + 1}–${(i + 1) * 5}`;
    const bucketMultiplier = horizon === "7d" ? 1 : 5;
    // Deterministic wave for weekday/weekend or mid-month peaks
    const wave = 1 + 0.08 * Math.sin((i + 1) * 0.9) + (i === pointsCount - 2 ? 0.07 : 0);
    const supplyWave = 1 + 0.04 * Math.cos(i * 0.7);

    const baselineDemandKg = Math.round(baseDaily * bucketMultiplier * wave);
    const predictedDemandKg = Math.round(baselineDemandKg * demandFactor);
    const regionalSupplyKg = Math.round(baseDaily * bucketMultiplier * 0.93 * supplyWave * supplyFactor);

    totalBaseline += baselineDemandKg;
    totalDemand += predictedDemandKg;
    totalSupply += regionalSupplyKg;

    series.push({
      label,
      predictedDemandKg,
      regionalSupplyKg,
      baselineDemandKg,
    });
  }

  const netGapKg = totalSupply - totalDemand; // negative = shortage
  const absRatio = totalDemand > 0 ? Math.abs(netGapKg) / totalDemand : 0;
  const status: "Shortage" | "Balanced" | "Surplus" =
    netGapKg < 0 && absRatio > 0.06 ? "Shortage" : netGapKg > 0 && absRatio > 0.06 ? "Surplus" : "Balanced";

  const percentChange = totalBaseline > 0 ? Math.round(((totalDemand - totalBaseline) / totalBaseline) * 100) : 0;

  return {
    crop,
    region,
    horizon,
    scenario,
    series,
    totalPredictedDemandKg: totalDemand,
    currentRegionalSupplyKg: totalSupply,
    netGapKg,
    status,
    percentChange,
    recommendedHubs: REGION_HUBS[region],
  };
}

export function generatePricePrediction(
  crop: ForecastCrop,
  region: ForecastRegion,
  grade: QualityGrade,
  liveReferencePricePerKg?: number | null
): PricePredictionResult {
  const gradeMult = grade === "Organic Certified" ? 1.24 : grade === "Grade A" ? 1.08 : 0.92;
  const regionMult =
    region === "Indore" ? 1.07 : region === "Nagpur" ? 1.05 : region === "Bhopal" ? 1.0 : region === "Jabalpur" ? 0.97 : 0.94;

  const simulatedBaseline = Math.round(BASE_PRICES[crop] * gradeMult * regionMult);
  const currentReferencePrice =
    liveReferencePricePerKg && liveReferencePricePerKg > 0
      ? Math.round(liveReferencePricePerKg * (grade === "Organic Certified" ? 1.15 : 1))
      : simulatedBaseline;

  // Deterministic trend direction per crop
  const cropGrowthBias: Record<ForecastCrop, number> = {
    Tomato: 0.14,
    Onion: 0.11,
    Potato: -0.04,
    Wheat: 0.06,
    Soybean: 0.09,
    Banana: -0.02,
  };
  const bias = cropGrowthBias[crop];

  const predicted7dPrice = Math.max(8, Math.round(currentReferencePrice * (1 + bias * 0.65)));
  const predicted14dPrice = Math.max(8, Math.round(currentReferencePrice * (1 + bias)));
  const spread = Math.max(2, Math.round(predicted7dPrice * 0.1));
  const minRange = Math.max(5, predicted7dPrice - spread);
  const maxRange = predicted7dPrice + spread;

  const confidencePct = crop === "Wheat" || crop === "Soybean" ? 91 : crop === "Potato" ? 88 : 84;
  const expectedGainPct = Math.round(((predicted7dPrice - currentReferencePrice) / currentReferencePrice) * 100);
  const sellingWindow: "Sell Now" | "Hold 4–6 Days" = expectedGainPct >= 5 ? "Hold 4–6 Days" : "Sell Now";

  const trajectory: PricePoint[] = [];
  // 5 historical days (-14d to Today) + 2 future checkpoints (+7d, +14d)
  const histOffsets = [-0.07, -0.05, -0.02, -0.01, 0];
  const histLabels = ["-14d", "-10d", "-7d", "-3d", "Today"];
  histOffsets.forEach((off, idx) => {
    const val = Math.max(5, Math.round(currentReferencePrice * (1 + off)));
    trajectory.push({
      dayLabel: histLabels[idx],
      historicalPrice: val,
      predictedPrice: idx === histOffsets.length - 1 ? val : null,
      lowerBound: idx === histOffsets.length - 1 ? val : null,
      upperBound: idx === histOffsets.length - 1 ? val : null,
    });
  });

  trajectory.push({
    dayLabel: "+7d",
    historicalPrice: null,
    predictedPrice: predicted7dPrice,
    lowerBound: minRange,
    upperBound: maxRange,
  });
  trajectory.push({
    dayLabel: "+14d",
    historicalPrice: null,
    predictedPrice: predicted14dPrice,
    lowerBound: Math.max(5, predicted14dPrice - spread - 1),
    upperBound: predicted14dPrice + spread + 1,
  });

  const cities = [
    { city: "Bhopal", mult: 1.0, demandLevel: "High" as const },
    { city: "Indore", mult: 1.08, demandLevel: "High" as const },
    { city: "Sagar", mult: 0.94, demandLevel: "Moderate" as const },
    { city: "Ujjain", mult: 1.02, demandLevel: "Moderate" as const },
    { city: "Nashik", mult: 1.05, demandLevel: "Stable" as const },
  ];

  const cityComparison: CityPriceRow[] = cities.map((c) => {
    const ref = Math.round(BASE_PRICES[crop] * gradeMult * c.mult);
    const p7 = Math.round(ref * (1 + bias * 0.65));
    const spreadPct = Math.round(((p7 - ref) / ref) * 100);
    return {
      city: c.city,
      referencePrice: ref,
      predicted7d: p7,
      spreadPct,
      demandLevel: c.demandLevel,
    };
  });

  return {
    crop,
    region,
    grade,
    currentReferencePrice,
    predicted7dPrice,
    predicted14dPrice,
    minRange,
    maxRange,
    confidencePct,
    sellingWindow,
    expectedGainPct,
    trajectory,
    cityComparison,
  };
}

export interface RfqMatchCandidate {
  listing: CropListing;
  matchScore: number;
  canFulfillFull: boolean;
  priceDiffPerKg: number;
}

export function matchRfqToListings(
  rfq: Pick<BulkRFQ, "cropName" | "category" | "quantityKg" | "targetPricePerKg">,
  listings: CropListing[]
): RfqMatchCandidate[] {
  const query = rfq.cropName.trim().toLowerCase();

  return listings
    .filter((l) => {
      const cropMatches =
        l.cropName.toLowerCase().includes(query) ||
        query.includes(l.cropName.toLowerCase()) ||
        l.category === rfq.category;
      return cropMatches && l.stockKg > 0;
    })
    .map((l) => {
      const nameExact = l.cropName.toLowerCase().includes(query) ? 40 : 15;
      const stockRatio = Math.min(1, l.stockKg / Math.max(1, rfq.quantityKg));
      const stockScore = Math.round(stockRatio * 30);
      const priceDiffPerKg = l.bulkPricePerKg - rfq.targetPricePerKg;
      const priceScore = priceDiffPerKg <= 0 ? 20 : Math.max(0, 20 - priceDiffPerKg * 2);
      const distanceScore = Math.max(0, 10 - Math.floor(l.distanceKm / 20));
      const matchScore = Math.min(99, nameExact + stockScore + priceScore + distanceScore);

      return {
        listing: l,
        matchScore,
        canFulfillFull: l.stockKg >= rfq.quantityKg,
        priceDiffPerKg,
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);
}

export function optimizeLogisticsRoutes(
  orders: Order[],
  listings: CropListing[],
  deliveryPartners: UserAccount[]
): DeliveryRoute[] {
  const activeOrders = orders.filter(
    (o) => o.status !== "Cancelled" && o.status !== "Rejected"
  );

  // Group orders by target delivery city for multi-farmer pickup consolidation
  const grouped = new Map<string, Order[]>();
  for (const order of activeOrders) {
    const cityKey = order.deliveryCity || "Bhopal";
    const list = grouped.get(cityKey) ?? [];
    list.push(order);
    grouped.set(cityKey, list);
  }

  const routes: DeliveryRoute[] = [];
  let idx = 0;

  for (const [targetCity, cityOrders] of grouped.entries()) {
    const partner =
      deliveryPartners[idx % Math.max(1, deliveryPartners.length)] ?? {
        id: "del-1",
        name: "Vikram Logistics Fleet",
        vehicleInfo: "Tata Ace Refrigerated (1.5T)",
      };

    const pickupMap = new Map<string, { city: string; sellerName: string; loadKg: number; completed: boolean; orderId: string }>();
    let totalLoadKg = 0;
    let totalFee = 0;

    for (const order of cityOrders) {
      totalFee += order.logisticsFee;
      for (const item of order.items) {
        const listing = listings.find((l) => l.id === item.listingId);
        const city = item.sellerLocation || listing?.location || "Sehore";
        const key = `${item.sellerName}-${city}`;
        const existing = pickupMap.get(key);
        const isPicked =
          order.status === "Picked Up from Farm" ||
          order.status === "In Transit" ||
          order.status === "Delivered";
        totalLoadKg += item.quantityKg;
        if (existing) {
          existing.loadKg += item.quantityKg;
          existing.completed = existing.completed && isPicked;
        } else {
          pickupMap.set(key, {
            city,
            sellerName: item.sellerName,
            loadKg: item.quantityKg,
            completed: isPicked,
            orderId: order.id,
          });
        }
      }
    }

    const stops: RouteStop[] = [];
    let stopNum = 1;
    for (const [, p] of pickupMap.entries()) {
      const coords = getCityCoords(p.city);
      stops.push({
        id: `stop-${idx}-${stopNum++}`,
        type: "pickup",
        label: `Pickup: ${p.sellerName}`,
        city: p.city,
        x: coords.x,
        y: coords.y,
        loadKg: p.loadKg,
        completed: p.completed,
        orderId: p.orderId,
      });
    }

    const dropCoords = getCityCoords(targetCity);
    // Order pickups from farthest to closest to targetCity so the route sweeps naturally inward
    stops.sort((a, b) => {
      const da = Math.hypot(a.x - dropCoords.x, a.y - dropCoords.y);
      const db = Math.hypot(b.x - dropCoords.x, b.y - dropCoords.y);
      return db - da;
    });

    const lastPickup = stops[stops.length - 1];
    const hubCoords = {
      x: Math.round(((lastPickup?.x ?? 250) + dropCoords.x) / 2),
      y: Math.round(((lastPickup?.y ?? 230) + dropCoords.y) / 2),
    };

    if (stops.length > 1) {
      stops.push({
        id: `stop-${idx}-hub`,
        type: "hub",
        label: `Consolidation Hub (${targetCity} Corridor)`,
        city: targetCity,
        x: hubCoords.x,
        y: hubCoords.y,
        loadKg: totalLoadKg,
        completed: cityOrders.some((o) => o.status === "In Transit" || o.status === "Delivered"),
      });
    }

    stops.push({
      id: `stop-${idx}-drop`,
      type: "dropoff",
      label: `Buyer Drop Zone: ${targetCity}`,
      city: targetCity,
      x: dropCoords.x,
      y: dropCoords.y,
      loadKg: totalLoadKg,
      completed: cityOrders.every((o) => o.status === "Delivered"),
    });

    // Calculate total route distance across stop sequence
    let totalDistanceKm = 0;
    for (let i = 1; i < stops.length; i++) {
      const dx = stops[i].x - stops[i - 1].x;
      const dy = stops[i].y - stops[i - 1].y;
      totalDistanceKm += Math.max(12, Math.round(Math.hypot(dx, dy) * 0.42));
    }
    if (totalDistanceKm === 0) totalDistanceKm = 34;

    const pickupCount = pickupMap.size;
    const unbundledDistance = totalDistanceKm * Math.max(1, pickupCount * 0.78);
    const unbundledFee = Math.round(totalFee * (1.28 + pickupCount * 0.12));
    const consolidatedFee = Math.max(80, Math.round(totalFee));
    const co2SavedKg = Math.max(4, Math.round((unbundledDistance - totalDistanceKm) * 0.24));

    const allDelivered = cityOrders.every((o) => o.status === "Delivered");
    const anyActive = cityOrders.some(
      (o) =>
        o.status === "Assigned" ||
        o.status === "Picked Up from Farm" ||
        o.status === "In Transit"
    );

    routes.push({
      id: `route-${targetCity.toLowerCase().replace(/\s+/g, "-")}`,
      clusterName: `${targetCity} Multi-Farm Cluster`,
      deliveryPartnerId: partner.id,
      deliveryPartnerName: partner.name,
      vehicleType: partner.vehicleInfo || "Refrigerated Mini-Truck (1.5T)",
      targetCity,
      stops,
      totalDistanceKm,
      estimatedMinutes: Math.round(totalDistanceKm * 1.45 + pickupCount * 15),
      consolidatedFee,
      unbundledFee,
      co2SavedKg,
      status: allDelivered ? "Completed" : anyActive ? "Active" : "Scheduled",
      orderIds: cityOrders.map((o) => o.id),
    });

    idx++;
  }

  return routes;
}

export function validateListingInput(input: {
  cropName: string;
  stockKg: number;
  pricePerKg: number;
  bulkPricePerKg: number;
  harvestDate: string;
  location: string;
}): string | null {
  if (!input.cropName.trim()) return "Crop name is required.";
  if (!Number.isFinite(input.stockKg) || input.stockKg <= 0) {
    return "Available stock (kg) must be greater than 0.";
  }
  if (!Number.isFinite(input.pricePerKg) || input.pricePerKg <= 0) {
    return "Retail price per kg must be greater than 0.";
  }
  if (!Number.isFinite(input.bulkPricePerKg) || input.bulkPricePerKg <= 0) {
    return "Bulk price per kg must be greater than 0.";
  }
  if (!input.harvestDate.trim()) return "Harvest date is required.";
  if (!input.location.trim()) return "Farm location is required.";
  return null;
}

export function validateRfqInput(input: {
  cropName: string;
  quantityKg: number;
  targetPricePerKg: number;
  deliveryLocation: string;
  requiredByDate: string;
}): string | null {
  if (!input.cropName.trim()) return "Required crop name is required.";
  if (!Number.isFinite(input.quantityKg) || input.quantityKg < 20) {
    return "Bulk RFQ quantity must be at least 20 kg.";
  }
  if (!Number.isFinite(input.targetPricePerKg) || input.targetPricePerKg <= 0) {
    return "Target price per kg must be greater than 0.";
  }
  if (!input.deliveryLocation.trim()) return "Delivery city/location is required.";
  if (!input.requiredByDate.trim()) return "Required by date is required.";
  return null;
}
