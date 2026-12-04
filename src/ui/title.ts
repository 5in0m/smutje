// The tab title: neutral before sign-in, so the page does not reveal what is behind it (ADR-042).

export type TitleView =
  'loading' | 'offline' | 'setup' | 'login' | 'locked' | 'today' | 'oauth' | 'oauth-offline';

const NEUTRAL_VIEWS: readonly TitleView[] = ['loading', 'setup', 'login', 'oauth-offline'];

/** `neutral` while the device does not know the account yet, else the app name. */
export function pageTitle(view: TitleView, appName: string, neutral: string): string {
  return NEUTRAL_VIEWS.includes(view) ? neutral : appName;
}
