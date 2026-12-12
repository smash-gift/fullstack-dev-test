// A Route Handler is the one place allowed to use the BFF's server-only client.
import { callApi } from '../../../shared/server/api-client';

export const POST = callApi;
