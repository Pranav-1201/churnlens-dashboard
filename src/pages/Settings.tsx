import { useEffect, useState } from 'react';
import { ChartCard } from '@/components/DashboardCards';
import { usePipelineStore } from '@/stores/pipelineStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Moon, Sun, Eye, EyeOff, Wifi, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { checkHealth } from '@/services/api';
import { SuccessRateSlider } from '@/components/SuccessRateSlider';
import { economicsProblem } from '@/lib/decision';

export default function SettingsPage() {
  const { isDark, toggleTheme, apiBaseUrl, setApiBaseUrl, customerValue, offerCost, saveRate, setEconomics, businessMode, toggleBusinessMode, backendConnected, setBackendConnected } = usePipelineStore();
  const [url, setUrl] = useState(apiBaseUrl);
  const [value, setValue] = useState(customerValue);
  const [offer, setOffer] = useState(offerCost);
  const [testing, setTesting] = useState(false);

  // The values arrive with the results, possibly after this page mounted (a direct visit).
  // Without this the inputs would keep the pre-load values and "Update" would save them.
  useEffect(() => {
    setValue(customerValue);
    setOffer(offerCost);
  }, [customerValue, offerCost]);

  const testConnection = async () => {
    setTesting(true);
    // setApiBaseUrl now also updates the axios instance via setBaseUrl
    setApiBaseUrl(url);

    const response = await checkHealth();
    const ok = response.status === "ok";

    setBackendConnected(ok);
    setTesting(false);
    if (ok) toast.success('Backend connected!');
    else toast.error('Backend unreachable — using local mode');
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <ChartCard title="Appearance">
        <div className="flex items-center justify-between">
          <span className="text-sm text-foreground">Theme</span>
          <Button variant="outline" size="sm" onClick={toggleTheme} className="gap-2">
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            {isDark ? 'Light Mode' : 'Dark Mode'}
          </Button>
        </div>
      </ChartCard>

      <ChartCard title="Business Mode" subtitle="Translate technical metrics into business language">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-sm text-foreground">Business-Friendly Labels</span>
            <p className="text-xs text-muted-foreground mt-0.5">
              Replaces ROC-AUC → "Model Performance", Recall → "Catch Rate", etc.
            </p>
          </div>
          <Button variant={businessMode ? 'default' : 'outline'} size="sm" onClick={toggleBusinessMode} className="gap-2">
            {businessMode ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            {businessMode ? 'On' : 'Off'}
          </Button>
        </div>
      </ChartCard>

      <ChartCard title="API Configuration">
        <div className="space-y-3">
          <div>
            <label className="text-sm text-muted-foreground mb-1 block">Base URL</label>
            <div className="flex gap-2">
              <Input value={url} onChange={(e) => setUrl(e.target.value)} />
              <Button onClick={testConnection} size="sm" disabled={testing}>
                {testing ? 'Testing...' : 'Test & Save'}
              </Button>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            {backendConnected ? (
              <span className="flex items-center gap-1 text-success"><Wifi className="w-3 h-3" /> Connected</span>
            ) : (
              <span className="flex items-center gap-1 text-warning"><WifiOff className="w-3 h-3" /> Backend not connected</span>
            )}
          </div>
        </div>
      </ChartCard>

      <ChartCard
        title="What the profit figures assume"
        subtitle="Used by the Threshold Optimization and Business Analysis pages"
      >
        <div className="space-y-5">
          <SuccessRateSlider />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="customer-value" className="text-sm text-muted-foreground mb-1 block">Value of a kept customer</label>
              <Input id="customer-value" type="number" min={1} value={value} onChange={(e) => setValue(+e.target.value)} />
            </div>
            <div>
              <label htmlFor="offer-cost" className="text-sm text-muted-foreground mb-1 block">Cost of one offer</label>
              <Input id="offer-cost" type="number" min={1} value={offer} onChange={(e) => setOffer(+e.target.value)} />
            </div>
          </div>
          <Button
            onClick={() => {
              const problem = economicsProblem({ value, offerCost: offer, saveRate });
              if (problem) {
                toast.error(problem);
                return;
              }
              setEconomics({ value, offerCost: offer });
              toast.success('Values updated');
            }}
            size="sm"
          >
            Update Values
          </Button>
          <p className="text-xs text-muted-foreground">
            The figures are recomputed in your browser from the model's validation predictions. The
            live model keeps its own threshold.
          </p>
        </div>
      </ChartCard>

    </div>
  );
}
