export type UserRole = 'EMPLOYEE' | 'MANAGER' | 'FINANCE';

export type TemplateType =
  | 'TRAVEL_EXPENSE'
  | 'TRAVEL_REQUEST'
  | 'PERSONAL_LOAN'
  | 'DAILY_EXPENSE'
  | 'PETTY_CASH'
  | 'TEAM_BUILDING_EXPENSE'
  | 'TEAM_BUILDING_REQUEST';

export type ExpenseCategory = 'PERSONAL' | 'DEPARTMENT';

export type DocumentStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'PENDING_PAYMENT'
  | 'COMPLETED'
  | 'REJECTED';

export type DocumentListScope =
  | 'mine'
  | 'pending_approval'
  | 'requests'
  | 'to_print'
  | 'cc_me'
  | 'to_pay'
  | 'completed'
  | 'approved_by_me'
  | 'trash';

export interface UserInfo {
  id: string;
  username: string;
  name: string;
  department: string;
  title: string;
  role: UserRole;
  phone?: string;
  email?: string;
  walletBalance: string;
  bankCardJson?: {
    bankName?: string;
    cardNoTail?: string;
    holderName?: string;
  };
}

export interface DemoAccount {
  id: string;
  username: string;
  name: string;
  department: string;
  title: string;
  role: UserRole;
}

export interface DocumentItem {
  id: string;
  docNo: string;
  templateType: TemplateType;
  templateLabel: string;
  category: ExpenseCategory;
  title: string;
  amount: string;
  status: DocumentStatus;
  statusLabel: string;
  applicantId: string;
  currentApproverId?: string | null;
  ccUserIds: string[];
  formData: Record<string, any>;
  isPrinted: boolean;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  applicant?: {
    id: string;
    name: string;
    department: string;
    title: string;
  };
  currentApprover?: {
    id: string;
    name: string;
    role: UserRole;
  } | null;
  invoices?: InvoiceItem[];
  approvalLogs?: ApprovalLogItem[];
}

export interface ApprovalLogItem {
  id: string;
  documentId: string;
  approverId: string;
  action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'PAY';
  actionLabel: string;
  comment?: string;
  createdAt: string;
  approver: {
    id: string;
    name: string;
    role: UserRole;
    title: string;
  };
}

export type InvoiceType =
  | 'E_VAT_NORMAL'
  | 'E_VAT_SPECIAL'
  | 'TRAIN_TICKET'
  | 'RIDE_ITINERARY';

export interface InvoiceItem {
  id: string;
  invoiceNo: string;
  invoiceCode?: string;
  invoiceType: InvoiceType;
  invoiceTypeLabel: string;
  sellerName: string;
  sellerTaxNo?: string;
  amount: string;
  invoiceDate: string;
  status: 'UNUSED' | 'IN_USE' | 'REIMBURSED';
  statusLabel: string;
  documentId?: string | null;
}

export interface QuickNoteItem {
  id: string;
  expenseType: string;
  amount: string;
  occurredAt: string;
  remark?: string;
  convertedDocId?: string | null;
}

export interface ShortcutConfig {
  key: 'requests' | 'to_print' | 'cc_me' | 'to_pay';
  label: string;
  enabled: boolean;
}

export interface ProfileOverview {
  user: UserInfo;
  config: {
    shortcuts: ShortcutConfig[];
    invoiceTitle: {
      companyName?: string;
      taxNo?: string;
      address?: string;
      phone?: string;
      bankName?: string;
      bankAccount?: string;
    };
    yishangCard: {
      cardNo?: string;
      status?: string;
      monthlyLimit?: string;
      availableLimit?: string;
    };
    delegation: {
      enabled?: boolean;
      delegateUserId?: string | null;
      delegateUserName?: string;
      startDate?: string;
      endDate?: string;
    };
    repayments: Array<{
      id: string;
      loanDocNo: string;
      amount: string;
      repaidAt: string;
      method: string;
      status: string;
    }>;
  };
}

export interface TravelOrderItem {
  id: string;
  orderType: 'FLIGHT' | 'HOTEL' | 'TRAIN' | 'CONSULTATION';
  title: string;
  amount: string;
  status: string;
  detailJson: Record<string, any>;
  createdAt: string;
}

export interface PersonalReportData {
  range: string;
  startDate: string;
  endDate: string;
  trend: Array<{
    label: string;
    inProgress: number;
    completed: number;
  }>;
  distribution: {
    totalAmount: string;
    totalCount: number;
    items: Array<{
      type: TemplateType;
      label: string;
      amount: string;
      numericAmount: number;
      count: number;
      percentage: number;
    }>;
  };
  details: Array<{
    id: string;
    docNo: string;
    title: string;
    templateLabel: string;
    amount: string;
    status: DocumentStatus;
    createdAt: string;
  }>;
}

export interface BudgetReportData {
  range: string;
  items: Array<{
    id: string;
    scopeType: 'DEPARTMENT' | 'PERSONAL';
    scopeLabel: string;
    scopeName: string;
    period: string;
    totalAmount: string;
    usedAmount: string;
    frozenAmount: string;
    remainingAmount: string;
    usageRate: number;
  }>;
}

export interface AiPrefillPayload {
  templateType: TemplateType;
  category: ExpenseCategory;
  label: string;
  title: string;
  amount: string;
  amountBreakdown?: string;
  city: string;
  startDate: string;
  endDate: string;
  reason: string;
}

export interface AiTrainItem {
  train_no: string;
  from_station: string;
  to_station: string;
  depart_time: string;
  arrive_time: string;
  duration: string;
  duration_min?: number;
  second_class: string;
  first_class: string;
  business_class?: string;
  second_price?: string;
  first_price?: string;
  business_price?: string;
  has_second_ticket?: boolean;
  is_overnight?: boolean;
}

export interface AiTrainQueryResult {
  status: string;
  source?: string;
  from_city?: string;
  to_city?: string;
  travel_date?: string;
  total_count?: number;
  reason?: string;
  fallback_hint?: string;
  policy_hint?: string;
  items?: AiTrainItem[];
}

export interface AiItineraryLeg {
  status: string;
  source?: string;
  travel_date?: string;
  total_candidates?: number;
  all_sold_out?: boolean;
  primary?: AiTrainItem | null;
  reason_tags?: string[];
  alternatives?: AiTrainItem[];
  note?: string;
  policy_hint?: string;
}

export interface AiHotelItem {
  id: string;
  hotelName: string;
  area: string;
  roomType: string;
  corpPrice: string;
  breakfastIncluded: boolean;
  distanceNote: string;
  bookingChannel: string;
}

export interface AiLocalTransitData {
  status: string;
  source?: string;
  from_place?: string;
  to_place?: string;
  distance_km?: number;
  duration_min?: number;
  taxi_cost?: string;
  reason?: string;
}

export interface AiRecommendedItinerary {
  outbound?: AiItineraryLeg | null;
  local_transit?: AiLocalTransitData | null;
  accommodation?: {
    hotel_limit?: string | null;
    recommended?: AiHotelItem | null;
    alternatives?: AiHotelItem[];
    note?: string;
  } | null;
  return_trip?: AiItineraryLeg | null;
  weather?: AiWeatherData | null;
}

export interface AiWeatherData {
  status: string;
  source?: string;
  city?: string;
  reason?: string;
  fallback_hint?: string;
  casts?: Array<{
    date: string;
    dayweather: string;
    nightweather: string;
    daytemp: string;
    nighttemp: string;
    rain_prob?: number;
  }>;
}

export interface AiWeatherCardData {
  city: string;
  start_date?: string;
  end_date?: string;
  weather: AiWeatherData;
}

export interface AiTripPlanData {
  view_mode?: 'itinerary' | 'lookup';
  included_sections?: string[];
  from_city?: string;
  dest_city: string;
  start_date?: string;
  end_date?: string;
  standard?: {
    rankLabel: string;
    cityTier: string;
    trainSeat: string;
    flightClass: string;
    hotelLimit: string;
    mealAllowance: string;
  } | null;
  hotels?: AiHotelItem[] | null;
  weather?: AiWeatherData | null;
  train?: AiTrainQueryResult | null;
  return_train?: AiTrainQueryResult | null;
  local_transit?: AiLocalTransitData | null;
  recommended_itinerary?: AiRecommendedItinerary | null;
}

export interface AiFinanceSummaryData {
  period: string;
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

export type AiCardItem =
  | { card_type: 'trip_plan'; title: string; data: AiTripPlanData }
  | { card_type: 'weather'; title: string; data: AiWeatherCardData }
  | { card_type: 'prefill_document'; title: string; data: AiPrefillPayload }
  | { card_type: 'finance_summary'; title: string; data: AiFinanceSummaryData };

export interface AiCitationItem {
  id: string;
  source: 'L2_FAQ' | 'L3_DOC';
  title: string;
  system_tag: string;
  source_url?: string | null;
  score: number;
}

export interface AiMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  images?: string[];
  cards?: AiCardItem[];
  citations?: AiCitationItem[];
  createdAt?: string;
}

export interface AiConversationItem {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiFaqItem {
  id: string;
  question: string;
  answer: string;
  systemTag: string;
  keywords: string;
  priority: number;
  createdBy: string;
  updatedAt: string;
}
