export const STATUSES = [
  "Submitted", "Awaiting Payment", "Payment Confirmed", "Under Review", "Awaiting Customer Information", "Assigned",
  "In Progress", "Submitted to Relevant Authority", "Awaiting External Authority", "Completed", "Rejected", "Cancelled",
  "Refunded", "Escalated",
] as const;
export type Status = (typeof STATUSES)[number];
export type Tone = "neutral" | "action" | "progress" | "done" | "stopped";

export interface Category { id: string; name: string; icon: string; blurb: string; services: string[]; departmentId?: string | null; description?: string | null; }
export interface ServiceItem {
  id?: string; slug: string; name: string; categoryId: string; description?: string | null;
  detailedDescription?: string | null; requirementsSummary?: string | null;
  ehudumaFee?: number | null; ehudumaFeeNote?: string | null; paymentUpfront?: boolean;
  officialFee?: number | null; officialFeeNote?: string | null; thirdPartyFee?: number | null; thirdPartyFeeNote?: string | null;
  handlingTime?: string | null; authorityDisclaimer?: string | null; featured?: boolean; availability?: "available" | "limited" | "unavailable";
  seoTitle?: string | null; seoDescription?: string | null; createdAt?: string; isBuiltin?: boolean;
}
export interface FormField {
  id: string; service_id: string | null; category_id: string | null; key: string; label: string;
  field_type: "text" | "textarea" | "number" | "date" | "select" | "checkbox" | "email" | "phone" | "country" | "county";
  options: string[]; required: boolean; help_text: string | null; placeholder: string | null; max_length: number; sort_order: number; active: boolean;
}
export interface Requirement { id: string; service_id: string; kind: "document" | "requirement" | "eligibility"; label: string; details: string | null; required: boolean; sort_order: number; }

export interface SubmitResult { ref: string; status: Status; assistance_fee: number | null; payment_required: boolean; tracking_token: string; }
export interface TrackSummary { ref: string; service: string; status: Status; next_action: string; tone: Tone; created_at: string; updated_at: string; }

export interface TimelineEntry { at: string; type: string; from: Status | null; to: Status | null; by: string; comment: string | null; }
export interface TicketMessage { id: number; at: string; from: "customer" | "staff" | "system"; by: string; body: string; }
export interface TicketDocument { id: string; name: string; kind: string; size: number; at: string; status: string; }
export interface CustomerTicket {
  id: string; ref: string; service: string; category: string; subject: string | null; status: Status; tone: Tone; next_action: string;
  is_open: boolean; priority: string; payment_status: string; assistance_fee: number | null; fee_note: string | null;
  department: string | null; agent: string | null; latest_comment: string | null; outstanding_requirements: string | null;
  created_at: string; updated_at: string; expected_response_at: string | null; completed_at: string | null;
  timeline: TimelineEntry[]; messages: TicketMessage[]; documents: TicketDocument[];
  can_review: boolean; can_pay: boolean; can_upload: boolean;
}

export interface TicketRow {
  id: string; ref: string; customer_name: string; customer_phone: string; customer_email: string | null; county: string | null;
  category_id: string | null; category_name: string; service_id: string | null; service_name: string; subject: string | null;
  status: Status; priority: "low" | "normal" | "high" | "urgent"; payment_status: string; assistance_fee: number | null;
  department_id: string | null; department_name: string | null; assigned_agent_id: string | null; agent_name: string | null;
  organization_id: string | null; source: string; created_at: string; updated_at: string; expected_response_at: string | null;
  completed_at: string | null; is_open: boolean; tone: Tone; is_overdue: boolean;
}
export interface StaffTicket {
  ticket: TicketRow; description: string; form_data: Record<string, unknown>; preferred_contact: string;
  outstanding_requirements: string | null; latest_comment: string | null; fee_note: string | null; customer_id: string; has_account: boolean;
  can_act: boolean; allowed_transitions: Status[];
  history: { id: number; event_type: string; from_status: string | null; to_status: string | null; actor_type: string; actor_label: string | null;
             public_comment: string | null; internal_note: string | null; created_at: string }[];
  notes: { at: string; body: string; by: string }[];
  messages: { id: number; sender_type: string; sender_label: string | null; body: string; created_at: string }[];
  assignments: { agent: string; at: string; accepted_at: string | null; ended: string | null; reason: string | null }[];
  documents: { id: string; original_name: string; kind: string; size_bytes: number; created_at: string; customer_visible: boolean; status: string; uploader_type: string }[];
  payments: { id: string; amount: number; status: string; receipt_number: string | null; mpesa_receipt: string | null; paid_at: string | null; created_at: string }[];
}

export interface Access {
  user_id: string; role: string; is_staff: boolean; mfa_required: boolean; permissions: string[];
  departments: { id: string; code: string; name: string }[]; full_name: string | null; display_name: string | null;
  phone: string | null; phone_verified: boolean; status: string;
}
