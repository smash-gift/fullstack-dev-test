import { headers } from 'next/headers';
import { AuthHeading, LoginContainer, LogoutContainer } from '../features/auth';
import { SuggestionsContainer } from '../features/suggestions';
import { tenantSlugFromHost } from '../shared/lib/tenant-slug';
import { hasSessionHint } from '../shared/session/has-session-hint';

// Login and the signed-in shell share one route: `router.refresh()` after login/logout re-runs this
// server component, which sees the changed cookie. A separate /login route would need redirects in
// both directions for the same effect.
export default async function HomePage() {
  const [requestHeaders, signedIn] = await Promise.all([headers(), hasSessionHint()]);
  // Display-only (the API enforces the real tenant), see tenantSlugFromHost.
  const tenant = tenantSlugFromHost(requestHeaders.get('host'));

  if (!signedIn) {
    return (
      <main className="page">
        {/* `key` per view: the heading remounts on login/logout and takes focus (see AuthHeading). */}
        <AuthHeading key="login">
          {tenant === undefined ? 'Sign in' : `Sign in to ${tenant}`}
        </AuthHeading>
        <LoginContainer />
      </main>
    );
  }

  return (
    <main className="page">
      <AuthHeading key="signed-in">
        {tenant === undefined ? 'Gift message suggestions' : `Gift messages for ${tenant}`}
      </AuthHeading>
      <LogoutContainer />
      <SuggestionsContainer />
    </main>
  );
}
