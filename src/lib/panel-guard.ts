import { redirect } from 'next/navigation';
import { getCurrentUser, type CurrentUser } from './session';
import { visibleTabsFor } from './hub-tabs-db';
import { firstVisibleHref, panelById } from './panels';

/**
 * For hub pages: returns the signed-in user, or sends them to the first panel
 * they can see when their roles hide this one. The hub layout has already
 * checked sign-in and hub access.
 */
export async function guardPanel(panelId: string): Promise<CurrentUser> {
  const user = (await getCurrentUser())!;
  const panel = panelById(panelId);
  if (panel && !user.permissions.includes(panel.view)) {
    const tabs = await visibleTabsFor(user.roleIds).catch(() => []);
    redirect(firstVisibleHref(user.permissions, tabs));
  }
  return user;
}
