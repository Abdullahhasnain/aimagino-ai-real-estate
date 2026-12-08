import * as React from "react";
import { CheckCircle2, PlugZap, RefreshCw, Save, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { CRM_PROVIDERS, DEFAULT_CRM_MAPPING, getCrmStatus, loadCrmFieldMapping, saveCrmFieldMapping, testCrmConnection, type CrmFieldMapping, type CrmProvider } from "@/services/crm";
import { useDemo } from "@/store/demo-store";

const FIELD_LABELS: Record<string, string> = {
  score: "Lead score",
  temperature: "Temperature",
  intent: "Buy / rent intent",
  propertyType: "Property type",
  bedrooms: "Bedrooms",
  location: "Preferred location",
  budget: "Budget (AED)",
  purpose: "Purchase purpose",
  timeline: "Purchase timeline",
};

export function CrmIntegrationCard() {
  const { state, actions } = useDemo();
  const [selected, setSelected] = React.useState<CrmProvider>("hubspot");
  const [configured, setConfigured] = React.useState<Record<string, boolean>>({});
  const [mapping, setMapping] = React.useState<CrmFieldMapping>(loadCrmFieldMapping);
  const [checking, setChecking] = React.useState(false);
  const [status, setStatus] = React.useState("");

  React.useEffect(() => {
    getCrmStatus()
      .then((result) => {
        setSelected(result.selected);
        setConfigured(result.providers);
      })
      .catch(() => setStatus("CRM server status will be available after deployment."));
  }, []);

  const pending = state.leads.filter((lead) => lead.crmSync && lead.crmSync.status !== "synced");

  async function testConnection() {
    setChecking(true);
    setStatus("");
    try {
      const result = await testCrmConnection(selected);
      setStatus(result.status === "connected" || result.status === "configured" ? "Connection successful." : result.status);
      setConfigured((current) => ({ ...current, [selected]: true }));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Connection test failed.");
    } finally {
      setChecking(false);
    }
  }

  function saveMapping() {
    saveCrmFieldMapping(mapping);
    actions.toast({ title: "CRM field mapping saved", description: "New website leads will use this mapping.", tone: "success" });
  }

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2"><PlugZap className="size-4 text-primary" />Universal CRM integration</CardTitle>
          <CardDescription>Keep the agency's existing CRM. Choose a provider, map AImagino fields and verify the server-side connection.</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {CRM_PROVIDERS.map((provider) => (
            <button
              key={provider.id}
              type="button"
              aria-pressed={selected === provider.id}
              onClick={() => { setSelected(provider.id); setStatus(""); }}
              className={`rounded-xl border p-3 text-left transition-colors ${selected === provider.id ? "border-primary bg-primary-soft" : "hover:bg-subtle"}`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-semibold">{provider.name}</span>
                {configured[provider.id] ? <CheckCircle2 className="size-4 text-success" /> : null}
              </span>
              <span className="mt-1 block text-[11.5px] leading-4 text-muted-foreground">{provider.description}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 rounded-xl border bg-subtle/30 p-4 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Label htmlFor="crm-provider">Active CRM provider</Label>
            <Select id="crm-provider" value={selected} onChange={(event) => setSelected(event.target.value as CrmProvider)}>
              {CRM_PROVIDERS.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
            </Select>
          </div>
          <Button variant="outline" loading={checking} onClick={testConnection}><PlugZap />Test connection</Button>
          <Badge variant={configured[selected] ? "success" : "outline"}>{configured[selected] ? "Configured" : "Needs credentials"}</Badge>
        </div>
        {status ? <p role="status" className="text-[12.5px] text-muted-foreground">{status}</p> : null}

        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[13.5px] font-semibold">Field mapping</p>
              <p className="text-[12px] text-muted-foreground">Enter the destination field/API name used by the connected CRM.</p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setMapping(DEFAULT_CRM_MAPPING)}>Reset defaults</Button>
              <Button size="sm" onClick={saveMapping}><Save />Save mapping</Button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Object.keys(DEFAULT_CRM_MAPPING).map((source) => (
              <div key={source}>
                <Label htmlFor={`crm-field-${source}`}>{FIELD_LABELS[source]}</Label>
                <Input id={`crm-field-${source}`} value={mapping[source] ?? ""} onChange={(event) => setMapping((current) => ({ ...current, [source]: event.target.value.replace(/[^A-Za-z0-9_]/g, "") }))} placeholder="CRM field name" />
              </div>
            ))}
          </div>
        </div>

        <div className="border-t pt-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <p className="text-[13.5px] font-semibold">Sync retry queue</p>
              <p className="text-[12px] text-muted-foreground">Failed or unconfigured CRM deliveries can be retried after credentials are added.</p>
            </div>
            <Badge variant={pending.length ? "warm" : "success"}>{pending.length ? `${pending.length} pending` : "Queue clear"}</Badge>
          </div>
          {pending.length ? (
            <ul className="divide-y rounded-xl border">
              {pending.slice(0, 10).map((lead) => (
                <li key={lead.id} className="flex flex-wrap items-center gap-3 p-3">
                  <span className="flex min-w-0 flex-1 items-center gap-2 text-[13px]"><XCircle className="size-4 shrink-0 text-warm" /><span className="truncate font-medium">{lead.name}</span><span className="truncate text-muted-foreground">{lead.crmSync?.error || lead.crmSync?.status}</span></span>
                  <Button size="sm" variant="outline" onClick={() => void actions.retryCrmSync(lead.id)}><RefreshCw />Retry</Button>
                </li>
              ))}
            </ul>
          ) : <p className="rounded-xl border border-dashed p-4 text-center text-[12.5px] text-muted-foreground">No failed CRM synchronisations.</p>}
        </div>
      </CardContent>
    </Card>
  );
}
