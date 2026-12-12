// Public API of the domain layer; the module's index.ts re-exports from here.
export { GiftMessage, MAX_MESSAGE_LENGTH } from './gift-message.js';
export { Locale, LOCALES } from './locale.js';
export type { LocaleCode } from './locale.js';
export { MAX_LABEL_LENGTH } from './kind-input.js';
export { Occasion, OCCASION_KINDS } from './occasion.js';
export type { OccasionKind } from './occasion.js';
export { Relationship, RELATIONSHIP_KINDS } from './relationship.js';
export type { RelationshipKind } from './relationship.js';
export { MAX_SUGGESTIONS, MIN_SUGGESTIONS, SuggestionSet } from './suggestion-set.js';
