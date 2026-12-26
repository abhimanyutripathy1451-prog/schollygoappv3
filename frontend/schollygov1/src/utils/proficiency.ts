export function formatProficiency(value?: string | null): string {
  if (!value) return 'New';
  return value.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function proficiencyTextColor(value?: string | null): string {
  if (value === 'mastered' || value === 'proficient' || value === 'advanced') {
    return 'text-semantic-success';
  }
  return value ? 'text-semantic-info' : 'text-text-secondary';
}
