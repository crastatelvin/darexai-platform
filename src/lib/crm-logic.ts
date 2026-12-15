/**
 * Single source of truth for CRM "next best action" recommendations.
 * Used by the opportunities API, the agent tools, and unit-tested directly.
 */
export function nextBestAction(status: string): string {
  switch (status) {
    case "QUALIFYING":
      return "Book detailed solution consultation.";
    case "PROPOSAL":
      return "Send detailed cost quote & RFP response.";
    case "NEGOTIATION":
      return "Offer a standard 10% discount on first year contract.";
    case "WON":
      return "Kickstart implementation and team assignment.";
    case "LOST":
      return "Schedule post-mortem feedback call.";
    default:
      return "Follow up with customer.";
  }
}

export const OPPORTUNITY_STATUSES = [
  "NEW",
  "QUALIFYING",
  "PROPOSAL",
  "NEGOTIATION",
  "WON",
  "LOST",
] as const;

export const CONTACT_STATUSES = ["LEAD", "CONTACT", "CUSTOMER"] as const;
export const TASK_STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED"] as const;
