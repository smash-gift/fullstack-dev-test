import type { TenantId } from '../../../../../shared/kernel/index.js';
import type { TemplateStore } from '../template-store.js';

// Test double keyed by tenant AND id, like the real path, so a lookup under the wrong tenant
// misses just as it does in Firestore.
export class InMemoryTemplateStore implements TemplateStore {
  private readonly docs = new Map<string, unknown>();

  put(tenantId: string, templateId: string, data: unknown): void {
    this.docs.set(`${tenantId}/${templateId}`, data);
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async port
  async find(tenantId: TenantId, templateId: string): Promise<unknown> {
    return this.docs.get(`${tenantId.value}/${templateId}`);
  }
}
