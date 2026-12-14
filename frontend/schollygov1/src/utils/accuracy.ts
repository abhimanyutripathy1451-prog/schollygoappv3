export interface AccuracyMetric {
  correct_answers: number;
  incorrect_answers: number;
  total_eligible_answers: number;
  accuracy_percentage: number | null;
  evidence_sufficient: boolean;
}

export interface AccuracySummary {
  recent: AccuracyMetric;
}

export function recentAccuracyLabel(accuracy?: AccuracySummary | null): string {
  const metric = accuracy?.recent;
  if (!metric?.evidence_sufficient || metric.accuracy_percentage == null) return '—';
  return `${Math.round(metric.accuracy_percentage)}% — ${metric.correct_answers}/${metric.total_eligible_answers} correct`;
}
