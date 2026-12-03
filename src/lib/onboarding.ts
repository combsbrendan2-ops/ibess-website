import { loadProfile, loadSettings } from './members-db';
import { missingRequired } from './profile';
import type { DirectorySettings, RequiredField } from './types';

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
