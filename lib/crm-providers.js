const PROVIDERS = ["hubspot", "zoho", "pipedrive", "salesforce", "webhook"];

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!response.ok) throw new Error(`${response.status} ${typeof body === "string" ? body.slice(0, 160) : body?.message || response.statusText}`);
  return body;
}

function standardLead(lead) {
  const names = lead.name.trim().split(/\s+/);
  return {
    email: lead.email,
    firstName: names[0] || lead.name,
    lastName: names.slice(1).join(" ") || "Lead",
    fullName: lead.name,
    phone: lead.phone,
    source: lead.source || "Website",
    status: lead.status || "new",
    score: lead.score?.total ?? null,
    temperature: lead.score?.temperature ?? null,
    intent: lead.interest?.intent ?? null,
    propertyType: lead.interest?.propertyType ?? null,
    bedrooms: lead.interest?.bedrooms ?? null,
    location: lead.interest?.location ?? null,
    budget: lead.interest?.budget ?? null,
    purpose: lead.interest?.purpose ?? null,
    timeline: lead.interest?.timeline ?? null,
    financing: lead.interest?.financing ?? null,
    summary: lead.summary || "Website property enquiry",
  };
}

function customFields(lead, mapping = {}) {
  const values = standardLead(lead);
  return Object.entries(mapping).reduce((fields, [source, destination]) => {
    if (typeof destination !== "string" || !/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(destination)) return fields;
    const value = values[source];
    if (value !== null && value !== undefined && value !== "") fields[destination] = value;
    return fields;
  }, {});
}

export function configuredProviders() {
  return {
    hubspot: Boolean(process.env.HUBSPOT_PRIVATE_APP_TOKEN),
    zoho: Boolean(process.env.ZOHO_ACCESS_TOKEN),
    pipedrive: Boolean(process.env.PIPEDRIVE_API_TOKEN && process.env.PIPEDRIVE_COMPANY_DOMAIN),
    salesforce: Boolean(process.env.SALESFORCE_ACCESS_TOKEN && process.env.SALESFORCE_INSTANCE_URL),
    webhook: Boolean(process.env.GENERIC_CRM_WEBHOOK_URL),
  };
}

export function selectedProvider() {
  const value = (process.env.CRM_PROVIDER || "hubspot").toLowerCase();
  return PROVIDERS.includes(value) ? value : "hubspot";
}

async function hubspot(lead, mapping) {
  const token = required("HUBSPOT_PRIVATE_APP_TOKEN");
  const value = standardLead(lead);
  const properties = {
    email: value.email, firstname: value.firstName, lastname: value.lastName, phone: value.phone,
    lifecyclestage: "lead", message: value.summary, ...customFields(lead, mapping),
  };
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  try {
    return await request(`https://api.hubapi.com/crm/v3/objects/contacts/${encodeURIComponent(value.email)}?idProperty=email`, { method: "PATCH", headers, body: JSON.stringify({ properties }) });
  } catch (error) {
    if (!String(error.message).startsWith("404")) throw error;
    return request("https://api.hubapi.com/crm/v3/objects/contacts", { method: "POST", headers, body: JSON.stringify({ properties }) });
  }
}

async function zoho(lead, mapping) {
  const token = required("ZOHO_ACCESS_TOKEN");
  const domain = (process.env.ZOHO_API_DOMAIN || "https://www.zohoapis.com").replace(/\/$/, "");
  const value = standardLead(lead);
  const fields = { Last_Name: value.lastName, First_Name: value.firstName, Email: value.email, Phone: value.phone, Lead_Source: value.source, Description: value.summary, ...customFields(lead, mapping) };
  return request(`${domain}/crm/v2/Leads/upsert`, { method: "POST", headers: { Authorization: `Zoho-oauthtoken ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ data: [fields], duplicate_check_fields: ["Email"] }) });
}

async function pipedrive(lead, mapping) {
  const token = required("PIPEDRIVE_API_TOKEN");
  const company = required("PIPEDRIVE_COMPANY_DOMAIN").replace(/^https?:\/\//, "").replace(/\.pipedrive\.com.*$/, "");
  const base = `https://${company}.pipedrive.com/api/v1`;
  const value = standardLead(lead);
  const search = await request(`${base}/persons/search?term=${encodeURIComponent(value.email)}&fields=email&exact_match=true&api_token=${encodeURIComponent(token)}`);
  const id = search?.data?.items?.[0]?.item?.id;
  const fields = { name: value.fullName, email: value.email, phone: value.phone, ...customFields(lead, mapping) };
  return request(id ? `${base}/persons/${id}?api_token=${encodeURIComponent(token)}` : `${base}/persons?api_token=${encodeURIComponent(token)}`, { method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fields) });
}

async function salesforce(lead, mapping) {
  const token = required("SALESFORCE_ACCESS_TOKEN");
  const instance = required("SALESFORCE_INSTANCE_URL").replace(/\/$/, "");
  const version = process.env.SALESFORCE_API_VERSION || "v61.0";
  const value = standardLead(lead);
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const query = `SELECT Id FROM Lead WHERE Email='${value.email.replace(/'/g, "\\'")}' LIMIT 1`;
  const found = await request(`${instance}/services/data/${version}/query?q=${encodeURIComponent(query)}`, { headers });
  const id = found?.records?.[0]?.Id;
  const fields = { FirstName: value.firstName, LastName: value.lastName, Email: value.email, Phone: value.phone, Company: process.env.SALESFORCE_DEFAULT_COMPANY || "Property Enquiry", LeadSource: "Web", Description: value.summary, ...customFields(lead, mapping) };
  return request(id ? `${instance}/services/data/${version}/sobjects/Lead/${id}` : `${instance}/services/data/${version}/sobjects/Lead`, { method: id ? "PATCH" : "POST", headers, body: JSON.stringify(fields) });
}

async function webhook(lead, mapping) {
  const url = required("GENERIC_CRM_WEBHOOK_URL");
  const token = process.env.GENERIC_CRM_WEBHOOK_TOKEN;
  return request(url, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ event: "lead.upsert", lead, mappedFields: customFields(lead, mapping) }) });
}

const adapters = { hubspot, zoho, pipedrive, salesforce, webhook };

export async function syncLeadToConfiguredCrm(lead, mapping = {}) {
  const provider = selectedProvider();
  if (!configuredProviders()[provider]) return { provider, status: "not_configured" };
  await adapters[provider](lead, mapping);
  return { provider, status: "delivered" };
}

export async function testConfiguredCrm(provider = selectedProvider()) {
  if (!PROVIDERS.includes(provider)) throw new Error("Unsupported CRM provider");
  if (!configuredProviders()[provider]) return { provider, status: "not_configured" };
  if (provider === "hubspot") await request("https://api.hubapi.com/crm/v3/objects/contacts?limit=1", { headers: { Authorization: `Bearer ${required("HUBSPOT_PRIVATE_APP_TOKEN")}` } });
  if (provider === "zoho") await request(`${(process.env.ZOHO_API_DOMAIN || "https://www.zohoapis.com").replace(/\/$/, "")}/crm/v2/settings/modules`, { headers: { Authorization: `Zoho-oauthtoken ${required("ZOHO_ACCESS_TOKEN")}` } });
  if (provider === "pipedrive") await request(`https://${required("PIPEDRIVE_COMPANY_DOMAIN").replace(/^https?:\/\//, "").replace(/\.pipedrive\.com.*$/, "")}.pipedrive.com/api/v1/users/me?api_token=${encodeURIComponent(required("PIPEDRIVE_API_TOKEN"))}`);
  if (provider === "salesforce") await request(`${required("SALESFORCE_INSTANCE_URL").replace(/\/$/, "")}/services/data/`, { headers: { Authorization: `Bearer ${required("SALESFORCE_ACCESS_TOKEN")}` } });
  if (provider === "webhook") return { provider, status: "configured" };
  return { provider, status: "connected" };
}
