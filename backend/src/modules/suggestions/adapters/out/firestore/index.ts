// Explicit public entry of the Firestore fallback adapter: only what composition roots and the seed
// script need. Everything else in this folder is internal.
export { fallbackTemplateId } from './fallback-template-id.js';
export { FirestoreTemplateStore } from './firestore-template-store.js';
export { FirestoreSuggestionHistoryRepository } from './firestore-suggestion-history-repository.js';
export { TenantFallbackProvider } from './tenant-fallback-provider.js';
export type { FallbackLogger } from './tenant-fallback-provider.js';
