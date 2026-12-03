/** Public-facing site copy, in one place. */
export const SITE = {
  name: 'IBESS',
  fullName: 'Integrated Business and Engineering Student Society',
  tagline: 'The Integrated Business and Engineering student society at the University of Michigan.',
  /** Set NEXT_PUBLIC_CONTACT_EMAIL to the real address. The fallback is a placeholder. */
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'contact@example.com',
  /** Roughly how many students are in the cohort (used by the constellation concept). */
  cohortSize: 60,
};
