import type { ForecastCrop } from "../types/agri";

export interface AgmarknetRawRecord {
  state?: string;
  district?: string;
  market?: string;
  commodity?: string;
  variety?: string;
  grade?: string;
  arrival_date?: string;
  min_price?: string | number;
  max_price?: string | number;
  modal_price?: string | number;
  arrivals_tonnes?: string | number;
}

export interface MandiPriceRecord {
  id: string;
  source: "agmarknet" | "enam";
  state: string;
  district: string;
  market: string;
  commodity: string;
  variety: string;
  grade: string;
  arrivalDate: string;
  minPricePerQuintal: number;
  maxPricePerQuintal: number;
  modalPricePerQuintal: number;
  minPricePerKg: number;
  maxPricePerKg: number;
  modalPricePerKg: number;
  arrivalsTonnes?: number;
}

export interface MandiApiResponse {
  configured: boolean;
  sourcesActive: Array<"agmarknet" | "enam">;
  commodity: string;
  district?: string;
  records: MandiPriceRecord[];
  averageModalPerKg: number | null;
  fetchedAt: string;
  message?: string;
  error?: string;
}

const AGMARKNET_COMMODITY_MAP: Record<ForecastCrop, string> = {
  Tomato: "Tomato",
  Onion: "Onion",
  Potato: "Potato",
  Wheat: "Wheat",
  Soybean: "Soyabean",
  Banana: "Banana",
};

export function mapCropToAgmarknetCommodity(crop: string): string {
  const lower = crop.toLowerCase();
  if (lower.includes("tomato")) return "Tomato";
  if (lower.includes("onion")) return "Onion";
  if (lower.includes("potato")) return "Potato";
  if (lower.includes("wheat")) return "Wheat";
  if (lower.includes("soy")) return "Soyabean";
  if (lower.includes("banana")) return "Banana";
  if (lower.includes("mango")) return "Mango";
  return AGMARKNET_COMMODITY_MAP[crop as ForecastCrop] ?? crop;
}

export function quintalToKgPrice(pricePerQuintal: string | number | undefined): number {
  const numeric = Number(pricePerQuintal);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  return Math.round((numeric / 100) * 10) / 10;
}

export function normalizeAgmarknetRecord(
  raw: AgmarknetRawRecord,
  index: number,
  source: "agmarknet" | "enam" = "agmarknet"
): MandiPriceRecord | null {
  const modalQ = Number(raw.modal_price);
  if (!Number.isFinite(modalQ) || modalQ <= 0) return null;

  const minQ = Number(raw.min_price);
  const maxQ = Number(raw.max_price);
  const validMinQ = Number.isFinite(minQ) && minQ > 0 ? minQ : modalQ;
  const validMaxQ = Number.isFinite(maxQ) && maxQ > 0 ? maxQ : modalQ;
  const arrivals = Number(raw.arrivals_tonnes);

  return {
    id: `${source}-${raw.market || "mandi"}-${raw.arrival_date || "today"}-${index}`,
    source,
    state: (raw.state || "Unknown").trim(),
    district: (raw.district || "Unknown").trim(),
    market: (raw.market || "APMC Mandi").trim(),
    commodity: (raw.commodity || "Commodity").trim(),
    variety: (raw.variety || "Standard").trim(),
    grade: (raw.grade || "FAQ").trim(),
    arrivalDate: (raw.arrival_date || new Date().toISOString().slice(0, 10)).trim(),
    minPricePerQuintal: Math.round(validMinQ),
    maxPricePerQuintal: Math.round(validMaxQ),
    modalPricePerQuintal: Math.round(modalQ),
    minPricePerKg: quintalToKgPrice(validMinQ),
    maxPricePerKg: quintalToKgPrice(validMaxQ),
    modalPricePerKg: quintalToKgPrice(modalQ),
    arrivalsTonnes: Number.isFinite(arrivals) && arrivals > 0 ? arrivals : undefined,
  };
}

export function computeAverageModalPerKg(records: MandiPriceRecord[]): number | null {
  const valid = records.filter((r) => r.modalPricePerKg > 0);
  if (valid.length === 0) return null;
  const total = valid.reduce((sum, r) => sum + r.modalPricePerKg, 0);
  return Math.round((total / valid.length) * 10) / 10;
}

export function getListingMandiComparison(
  listingPricePerKg: number,
  mandiModalPerKg: number | null
): {
  mandiModalPerKg: number;
  savingsPerKg: number;
  label: string;
} | null {
  if (!mandiModalPerKg || mandiModalPerKg <= 0) return null;
  const savingsPerKg = Math.round((mandiModalPerKg - listingPricePerKg) * 10) / 10;
  if (savingsPerKg > 0) {
    return {
      mandiModalPerKg,
      savingsPerKg,
      label: `APMC Modal ₹${mandiModalPerKg}/kg · Save ₹${savingsPerKg}/kg`,
    };
  }
  if (savingsPerKg === 0) {
    return {
      mandiModalPerKg,
      savingsPerKg: 0,
      label: `Matches APMC Modal ₹${mandiModalPerKg}/kg`,
    };
  }
  return {
    mandiModalPerKg,
    savingsPerKg,
    label: `APMC Modal ₹${mandiModalPerKg}/kg`,
  };
}
