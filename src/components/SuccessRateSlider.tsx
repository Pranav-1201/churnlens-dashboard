import { Slider } from "@/components/ui/slider";
import { percent, SAVE_RATE_NOTE } from "@/lib/format";
import { usePipelineStore } from "@/stores/pipelineStore";

/** The offer success rate: the assumption that moves the answer most, so it sits beside it. */
export function SuccessRateSlider() {
  const { saveRate, setEconomics } = usePipelineStore();
  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <span id="success-rate" className="text-sm font-medium text-foreground">
          Offers that work: <strong>{percent(saveRate, 0)}</strong>
        </span>
      </div>
      <Slider
        aria-labelledby="success-rate"
        min={0.05}
        max={1}
        step={0.05}
        value={[saveRate]}
        onValueChange={([v]) => setEconomics({ saveRate: v })}
      />
      <p className="text-xs text-muted-foreground mt-3">{SAVE_RATE_NOTE}</p>
    </div>
  );
}
