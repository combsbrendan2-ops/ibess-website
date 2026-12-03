import type { DirectoryPerson, Experience } from '@/lib/types';
import { standing } from '@/lib/profile';

/** "Class of 2028 · Junior", "Alumni '25", or "" when there's no class year. */
export function classLine(p: Pick<DirectoryPerson, 'grad_year' | 'alumni'>, now?: Date): string {
  if (p.alumni) return standing(p.grad_year, true, now);
  if (p.grad_year === null) return '';
  const s = standing(p.grad_year, false, now);
  return s ? `Class of ${p.grad_year} · ${s}` : `Class of ${p.grad_year}`;
}

export function currentJob(p: Pick<DirectoryPerson, 'experiences'>): Experience | undefined {
  return p.experiences.find((e) => e.is_current);
}

export function jobLine(e: Pick<Experience, 'role' | 'company'>): string {
  return [e.role, e.company].filter(Boolean).join(' at ');
}

/** Majors as short labels, with the free-text "Other" spelled out when given. */
export function majorLabels(p: Pick<DirectoryPerson, 'majors' | 'major_other'>): string[] {
  return p.majors.map((m) => (m === 'Other' && p.major_other ? p.major_other : m));
}
