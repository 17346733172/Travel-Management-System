export type IntentType = "policy_qa" | "trip_plan" | "prefill_form" | "finance_query" | "chitchat";
export type TripNeedType = "weather" | "standard" | "hotel" | "train" | "transit";

export interface HistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface UserContext {
  user_id: string;
  username?: string;
  name?: string;
  department?: string;
  title?: string;
  role?: string;
  base_city?: string;
  current_time?: string;
}

export interface AgentChatRequest {
  conversation_id?: string | null;
  message: string;
  images?: string[];
  history?: HistoryMessage[];
  user_context: UserContext;
}

export interface VisionExtractResult {
  has_image: boolean;
  system: string;
  page_title: string;
  error_msg: string;
  readonly_fields: string[];
  summary: string;
  vision_available: boolean;
}

export interface CitationItem {
  id: string;
  source: "L2_FAQ" | "L3_DOC";
  title: string;
  system_tag: string;
  source_url: string | null;
  score: number;
}

export interface WeatherCast {
  date: string;
  dayweather: string;
  nightweather: string;
  daytemp: string;
  nighttemp: string;
  rain_prob?: number;
}

export interface WeatherResult {
  status: "ok" | "past_date" | "out_of_range" | "unavailable" | string;
  source?: string;
  city?: string;
  adcode?: string;
  location?: string;
  reason?: string;
  fallback_hint?: string;
  casts?: WeatherCast[];
}

export interface TravelStandardInfo {
  rankCode?: string;
  rankLabel: string;
  cityTier: string;
  trainSeat: string;
  flightClass: string;
  hotelLimit: string;
  mealAllowance: string;
  remark?: string | null;
}

export interface TravelStandardResponse {
  found: boolean;
  isOverseas?: boolean;
  cityTier?: string;
  reason?: string;
  error?: string;
  user?: {
    name: string;
    department: string;
    title: string;
    role: string;
  };
  standard?: TravelStandardInfo;
}

export interface CorpHotelItem {
  id: string;
  city?: string;
  area: string;
  hotelName: string;
  roomType: string;
  corpPrice: string;
  breakfastIncluded: boolean;
  distanceNote: string;
  bookingChannel: string;
  remark?: string | null;
}

export interface CorpHotelsResponse {
  city: string;
  count: number;
  items: CorpHotelItem[];
  isOverseas?: boolean;
  error?: string;
}

export interface TrainItem {
  train_no: string;
  from_station: string;
  to_station: string;
  depart_time: string;
  arrive_time: string;
  duration: string;
  duration_min: number;
  second_class: string;
  first_class: string;
  business_class: string;
  second_price: string;
  first_price: string;
  business_price: string;
  has_second_ticket: boolean;
  is_overnight: boolean;
}

export interface TrainQueryResult {
  status: "ok" | "same_city" | "past_date" | "out_of_range" | "unavailable" | string;
  source?: string;
  from_city?: string;
  to_city?: string;
  travel_date?: string;
  total_count?: number;
  reason?: string;
  fallback_hint?: string;
  policy_hint?: string;
  items: TrainItem[];
}

export interface LocalTransitResult {
  status: "ok" | "unavailable" | string;
  source?: string;
  from_place?: string;
  to_place?: string;
  distance_km?: number;
  duration_min?: number;
  taxi_cost?: string;
  reason?: string;
}

export interface RecommendedLeg {
  status: string;
  source: string;
  travel_date: string;
  policy_hint: string;
  total_candidates: number;
  all_sold_out: boolean;
  primary: TrainItem | null;
  reason_tags: string[];
  alternatives: TrainItem[];
  note: string;
}

export interface RecommendedItinerary {
  outbound: RecommendedLeg | null;
  local_transit: LocalTransitResult | null;
  accommodation: {
    hotel_limit?: string | null;
    recommended: CorpHotelItem | null;
    alternatives: CorpHotelItem[];
    note: string;
  } | null;
  return_trip: RecommendedLeg | null;
  weather: WeatherResult | null;
}

export interface TripQueryResult {
  missing_city: boolean;
  message?: string;
  view_mode?: "itinerary" | "lookup";
  trip_needs: TripNeedType[];
  from_city?: string;
  dest_city?: string;
  standard?: TravelStandardResponse | null;
  hotels?: CorpHotelsResponse | null;
  weather?: WeatherResult | null;
  train?: TrainQueryResult | null;
  return_train?: TrainQueryResult | null;
  local_transit?: LocalTransitResult | null;
  recommended_itinerary?: RecommendedItinerary | null;
  card?: CardItem | null;
}

export interface PrefillPayload {
  templateType: string;
  category: "PERSONAL" | "DEPARTMENT";
  label: string;
  title: string;
  amount: string;
  amountBreakdown?: string;
  city: string;
  startDate: string;
  endDate: string;
  reason: string;
}

export interface PrefillResult {
  prefill?: PrefillPayload;
  card?: CardItem;
}

export interface FinanceSummaryData {
  period: string;
  user: {
    name: string;
    department: string;
    title: string;
  };
  budgets: Array<{
    scopeType: string;
    scopeLabel: string;
    scopeName: string;
    totalAmount: string;
    usedAmount: string;
    frozenAmount: string;
    remainingAmount: string;
  }>;
  unusedInvoices: {
    count: number;
    totalAmount: string;
    items: Array<{
      id: string;
      invoiceNo: string;
      sellerName: string;
      amount: string;
      invoiceDate: string;
    }>;
  };
  pendingDocuments: Array<{
    id: string;
    docNo: string;
    title: string;
    templateLabel: string;
    amount: string;
    statusLabel: string;
  }>;
}

export type CardType = "trip_plan" | "weather" | "prefill_document" | "finance_summary";

export interface CardItem {
  card_type: CardType;
  title: string;
  data: Record<string, any>;
}

export interface RouteDecision {
  intents: IntentType[];
  trip_needs: TripNeedType[];
  rewritten_query: string;
  system_tag: string | null;
  from_city: string;
  dest_city: string;
  transit_origin: string;
  dest_address: string;
  start_date: string;
  end_date: string;
  is_round_trip: boolean | null;
  reason: string;
  amount: string;
  template_type: string;
  is_admin_correction?: boolean;
}

export type SseEmitFn = (event: string, data: unknown) => void;
