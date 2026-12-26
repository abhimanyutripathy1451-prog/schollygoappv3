import React from 'react';
import { AccuracySummary, recentAccuracyLabel, lifetimeAccuracyLabel } from '../../utils/accuracy';
import { formatProficiency, proficiencyTextColor } from '../../utils/proficiency';

interface StatStripProps {
  accuracy?: AccuracySummary | null;
  practices?: number;
  proficiency?: string | null;
}

export const StatStrip: React.FC<StatStripProps> = ({
  accuracy,
  practices = 0,
  proficiency,
}) => {
  const profLabel = formatProficiency(proficiency);
  const profColor = proficiencyTextColor(proficiency);

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3 pt-3 border-t border-white/5">
      <div className="flex flex-col">
        <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Recent Accuracy</span>
        <span className="text-sm font-black text-brand-primary mt-0.5">{recentAccuracyLabel(accuracy)}</span>
      </div>
      <div className="flex flex-col">
        <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Lifetime Accuracy</span>
        <span className="text-sm font-black text-text-primary mt-0.5">{lifetimeAccuracyLabel(accuracy)}</span>
      </div>
      <div className="flex flex-col">
        <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Practices</span>
        <span className="text-sm font-black text-text-primary mt-0.5">{practices}</span>
      </div>
      <div className="flex flex-col">
        <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Proficiency</span>
        <span className={`text-sm font-black mt-0.5 ${profColor}`}>{profLabel}</span>
      </div>
    </div>
  );
};
