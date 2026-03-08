export default function ScoreBar({ score }) {
  const barColor = score > 0.85 ? "bg-green-500" : score > 0.7 ? "bg-amber-500" : "bg-zinc-500";
  const textColor = score > 0.85 ? "text-green-500" : "text-zinc-500";

  return (
    <div className="flex items-center gap-1.5">
      <div className="w-10 h-1 rounded-sm bg-border-custom overflow-hidden">
        <div className={`h-full rounded-sm ${barColor}`} style={{ width: `${score * 100}%` }} />
      </div>
      <span className={`text-[11px] font-semibold tabular-nums ${textColor}`}>
        {Math.round(score * 100)}
      </span>
    </div>
  );
}
