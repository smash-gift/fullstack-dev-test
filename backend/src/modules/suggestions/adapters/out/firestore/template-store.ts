import type { TenantId } from '../../../../shared/kernel/index.js';

// Narrow read port over the stored tenant templates. Returns the raw document data (untrusted:
// whoever can write to the database can shape it) or undefined when there is no such document.
// It may reject; the provider turns every failure into the code default.
export interface TemplateStore {
  find(tenantId: TenantId, templateId: string): Promise<unknown>;
}
