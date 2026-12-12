// Public API of the auth feature: the only file other code may import (dependency-cruiser enforces it).
export { AuthHeading } from './components/auth-heading';
export { LoginContainer } from './login-container';
export { LogoutContainer } from './logout-container';
// For other features that must end the session (e.g. a 403 from the API) and return to sign-in.
export { endSession } from './api';
export { markAuthTransition } from './auth-transition';
