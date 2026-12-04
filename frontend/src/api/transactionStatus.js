// Turns a stored M-Pesa attempt into a human-readable state.
const RESULT_LABELS = {
  1: "Insufficient funds",
  1001: "Phone busy",
  1019: "Request expired",
  1025: "Prompt not sent",
  1032: "Cancelled",
  1037: "Timed out",
  2001: "Wrong PIN",
};

export function describeTransaction({ status, result_code: code, reconciliation_required: review }) {
  if (status === "succeeded") {
    return review ? { label: "Paid · needs review", tone: "review" } : { label: "Paid", tone: "success" };
  }
  if (status === "cancelled") return { label: "Cancelled", tone: "muted" };
  if (status === "failed") return { label: RESULT_LABELS[code] || "Failed", tone: "danger" };
  if (status === "unknown") {
    return { label: code === 1037 ? "Timed out · checking" : "Needs verification", tone: "review" };
  }
  return { label: "Awaiting PIN", tone: "pending" };
}

export const STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "succeeded", label: "Paid" },
  { value: "pending", label: "Pending" },
  { value: "cancelled", label: "Cancelled" },
  { value: "failed", label: "Failed" },
  { value: "unknown", label: "Unverified" },
];
