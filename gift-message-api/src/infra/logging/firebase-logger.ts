import { logger } from 'firebase-functions/logger';
import type { Logger } from '../../application/ports.js';

// A plain object as the last argument becomes the entry's structured payload.
export const firebaseLogger: Logger = {
  info: (message, fields = {}) => logger.info(message, fields),
  warn: (message, fields = {}) => logger.warn(message, fields),
  error: (message, fields = {}) => logger.error(message, fields),
};
