import { useParams } from 'react-router-dom';
import {
  MetricCard,
  ChartCard,
  StatusBadge
} from '@/components/DashboardCards';
import { HeldOutCard } from '@/components/HeldOutCard';
import { ModelCurves } from '@/components/ModelCurves';
import { money, percent } from '@/lib/format';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid,
  LineChart, Line,
} from 'recharts';
import { CHART_COLORS } from '@/constants/chartColors';
import { usePipelineResults } from '@/hooks/usePipelineResults';
import { AlertTriangle } from 'lucide-react';

// ✅ FIXED: All 8 models mapped, including Tuned Logistic
const SLUG_TO_NAMES: Record<string, string[]> = {
  'logistic':       ['Logistic Regression', 'Logistic'],
  'tuned-logistic': ['Tuned Logistic', 'Tuned Logistic Regression'],
  'decision-tree':  ['Decision Tree', 'DecisionTree'],
  'random-forest':  ['Random Forest', 'RandomForest'],
  'xgboost':        ['XGBoost', 'XGBoost (Calibrated)', 'xgboost'],
  'lightgbm':       ['LightGBM', 'lightgbm'],
  'catboost':       ['CatBoost', 'catboost'],
  'stacking':       ['Stacked Model', 'Stacking Model', 'Stacking', 'StackedModel'],
};

function findModelBySlug<T extends { name: string }>(models: T[], slug: string): T | undefined {
  const candidates = SLUG_TO_NAMES[slug] ?? [];
  for (const name of candidates) {
    const found = models.find((m) => m.name === name);
    if (found) return found;
  }
  for (const name of candidates) {
    const found = models.find((m) => m.name.toLowerCase() === name.toLowerCase());
    if (found) return found;
  }
  return models.find(
    (m) => m.name.toLowerCase().replace(/[^a-z]+/g, '-') === slug
  );
}

export default function ModelPage() {
  const { modelId } = useParams();
  const { results, noData, isRunning } = usePipelineResults();

  if (noData) return (
    <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
      Run the pipeline first to see model details
    </div>
  );
  if (isRunning) return (
    <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
      Pipeline running...
    </div>
  );
  if (!results?.models) return null;

  const model = findModelBySlug(results.models, modelId ?? '');

  if (!model) {
    const slugLabel = Object.entries(SLUG_TO_NAMES).find(([k]) => k === modelId)?.[1]?.[0] ?? modelId;
    return (
      <div className="flex flex-col items-center justify-center h-64 text-muted-foreground space-y-3">
        <AlertTriangle className="w-8 h-8 text-yellow-500" />
        <p className="text-sm font-medium">{slugLabel}</p>
        <p className="text-xs">This model was not included in the current pipeline run.</p>
        <p className="text-xs">Available models: {results.models.map((m: { name: string }) => m.name).join(', ')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex items-center gap-3">
        <h2 className="text-xl font-semibold text-foreground">{model.name}</h2>
        <StatusBadge status={model.status} />
      </div>

      {/* Validation figures: the one basis every model is compared on (roadmap Q13) */}
      <ChartCard
        title="Validation results"
        subtitle="Out-of-fold predictions on the training rows, the basis for choosing the model and its threshold"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <MetricCard
            title="Log loss"
            value={model.log_loss_mean.toFixed(4)}
            subtitle={`± ${model.log_loss_std.toFixed(4)}, lower is better`}
          />
          <MetricCard
            title="CV ROC-AUC"
            value={model.cv_mean.toFixed(4)}
            subtitle={`± ${model.cv_std.toFixed(4)} across folds`}
          />
          <MetricCard title="Calibration gap" value={percent(model.max_calibration_gap)} subtitle="Largest of ten groups" />
          <MetricCard title="Customers contacted" value={percent(model.contacted_share)} subtitle={`At threshold ${model.threshold}`} />
          <MetricCard title="Validation profit" value={money(model.profit)} subtitle={`If ${percent(results.save_rate, 0)} of offers work`} />
        </div>
      </ChartCard>

      {/* Held-out test figures: the selected model only (roadmap Q15) */}
      {model.status === 'Selected' ? (
        <>
          <HeldOutCard results={results} />
          <ModelCurves results={results} />
        </>
      ) : (
        <div className="glass-card p-5 border-l-2 border-l-warning">
          <p className="text-sm text-muted-foreground">
            Held-out test results are shown for the selected model only ({results.best_model}).
            Showing them here would invite choosing a model by its test score.
          </p>
        </div>
      )}

      {/* Cross Validation */}
      {model.cv_scores && model.cv_scores.length > 0 && (
        <ChartCard
          title="ROC-AUC in each validation fold"
          subtitle={`Mean: ${model.cv_mean?.toFixed(4) ?? '—'} ± ${model.cv_std?.toFixed(4) ?? '—'}`}
        >
          <ResponsiveContainer width="100%" height={200}>
            <BarChart
              data={model.cv_scores.map((v: number, i: number) => ({
                fold: `${i + 1}`,
                score: v,
              }))}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="fold" />
              <YAxis domain={['auto', 'auto']} />
              <Tooltip formatter={(v: number) => v.toFixed(4)} />
              {/* ✅ FIXED: fill was missing here */}
              <Bar dataKey="score" fill={CHART_COLORS[0]} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

    </div>
  );
}