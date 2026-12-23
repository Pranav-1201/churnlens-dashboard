import {
  Users, TrendingDown, Award, DollarSign,
  AlertTriangle, Download, FileText, Eye, RotateCcw
} from 'lucide-react';

import {
  MetricCard, ChartCard
} from '@/components/DashboardCards';
import { ValidationTable } from '@/components/ValidationTable';

import { usePipelineStore } from '@/stores/pipelineStore';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';
import { exportToCSV, exportReportAsPDF } from '@/services/exportUtils';
import { usePipelineResults } from '@/hooks/usePipelineResults';
import { money, percent } from '@/lib/format';

export default function DashboardHome() {
  const { businessMode, reset } = usePipelineStore();
  const navigate = useNavigate();
  const { results, noData, isRunning } = usePipelineResults();

  if (noData) return (
    <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
      Run the pipeline first to see the dashboard
    </div>
  );
  if (isRunning) return <div className="text-muted-foreground p-4">Pipeline running...</div>;
  if (!results) return null;

  const models = results?.models ?? [];
  const best = models.find((m) => m.status === 'Selected') ?? models[0];
  const eda = results?.eda;
  const topChurnDrivers = results?.shap_global?.slice(0, 5) ?? [];

  return (
    <div className="space-y-6">

      {/* KPIs — all from real pipeline results */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          title="Total Customers"
          value={eda?.total_customers?.toLocaleString() ?? '—'}
          icon={<Users />}
        />

        <MetricCard
          title="Churn Rate"
          value={eda?.churn_rate != null ? `${(eda.churn_rate * 100).toFixed(1)}%` : '—'}
          icon={<TrendingDown />}
          tint="destructive"
          subtitle={eda?.churn_count != null ? `${eda.churn_count.toLocaleString()} churned` : undefined}
        />

        <MetricCard
          title={businessMode ? 'Model Performance' : 'Selected Model CV AUC'}
          value={best?.cv_mean?.toFixed(3) ?? '—'}
          icon={<Award />}
          tint="primary"
          subtitle={best ? `${best.name}, ± ${best.cv_std.toFixed(3)} across folds` : undefined}
        />

        <MetricCard
          title="Expected Profit"
          value={best ? money(best.profit) : '—'}
          icon={<DollarSign />}
          tint="success"
          subtitle={best ? `Validation, contacting ${percent(best.contacted_share)}, if ${percent(results.save_rate, 0)} of offers work` : undefined}
        />
      </div>

      {/* SHAP Drivers */}
      <ChartCard
        title="🔥 Top Churn Drivers"
        subtitle="SHAP-based features"
        action={
          <Button variant="ghost" size="sm" onClick={() => navigate('/dashboard/shap-global')}>
            <Eye className="w-3.5 h-3.5 mr-1" /> View All
          </Button>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {topChurnDrivers.map((s, i) => (
            <div key={s.feature} className="p-3 rounded-lg bg-destructive/5 border space-y-1">
              <div className="flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-destructive" />
                <span className="text-xs font-bold text-destructive">#{i + 1}</span>
              </div>

              <h4 className="text-xs font-semibold">{s.feature}</h4>

              <p className="text-[10px] text-muted-foreground">
                Importance: {s.importance.toFixed(3)}
              </p>
            </div>
          ))}
        </div>
      </ChartCard>

      {/* Leaderboard */}
      <ChartCard title="Model Leaderboard" subtitle="Validation (out-of-fold) results, lowest log loss first">
        <ValidationTable models={models} />
      </ChartCard>

      {/* Actions */}
      <ChartCard title="Quick Actions">
        <div className="flex flex-wrap gap-2">
          <Button variant="destructive" onClick={() => { reset(); navigate('/'); }}>
            <RotateCcw className="w-3.5 h-3.5 mr-1" /> Run Again
          </Button>
          <Button onClick={() => navigate('/dashboard/shap-single')}>Predict</Button>
          <Button variant="outline" onClick={() => navigate('/dashboard/shap-global')}>SHAP</Button>
          <Button variant="outline" onClick={() => exportToCSV(
            models.map(m => ({
              Model: m.name,
              'Log loss mean': m.log_loss_mean,
              'Log loss SD': m.log_loss_std,
              'CV ROC-AUC mean': m.cv_mean,
              'CV ROC-AUC SD': m.cv_std,
              Threshold: m.threshold,
              'Share contacted': m.contacted_share,
              'Validation profit': m.profit,
              Status: m.status,
            })),
            'churnlens-models'
          )}>
            <Download className="w-3.5 h-3.5 mr-1" /> CSV
          </Button>
          <Button variant="outline" onClick={() => exportReportAsPDF(results)}>
            <FileText className="w-3.5 h-3.5 mr-1" /> PDF Report
          </Button>
        </div>
      </ChartCard>

    </div>
  );
}
