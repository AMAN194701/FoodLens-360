import { DurableObject } from 'cloudflare:workers';
import { GeminiQuotaLedger as Ledger } from './gemini-quota-ledger.ts';
import type { QuotaEnv } from './gemini-quota-policy.ts';

export { default } from './index.ts';

// The Cloudflare entry point also enables private operator bindings and local
// storage introspection. Domain and request tests can import index.ts in Node.
export class GeminiQuotaLedger extends DurableObject<QuotaEnv> {
  private readonly ledger:Ledger;

  constructor(state:ConstructorParameters<typeof Ledger>[0],env:QuotaEnv) {
    super(state,env);
    this.ledger=new Ledger(state,{GEMINI_ENABLED:env.GEMINI_ENABLED,GEMINI_QUOTA_POLICY:env.GEMINI_QUOTA_POLICY});
  }

  fetch(request:Request) { return this.ledger.fetch(request); }
  alarm() { return this.ledger.alarm(); }
}
