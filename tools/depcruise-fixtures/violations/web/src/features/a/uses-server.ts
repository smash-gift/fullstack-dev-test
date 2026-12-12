// A feature (code that can end up in the browser bundle) reaching the BFF's server-only client.
import { callApi } from '../../shared/server/api-client';

export const leak = callApi;
