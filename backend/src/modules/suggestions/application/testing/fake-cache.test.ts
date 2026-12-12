import { runSuggestionCacheContract } from '../../adapters/out/redis/suggestion-cache.contract.js';
import { FakeCache } from './fakes.js';

runSuggestionCacheContract('FakeCache', () => new FakeCache());
