import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { normalizeGeminiCredential } from './gemini-credential';

export type AIErrorCode = 'missing_credential'|'invalid_credential'|'rate_limited'|'timeout'|'network'|'model_unavailable'|'local_limit'|'invalid_response'|'provider_error';
export class AIServiceError extends Error { constructor(public code: AIErrorCode, message: string, public retryAfterMs?: number) { super(message); this.name = 'AIServiceError'; } }
export type AIResult = { text: string; inputTokens: number; outputTokens: number };
export interface AIProvider { generate(input: string, options: { model: string; maxOutputTokens: number; timeoutMs: number; signal?: AbortSignal; jsonSchema?: Record<string, unknown> }): Promise<AIResult> }
export type AISettings = { provider: 'gemini'; model: string; assistanceEnabled: boolean; limits: { rpm: number; rpd: number; inputTokens: number; outputTokens: number; dailyTokens: number }; lastTestAt: number|null; lastTestStatus: string|null };
export type AIStatus = { provider: 'gemini'; model: string; credentialConfigured: boolean; assistanceEnabled: boolean; settings: AISettings['limits']; connection: { lastTestAt: number|null; status: string|null }; today: { requests: number; failures: number; inputTokens: number; outputTokens: number; totalTokens: number } };

// Legacy preflight failures have zero duration and no reported usage.
export const SENT_SQL = `NOT (duration_ms=0 AND input_tokens=0 AND output_tokens=0
  AND COALESCE(error_code,'') IN ('local_limit','missing_credential','invalid_credential'))`;

function transportSchema(schema:z.ZodType){
  // Interactions rejects complex bounded nested arrays. Keep all bounds in Zod.
  const full=z.toJSONSchema(schema);
  return JSON.parse(JSON.stringify(full,(key,value)=>
    ['$schema','minLength','maxLength','maximum','minimum','exclusiveMinimum'].includes(key)
    || (key==='maxItems' && value>1) ? undefined : value));
}

const KEY_PATH = process.env.CANALRETRO_AI_KEY_PATH || path.resolve(process.cwd(), '.dev-v6/secrets/gemini-api-key');
export function readGeminiKey(): string | null {
  try { const stored = fs.readFileSync(KEY_PATH, 'utf8'); const key = stored.endsWith('\n') ? stored.slice(0, -1) : stored; return key || null; } catch { return null; }
}

export class AIAssistantService {
  constructor(private db: Database.Database, private provider: AIProvider, private now: () => number = Date.now, private keyReader = readGeminiKey) {}
  settings(): AISettings {
    const row = this.db.prepare('SELECT * FROM ai_assistant_settings WHERE id=1').get() as any;
    return { provider: 'gemini', model: row.model, assistanceEnabled: Boolean(row.assistance_enabled), limits: { rpm: row.local_rpm, rpd: row.local_rpd, inputTokens: row.local_input_tokens, outputTokens: row.local_output_tokens, dailyTokens: row.local_daily_tokens }, lastTestAt: row.last_test_at ?? null, lastTestStatus: row.last_test_status ?? null };
  }
  status(): AIStatus {
    const today = this.localDay(this.now());
    const stats = this.db.prepare(`SELECT COUNT(*) requests,COALESCE(SUM(status='failure'),0) failures,COALESCE(SUM(input_tokens),0) inputTokens,COALESCE(SUM(output_tokens),0) outputTokens FROM ai_usage_events WHERE ${SENT_SQL} AND local_day=?`).get(today) as any;
    const settings = this.settings();
    let credentialConfigured=false; try { normalizeGeminiCredential(this.keyReader()); credentialConfigured=true; } catch {}
    return { provider:'gemini', model:settings.model, credentialConfigured, assistanceEnabled:settings.assistanceEnabled, settings:settings.limits, connection:{lastTestAt:settings.lastTestAt,status:settings.lastTestStatus}, today:{requests:stats.requests,failures:stats.failures,inputTokens:stats.inputTokens,outputTokens:stats.outputTokens,totalTokens:stats.inputTokens+stats.outputTokens} };
  }
  updateSettings(input: unknown): AIStatus {
    const schema=z.object({model:z.string().min(1).max(100).optional(),assistanceEnabled:z.boolean().optional(),limits:z.object({rpm:z.number().int().min(1).max(60),rpd:z.number().int().min(1).max(1000),inputTokens:z.number().int().min(1).max(100000),outputTokens:z.number().int().min(1).max(8192),dailyTokens:z.number().int().min(1).max(1000000)}).optional()}).strict();
    const parsed=schema.safeParse(input); if(!parsed.success) throw new AIServiceError('provider_error','Configuração inválida.');
    const old=this.settings(), next={...old,...parsed.data,limits:{...old.limits,...parsed.data.limits}};
    this.db.prepare(`UPDATE ai_assistant_settings SET model=?,assistance_enabled=?,local_rpm=?,local_rpd=?,local_input_tokens=?,local_output_tokens=?,local_daily_tokens=?,updated_at=? WHERE id=1`).run(next.model,next.assistanceEnabled?1:0,next.limits.rpm,next.limits.rpd,next.limits.inputTokens,next.limits.outputTokens,next.limits.dailyTokens,this.now());
    return this.status();
  }
  async testConnection(signal?: AbortSignal): Promise<AIStatus> {
    const result=await this.call('test_connection','Responda somente com a palavra OK.',signal);
    const ok=/\bOK\b/i.test(result.text); const at=this.now();
    this.db.prepare('UPDATE ai_assistant_settings SET last_test_at=?,last_test_status=?,updated_at=? WHERE id=1').run(at,ok?'success':'unexpected_response',at);
    if(!ok) throw new AIServiceError('invalid_response','A conexão respondeu, mas o retorno de validação foi inesperado.');
    return this.status();
  }
  async generateText(input: string, signal?: AbortSignal): Promise<AIResult> { return this.call('text',input,signal); }
  async generateJson<T>(input:string,schema:z.ZodType<T>,signal?:AbortSignal,onSend?:()=>void,validate?:(data:T)=>void,onUsage?:(input:number,output:number)=>void,normalize?:(value:unknown)=>unknown):Promise<T>{
    let parsed!:T;
    await this.call('json',input,signal,transportSchema(schema),onSend,text=>{
      let value:unknown;
      try { value=JSON.parse(text); } catch { throw new AIServiceError('invalid_response','Resposta sem JSON válido ou truncada. Confira o limite de saída.'); }
      const checked=schema.safeParse(normalize?normalize(value):value);
      if(!checked.success) throw new AIServiceError('invalid_response','Resposta fora do schema ('+checked.error.issues[0].code+').');
      parsed=checked.data;
      validate?.(parsed);
    },onUsage);
    return parsed;
  }
  private localDay(now:number): string { return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now); }
  private async call(operation:string,input:string,signal?:AbortSignal,jsonSchema?:Record<string,unknown>,onSend?:()=>void,validate?:(text:string)=>void,onUsage?:(input:number,output:number)=>void):Promise<AIResult>{
    const settings=this.settings(), initialNow=this.now(), day=this.localDay(initialNow), insert=this.db.prepare(`INSERT INTO ai_usage_events(created_at,local_day,model,operation,status,input_tokens,output_tokens,error_code,duration_ms) VALUES(?,?,?,?,?,?,?,?,?)`);
    const rawKey=this.keyReader(); let key:string;
    try { key=normalizeGeminiCredential(rawKey); }
    catch { const missing=rawKey===null; insert.run(initialNow,day,settings.model,operation,'failure',0,0,missing?'missing_credential':'invalid_credential',0); if(missing)throw new AIServiceError('missing_credential','Chave ainda não configurada. Execute npm run ai:setup no terminal do servidor.'); throw new AIServiceError('invalid_credential','A chave configurada está vazia ou contém caracteres inválidos.'); }
    if(typeof input!=='string'||!input.trim()||input.length>100000) throw new AIServiceError('provider_error','Solicitação inválida.');
    const now=this.now(), estimate=Math.ceil(Buffer.byteLength(input,'utf8')/2);
    const counts=this.db.prepare(`SELECT COUNT(*) count,COALESCE(SUM(input_tokens+output_tokens),0) tokens FROM ai_usage_events WHERE ${SENT_SQL} AND local_day=?`).get(day) as any;
    const minute=this.db.prepare(`SELECT COUNT(*) count FROM ai_usage_events WHERE ${SENT_SQL} AND created_at>=?`).get(now-60000) as any;
    const reason=counts.count>=settings.limits.rpd?'RPD':
      estimate>settings.limits.inputTokens?'Entrada estimada '+estimate+' / '+settings.limits.inputTokens:
      counts.tokens>=settings.limits.dailyTokens?'Tokens diários':minute.count>=settings.limits.rpm?'RPM':null;
    if(reason){
      let retryAfterMs:number|undefined;
      if(reason==='RPM'){
        const event=this.db.prepare(`SELECT created_at FROM ai_usage_events WHERE ${SENT_SQL}
          AND created_at>=? ORDER BY created_at DESC LIMIT 1 OFFSET ?`).get(now-60000,settings.limits.rpm-1) as any;
        if(event)retryAfterMs=Math.max(1,event.created_at+60001-now);
      }
      insert.run(now,day,settings.model,operation,'failure',0,0,'local_limit',0);
      throw new AIServiceError('local_limit','Limite local atingido antes do envio. '+reason+'.',retryAfterMs);
    }
    onSend?.();
    const started=this.now();
    let result:AIResult|undefined;
    let failure:AIServiceError|undefined;
    try {
      result=await this.provider.generate(input,{model:settings.model,maxOutputTokens:settings.limits.outputTokens,timeoutMs:20000,signal,jsonSchema});
      if(result.inputTokens>settings.limits.inputTokens||counts.tokens+result.inputTokens+result.outputTokens>settings.limits.dailyTokens)
        throw new AIServiceError('local_limit','O consumo informado após o envio ultrapassou o limite local.');
      validate?.(result.text);
      return result;
    } catch(error) {
      failure=error instanceof AIServiceError?error:mapProviderError(error);
      throw failure;
    } finally {
      insert.run(this.now(),day,settings.model,operation,failure?'failure':'success',result?.inputTokens||0,result?.outputTokens||0,failure?.code??null,Math.max(1,this.now()-started));
      onUsage?.(result?.inputTokens||0,result?.outputTokens||0);
    }
  }
}

export function mapProviderError(error:unknown):AIServiceError {
  const e=error as any;
  const status=Number(e?.status||e?.statusCode||e?.response?.status);
  const mapped=classifyError(error);
  if(!Number.isInteger(status)||status<400||status>599)return mapped;
  // Never persist raw provider text, which may echo credentials or the prompt.
  const msg=String(e?.message||'');
  const reason=/too many states|too complex|complexity/i.test(msg)?'Schema complexo demais.':
    /schema|response_format/i.test(msg)?'Formato de resposta ou schema recusado.':
    status===400?'Parâmetros inválidos.':mapped.message;
  return new AIServiceError(mapped.code,'Gemini HTTP '+status+' · '+reason);
}
function classifyError(error:unknown):AIServiceError {
  const err=error as any, status=Number(err?.status||err?.statusCode||err?.response?.status), message=String(err?.message||'');
  if(status===429) return new AIServiceError('rate_limited','Limite do provedor atingido. Aguarde e confira as cotas do projeto no AI Studio.');
  if(status===401||status===403) return new AIServiceError('invalid_credential','A chave foi recusada pelo provedor.');
  if(status===404) return new AIServiceError('model_unavailable','O modelo configurado não está disponível para esta conta.');
  if(/timeout|timed out|aborted/i.test(message)||err?.name==='AbortError') return new AIServiceError('timeout','A solicitação excedeu o tempo limite.');
  if(/ENOTFOUND|EAI_AGAIN|ECONN|network|fetch failed/i.test(message)) return new AIServiceError('network','Serviço temporariamente indisponível. Verifique a conexão do servidor.');
  return new AIServiceError('provider_error','Falha do SDK ou provedor sem código HTTP disponível.');
}
