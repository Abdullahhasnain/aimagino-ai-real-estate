import type { Lead } from "@/types";

function csvCell(value: unknown) {
  const text = value == null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export function downloadLeadsCsv(leads: Lead[], filename = "leads.csv") {
  const headers = ["Name", "Phone", "Email", "Source", "Status", "Temperature", "Score", "Intent", "Property type", "Bedrooms", "Location", "Budget AED", "Purpose", "Timeline", "Assigned agent ID", "Created at", "Last contact", "Next follow-up", "Summary"];
  const rows = leads.map((lead) => [
    lead.name,
    lead.phone,
    lead.email,
    lead.source,
    lead.status,
    lead.score.temperature,
    lead.score.total,
    lead.interest.intent,
    lead.interest.propertyType,
    lead.interest.bedrooms,
    lead.interest.location,
    lead.interest.budget,
    lead.interest.purpose,
    lead.interest.timeline,
    lead.agentId,
    lead.createdAt,
    lead.lastContact,
    lead.nextFollowUp,
    lead.summary,
  ]);
  downloadText([headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n"), filename, "text/csv;charset=utf-8");
}

export function downloadJson(value: unknown, filename: string) {
  downloadText(JSON.stringify(value, null, 2), filename, "application/json");
}

function downloadText(content: string, filename: string, type: string) {
  const blob = new Blob(["\uFEFF", content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
