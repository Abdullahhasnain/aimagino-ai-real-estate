import type { Lead } from "@/types";

export type CrmProvider = "hubspot" | "zoho" | "pipedrive" | "salesforce" | "webhook";
export type CrmFieldMapping = Record<string, string>;

export const CRM_PROVIDERS: Array<{ id: CrmProvider; name: string; description: string }> = [
  { id: "hubspot", name: "HubSpot", description: "Contacts and custom properties" },
  { id: "zoho", name: "Zoho CRM", description: "Lead upsert with duplicate checking" },
  { id: "pipedrive", name: "Pipedrive", description: "Person search, create and update" },
  { id: "salesforce", name: "Salesforce", description: "Lead query, create and update" },
  { id: "webhook", name: "Custom CRM / Webhook", description: "Standard JSON lead.upsert event" },
];

const MAPPING_KEY = "aimagino.crmFieldMapping.v1";

export const DEFAULT_CRM_MAPPING: CrmFieldMapping = {
  score: "lead_score",
  temperature: "lead_temperature",
  intent: "property_intent",
  propertyType: "property_type",
  bedrooms: "bedrooms",
  location: "preferred_location",
  budget: "budget_aed",
  purpose: "purchase_purpose",
  timeline: "purchase_timeline",
};

export function loadCrmFieldMapping(): CrmFieldMapping {
  try {
    const saved = localStorage.getItem(MAPPING_KEY);
    return saved ? { ...DEFAULT_CRM_MAPPING, ...JSON.parse(saved) } : DEFAULT_CRM_MAPPING;
  } catch {
    return DEFAULT_CRM_MAPPING;
  }
}

export function saveCrmFieldMapping(mapping: CrmFieldMapping) {
  localStorage.setItem(MAPPING_KEY, JSON.stringify(mapping));
}

export async function getCrmStatus(): Promise<{ selected: CrmProvider; providers: Record<CrmProvider, boolean> }> {
  const response = await fetch("/api/crm");
  if (!response.ok) throw new Error(`CRM status failed (${response.status})`);
  return response.json();
}

export async function testCrmConnection(provider: CrmProvider): Promise<{ ok: boolean; status: string; error?: string }> {
  const response = await fetch("/api/crm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "test", provider }) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `${CRM_PROVIDERS.find((item) => item.id === provider)?.name} is not configured`);
  return body;
}

export async function retryCrmLead(lead: Lead, mapping: CrmFieldMapping) {
  const response = await fetch("/api/crm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "sync", lead, crmFieldMapping: mapping }) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `CRM sync failed (${response.status})`);
  return body as { ok: boolean; provider: string; status: string };
}
