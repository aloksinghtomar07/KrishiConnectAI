export type UserRole =
  | "farmer"
  | "fpo"
  | "consumer"
  | "bulk_buyer"
  | "delivery"
  | "admin";

export type Language = "en" | "hi";

export type CropCategory =
  | "Vegetables"
  | "Fruits"
  | "Grains"
  | "Pulses"
  | "Spices";

export type QualityGrade = "Grade A" | "Grade B" | "Organic Certified";

export interface UserAccount {
  id: string;
  name: string;
  role: UserRole;
  phone: string;
  email: string;
  password?: string;
  location: string;
  district: string;
  verified: boolean;
  otpVerified: boolean;
  fpoName?: string;
  memberCount?: number;
  organizationName?: string;
  vehicleInfo?: string;
  rating: number;
  createdAt: string;
}

export interface CropListing {
  id: string;
  sellerId: string;
  sellerName: string;
  sellerRole: "farmer" | "fpo";
  cropName: string;
  category: CropCategory;
  stockKg: number;
  minBulkKg: number;
  pricePerKg: number;
  bulkPricePerKg: number;
  harvestDate: string;
  location: string;
  distanceKm: number;
  grade: QualityGrade;
  imageUrl: string;
  rating: number;
  reviewCount: number;
  isFpoConsolidated?: boolean;
  memberFarmersCount?: number;
  description?: string;
}

export interface BulkRFQ {
  id: string;
  buyerId: string;
  buyerName: string;
  buyerOrg: string;
  cropName: string;
  category: CropCategory;
  quantityKg: number;
  targetPricePerKg: number;
  deliveryLocation: string;
  requiredByDate: string;
  status: "Open" | "Matched" | "Fulfilled";
  matchedListingIds: string[];
  createdAt: string;
}

export interface CartItem {
  listingId: string;
  quantityKg: number;
  isBulkMode: boolean;
}

export type OrderStatus =
  | "Pending"
  | "Accepted"
  | "Assigned"
  | "Picked Up from Farm"
  | "In Transit"
  | "Delivered"
  | "Cancelled"
  | "Rejected";

export type PaymentMethod = "UPI" | "Card" | "COD";
export type PaymentStatus = "Paid" | "Pending COD" | "Refunded";

export interface OrderItem {
  listingId: string;
  cropName: string;
  sellerId: string;
  sellerName: string;
  sellerLocation: string;
  quantityKg: number;
  unitPricePerKg: number;
  lineTotal: number;
}

export interface OrderTimelineEntry {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface Order {
  id: string;
  buyerId: string;
  buyerName: string;
  buyerRole: "consumer" | "bulk_buyer";
  items: OrderItem[];
  produceSubtotal: number;
  logisticsFee: number;
  middlemanSaved: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  deliveryAddress: string;
  deliveryCity: string;
  deliveryPartnerId?: string;
  deliveryPartnerName?: string;
  routeClusterId?: string;
  rating?: number;
  reviewText?: string;
  createdAt: string;
  timeline: OrderTimelineEntry[];
}

export interface RouteStop {
  id: string;
  type: "pickup" | "hub" | "dropoff";
  label: string;
  city: string;
  x: number;
  y: number;
  loadKg: number;
  completed: boolean;
  orderId?: string;
}

export interface DeliveryRoute {
  id: string;
  clusterName: string;
  deliveryPartnerId: string;
  deliveryPartnerName: string;
  vehicleType: string;
  targetCity: string;
  stops: RouteStop[];
  totalDistanceKm: number;
  estimatedMinutes: number;
  consolidatedFee: number;
  unbundledFee: number;
  co2SavedKg: number;
  status: "Scheduled" | "Active" | "Completed";
  orderIds: string[];
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  targetTab?: AppTab;
}

export type AppTab =
  | "marketplace"
  | "farmer"
  | "forecast"
  | "pricing"
  | "logistics"
  | "admin";

export type ForecastCrop =
  | "Tomato"
  | "Onion"
  | "Potato"
  | "Wheat"
  | "Soybean"
  | "Banana";

export type ForecastRegion =
  | "Bhopal"
  | "Indore"
  | "Vidisha"
  | "Jabalpur"
  | "Nagpur";

export type ForecastHorizon = "7d" | "30d";
export type WeatherScenario =
  | "Normal"
  | "Heatwave"
  | "Heavy Monsoon"
  | "Festive Peak";

export interface ForecastPoint {
  label: string;
  predictedDemandKg: number;
  regionalSupplyKg: number;
  baselineDemandKg: number;
}

export interface DemandForecastResult {
  crop: ForecastCrop;
  region: ForecastRegion;
  horizon: ForecastHorizon;
  scenario: WeatherScenario;
  series: ForecastPoint[];
  totalPredictedDemandKg: number;
  currentRegionalSupplyKg: number;
  netGapKg: number;
  status: "Shortage" | "Balanced" | "Surplus";
  percentChange: number;
  recommendedHubs: string[];
}

export interface PricePoint {
  dayLabel: string;
  historicalPrice: number | null;
  predictedPrice: number | null;
  lowerBound: number | null;
  upperBound: number | null;
}

export interface CityPriceRow {
  city: string;
  referencePrice: number;
  predicted7d: number;
  spreadPct: number;
  demandLevel: "High" | "Moderate" | "Stable";
}

export interface PricePredictionResult {
  crop: ForecastCrop;
  region: string;
  grade: QualityGrade;
  currentReferencePrice: number;
  predicted7dPrice: number;
  predicted14dPrice: number;
  minRange: number;
  maxRange: number;
  confidencePct: number;
  sellingWindow: "Sell Now" | "Hold 4–6 Days";
  expectedGainPct: number;
  trajectory: PricePoint[];
  cityComparison: CityPriceRow[];
}

export interface PersistedAppState {
  version: number;
  currentUserId: string;
  language: Language;
  users: UserAccount[];
  listings: CropListing[];
  rfqs: BulkRFQ[];
  cart: CartItem[];
  orders: Order[];
  notifications: AppNotification[];
}
