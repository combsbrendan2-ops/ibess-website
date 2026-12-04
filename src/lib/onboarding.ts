import { loadOnboardingState, loadProfile, loadSettings, markOnboarded } from './members-db';
import { planFor, type FlowPlan } from './onboarding-flow';
import { missingRequired } from './profile';
import type { DirectoryPerson, DirectorySettings, RequiredField } from './types';

/**
 * The required profile fields a person still has to fill, and the current mode.
 * People not on the roster, and any load error, count as nothing missing so a
 * database problem never locks anyone out of the hub.
 */
export async function loadOnboarding(email: string): Promise<{ mode: DirectorySettings['onboarding_mode']; missing: RequiredField[] }> {
  try {
    const [settings, person] = await Promise.all([loadSettings(), loadProfile(email)]);
    if (!person) return { mode: settings.onboarding_mode, missing: [] };
    return { mode: settings.onboarding_mode, missing: missingRequired(person, settings.required_fields) };
  } catch (error) {
    console.error('Could not load onboarding status:', error);
    return { mode: 'optional', missing: [] };
  }
}

/**
 * What the onboarding overlay should ask this person. Not on the roster, or
 * any load error, means no overlay, so a database problem never blocks the hub.
 */
export async function loadFlow(email: string): Promise<{ plan: FlowPlan; person: DirectoryPerson | null; settings: DirectorySettings | null }> {
  try {
    const [settings, person, state] = await Promise.all([loadSettings(), loadProfile(email), loadOnboardingState(email)]);
    if (!person) return { plan: { kind: 'none' }, person: null, settings };
    const plan = planFor({ person, onboardedAt: state.onboarded_at, seen: state.seen, settings });
    // A new member whose profile already answers everything counts as onboarded, with no flow
    if (plan.kind === 'none' && state.onboarded_at === null) {
      await markOnboarded(email).catch((error) => console.error('Could not mark onboarding done:', error));
    }
    return { plan, person, settings };
  } catch (error) {
    console.error('Could not load the onboarding flow:', error);
    return { plan: { kind: 'none' }, person: null, settings: null };
  }
}

/** An empty profile, for previewing onboarding as someone who isn't on the roster. */
export function blankPerson(email: string, name: string, image: string | null): DirectoryPerson {
  return {
    email,
    name: name || email,
    photo_url: image,
    has_uploaded_photo: false,
    grad_year: null,
    alumni: false,
    hidden: false,
    majors: [],
    major_other: '',
    clubs: [],
    field_interests: [],
    field_other: '',
    linkedin_url: '',
    show_email: true,
    show_linkedin: true,
    experiences: [],
  };
}
