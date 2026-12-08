import { configuredProviders, selectedProvider, syncLeadToConfiguredCrm, testConfiguredCrm } from "../lib/crm-providers.js";

export default async function handler(request, response) {
  if (request.method !== "GET" && request.method !== "POST") return response.status(405).json({ ok: false, error: "Method not allowed" });
  const provider = String(request.query?.provider || request.body?.provider || selectedProvider()).toLowerCase();
  if (request.method === "GET") return response.status(200).json({ ok: true, selected: selectedProvider(), providers: configuredProviders() });
  try {
    if (request.body?.action === "sync") {
      if (!request.body.lead || typeof request.body.lead.email !== "string") return response.status(400).json({ ok: false, error: "Valid lead is required" });
      const result = await syncLeadToConfiguredCrm(request.body.lead, request.body.crmFieldMapping || {});
      return response.status(result.status === "not_configured" ? 424 : 200).json({ ok: result.status !== "not_configured", ...result });
    }
    const result = await testConfiguredCrm(provider);
    return response.status(result.status === "not_configured" ? 424 : 200).json({ ok: result.status !== "not_configured", ...result });
  } catch (error) {
    return response.status(502).json({ ok: false, provider, status: "failed", error: error instanceof Error ? error.message : "Connection test failed" });
  }
}
