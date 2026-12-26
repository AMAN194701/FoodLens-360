import { asRecord } from '../shared/label-text.ts';
import { leaseGrace, maxCooldown, nextQuotaDay, parseQuotaPolicy, requestTimeout, stageTimeouts } from './gemini-quota-policy.ts';
import type { GeminiStage, QuotaEnv } from './gemini-quota-policy.ts';

type Scalar = string | number | null;
type Row = Record<string,Scalar>;
type Storage = {
  sql:{exec<T extends Row=Row>(statement:string,...values:Scalar[]):Iterable<T>};
  transactionSync<T>(work:()=>T):T;
  getAlarm():Promise<number|null>;
  setAlarm(at:number):Promise<void>;
};
type Limit = { minute:number; day:number; concurrent:number };
type Window = { kind:'minute'|'day'; until:number };
type Active = { count:number; next:number|null };

const cleanupInterval=300_000;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const routes=['scan','planner'];
const stages=Object.keys(stageTimeouts) as GeminiStage[];
const validId=(id:unknown):id is string=>typeof id==='string' && uuid.test(id);
const failure=(status:number,retryAfter?:number)=>Response.json({retryAfter},{status});

// Only an internal Durable Object binding can call this class. The API Worker
// never forwards browser requests to its paths or exposes its operator control.
export class GeminiQuotaLedger {
  private readonly storage:Storage;
  private readonly policy;
  private readonly enabled:boolean;

  constructor(state:{storage:Storage},env:Pick<QuotaEnv,'GEMINI_ENABLED'|'GEMINI_QUOTA_POLICY'>) {
    this.storage=state.storage;
    this.enabled=env.GEMINI_ENABLED==='true';
    this.policy=parseQuotaPolicy(env.GEMINI_QUOTA_POLICY);
    this.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS counters (
        scope TEXT NOT NULL, kind TEXT NOT NULL, until INTEGER NOT NULL, used INTEGER NOT NULL,
        PRIMARY KEY (scope, kind, until)
      );
      CREATE INDEX IF NOT EXISTS counter_expiry ON counters(until);
      CREATE TABLE IF NOT EXISTS leases (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, scope TEXT NOT NULL, client_scope TEXT, route TEXT, until INTEGER NOT NULL,
        stages INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS lease_expiry ON leases(until);
      CREATE INDEX IF NOT EXISTS lease_scope ON leases(kind,scope,until);
      CREATE INDEX IF NOT EXISTS lease_client ON leases(kind,client_scope,until);
      CREATE TABLE IF NOT EXISTS control (id INTEGER PRIMARY KEY CHECK(id=1), halted INTEGER NOT NULL, cooldown INTEGER NOT NULL);
      INSERT OR IGNORE INTO control VALUES(1,0,0);
    `);
  }

  private windows(now:number):Window[] {
    // Retain each one-second bucket for at least 60 seconds after its last possible request.
    return [{kind:'minute',until:Math.floor(now/1000)*1000+61_000},{kind:'day',until:nextQuotaDay(now)}];
  }

  private count(scope:string,kind:Window['kind'],now:number) {
    return Array.from(this.storage.sql.exec<Active>(
      'SELECT COALESCE(SUM(used),0) AS count, MIN(until) AS next FROM counters WHERE scope=? AND kind=? AND until>?',scope,kind,now,
    ))[0]!;
  }

  private active(kind:'request'|'call',scope:string|null,now:number,field:'scope'|'client_scope'='scope') {
    return Array.from(this.storage.sql.exec<Active>(
      `SELECT COUNT(*) AS count, MIN(until) AS next FROM leases WHERE kind=? AND until>?${scope===null ? '' : ` AND ${field}=?`}`,
      kind,now,...(scope===null ? [] : [scope]),
    ))[0]!;
  }

  private blockedUntil(scope:string,kind:'request'|'call',leaseScope:string|null,limit:Limit,windows:Window[],now:number) {
    let blocked=0;
    for (const window of windows) {
      const state=this.count(scope,window.kind,now);
      if (state.count>=limit[window.kind]) blocked=Math.max(blocked,state.next ?? window.until);
    }
    const active=this.active(kind,leaseScope,now);
    if (active.count>=limit.concurrent) blocked=Math.max(blocked,active.next ?? now+1000);
    return blocked;
  }

  private increment(scope:string,windows:Window[]) {
    for (const {kind,until} of windows) this.storage.sql.exec(
      'INSERT INTO counters VALUES(?,?,?,1) ON CONFLICT(scope,kind,until) DO UPDATE SET used=used+1',scope,kind,until,
    );
  }

  private gate(now:number) {
    const state=Array.from(this.storage.sql.exec<{halted:number;cooldown:number}>('SELECT halted,cooldown FROM control WHERE id=1'))[0]!;
    if (!this.enabled || !this.policy || state.halted) return failure(503);
    if (state.cooldown>now) return Response.json({
      retryAfter:Math.ceil((state.cooldown-now)/1000),reason:'provider_cooldown',
    },{status:429});
  }

  private providerBlocked(model:string,primary:boolean,scope:string,windows:Window[],now:number) {
    const {client,project,models}=this.policy!;
    const cap=models.get(model)!;
    const available=(limit:typeof project)=>primary ? limit : {
      minute:limit.minute-limit.primaryReserve.minute,day:limit.day-limit.primaryReserve.day,
      concurrent:limit.concurrent-limit.primaryReserve.concurrent,
    };
    const clientCalls=this.active('call',scope,now,'client_scope');
    return Math.max(this.blockedUntil('project','call',null,available(project),windows,now),
      this.blockedUntil(`model:${model}`,'call',`model:${model}`,available(cap),windows,now),
      clientCalls.count>=client.concurrent ? clientCalls.next ?? now+1000 : 0);
  }

  private admit(data:Record<string,unknown>,now:number) {
    if (!validId(data.id) || typeof data.model!=='string' || typeof data.client!=='string' || !/^[0-9a-f]{64}$/.test(data.client)
      || typeof data.route!=='string' || !routes.includes(data.route)) return failure(400);
    const gate=this.gate(now);
    if (gate) return gate;
    const {client,ingress,models}=this.policy!;
    if (!models.has(data.model)) return failure(503);
    const scope=`client:${data.client}`;
    const windows=this.windows(now);
    const held=Math.max(this.blockedUntil(scope,'request',scope,client,windows,now),
      this.blockedUntil('ingress','request',null,ingress,windows,now),
      this.providerBlocked(data.model,data.route==='scan',scope,windows,now));
    if (held>now) return failure(429,Math.ceil((held-now)/1000));
    const expires=now+requestTimeout+leaseGrace;
    this.storage.sql.exec('INSERT INTO leases(id,kind,scope,route,until) VALUES(?,?,?,?,?)',data.id,'request',scope,data.route,expires);
    this.increment(scope,windows);
    this.increment('ingress',windows);
    return Response.json({expires});
  }

  private reserve(data:Record<string,unknown>,now:number) {
    if (!validId(data.id) || !validId(data.request) || typeof data.model!=='string'
      || typeof data.stage!=='string' || !stages.includes(data.stage as GeminiStage)) return failure(400);
    const gate=this.gate(now);
    if (gate) return gate;
    if (!this.policy!.models.has(data.model)) return failure(503);
    const stage=data.stage as GeminiStage;
    const photo=stage==='extract' || stage==='recover' || stage==='summary';
    const parent=Array.from(this.storage.sql.exec<{route:string;stages:number;until:number;scope:string}>(
      "SELECT route,stages,until,scope FROM leases WHERE id=? AND kind='request' AND until>?",data.request,now,
    ))[0];
    const bit=1<<stages.indexOf(stage);
    if (!parent || parent.route!==(photo ? 'scan' : stage) || (parent.stages&bit)
      || (photo && stage!=='extract' && !(parent.stages&1))) return failure(503);
    const windows=this.windows(now);
    const scope=`model:${data.model}`;
    const held=this.providerBlocked(data.model,stage==='extract',parent.scope,windows,now);
    if (held>now) return failure(429,Math.ceil((held-now)/1000));
    const expires=Math.min(now+stageTimeouts[stage],parent.until-leaseGrace);
    if (expires<=now) return failure(503);
    this.storage.sql.exec('INSERT INTO leases(id,kind,scope,client_scope,until) VALUES(?,?,?,?,?)',data.id,'call',scope,parent.scope,expires+leaseGrace);
    this.storage.sql.exec('UPDATE leases SET stages=stages|? WHERE id=?',bit,data.request);
    this.increment('project',windows);
    this.increment(scope,windows);
    return Response.json({expires});
  }

  async fetch(request:Request) {
    if (request.method!=='POST') return failure(405);
    const data=asRecord(await request.json().catch(()=>undefined));
    if (!data) return failure(400);
    const now=Date.now();
    const action=new URL(request.url).pathname;
    const response=this.storage.transactionSync(()=>{
      switch (action) {
        case '/admit':return this.admit(data,now);
        case '/reserve':return this.reserve(data,now);
        case '/release': {
          if (!validId(data.id) || (data.kind!=='request' && data.kind!=='call')) return failure(400);
          this.storage.sql.exec('DELETE FROM leases WHERE id=? AND kind=?',data.id,data.kind);
          return new Response(null,{status:204});
        }
        case '/cooldown': {
          if (typeof data.seconds!=='number' || !Number.isSafeInteger(data.seconds)
            || data.seconds<1 || data.seconds>maxCooldown) return failure(400);
          this.storage.sql.exec('UPDATE control SET cooldown=MAX(cooldown,?) WHERE id=1',now+data.seconds*1000);
          return new Response(null,{status:204});
        }
        case '/control': {
          if (typeof data.halted!=='boolean') return failure(400);
          this.storage.sql.exec('UPDATE control SET halted=? WHERE id=1',Number(data.halted));
          return new Response(null,{status:204});
        }
        default:return failure(404);
      }
    });
    if (response.ok && (action==='/admit' || action==='/reserve') && await this.storage.getAlarm()===null) {
      await this.storage.setAlarm(now+cleanupInterval);
    }
    return response;
  }

  async alarm() {
    const now=Date.now();
    const next=this.storage.transactionSync(()=>{
      let expiry: number|null=null;
      for (const table of ['counters','leases']) {
        this.storage.sql.exec(`DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} WHERE until<=? ORDER BY until LIMIT 256)`,now);
        const remaining=Array.from(this.storage.sql.exec<{until:number|null}>(`SELECT MIN(until) AS until FROM ${table}`))[0]?.until;
        if (remaining!=null) expiry=expiry===null ? remaining : Math.min(expiry,remaining);
      }
      return expiry;
    });
    if (next!==null) await this.storage.setAlarm(Math.max(now+1000,Math.min(now+cleanupInterval,next)));
  }
}
