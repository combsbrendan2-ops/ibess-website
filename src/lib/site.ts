/** Public-facing site copy, in one place. */
export const SITE = {
  name: 'IBESS',
  fullName: 'Integrated Business and Engineering Student Society',
  tagline: 'The Integrated Business and Engineering student society at the University of Michigan.',
  /** What the society is about, used under the tagline and in the page description. */
  mission: 'For people who want to understand both how a product works and why it should exist.',
  /** Set NEXT_PUBLIC_CONTACT_EMAIL to the real address. While it is empty, contact links are hidden. */
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? '',
  /** Roughly how many students are in the cohort (used by the constellation concept). */
  cohortSize: 60,
};
