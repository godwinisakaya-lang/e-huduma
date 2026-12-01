export const STATUSES = [
  "Received", "Under Review", "Awaiting Customer Information", "Awaiting Payment",
  "In Progress", "Submitted to Relevant Authority", "Completed", "Rejected", "Cancelled",
] as const;
export type Status = (typeof STATUSES)[number];

export interface Category { id: string; name: string; icon: string; blurb: string; services: string[]; }
export interface ServiceItem { slug: string; name: string; categoryId: string; description?: string; }

export interface RequestInput {
  name: string; phone: string; email: string; county: string; category: string;
  service: string; subject: string; message: string; contact: string;
}
export interface RequestRecord extends RequestInput {
  ref: string; status: Status; comment?: string; needs?: string; created: string; updated?: string;
}
export interface TrackResult {
  ref: string; service: string; status: Status; comment?: string; needs?: string; created: string; updated?: string;
}
export interface CustomService { id: string; categoryId: string; name: string; description: string; active: boolean; }
