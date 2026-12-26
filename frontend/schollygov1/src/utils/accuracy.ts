export interface AccuracyMetric {
  correct_answers: number;
  incorrect_answers: number;
  total_eligible_answers: number;
  accuracy_percentage: number | null;
  evidence_sufficient: boolean;
}

export interface AccuracySummary {
  recent: AccuracyMetric;
  lifetime?: AccuracyMetric;
}

function formatAccuracyLabel(metric?: AccuracyMetric | null): string {
  if (!metric?.evidence_sufficient || metric.accuracy_percentage == null) return '—';
  return `${Math.round(metric.accuracy_percentage)}% (${metric.correct_answers}/${metric.total_eligible_answers})`;
}

export function recentAccuracyLabel(accuracy?: AccuracySummary | null): string {
  return formatAccuracyLabel(accuracy?.recent);
}

export function lifetimeAccuracyLabel(accuracy?: AccuracySummary | null): string {
  return formatAccuracyLabel(accuracy?.lifetime);
}
