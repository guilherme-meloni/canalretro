import { GoogleGenAI } from '@google/genai';
import { AIProvider, AIResult } from './ai-assistant';
import { normalizeGeminiCredential } from './gemini-credential';

export class GeminiProvider implements AIProvider {
  constructor(private keyReader:()=>string|null){}
  async generate(input:string, options:{model:string;maxOutputTokens:number;timeoutMs:number;signal?:AbortSignal;jsonSchema?:Record<string,unknown>}):Promise<AIResult>{
    let key:string;
    try { key=normalizeGeminiCredential(this.keyReader()); } catch { throw new Error('Credential unavailable'); }
    const ai=new GoogleGenAI({apiKey:key});
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),options.timeoutMs);
    const abort=()=>controller.abort(); options.signal?.addEventListener('abort',abort,{once:true});
    try {
      const response=await ai.interactions.create({model:options.model,input,background:false,store:false,automatic_continuation:false,generation_config:{max_output_tokens:options.maxOutputTokens},...(options.jsonSchema?{response_format:{type:'text',mime_type:'application/json',schema:options.jsonSchema}}:{})},{timeout_ms:options.timeoutMs,retries:{strategy:'none'},fetch_options:{signal:controller.signal}});
      const usage=(response as any).usage||{};
      return {text:String(response.output_text||''),inputTokens:Number(usage.total_input_tokens||0),outputTokens:Math.max(Number(usage.total_output_tokens||0),Number(usage.total_tokens||0)-Number(usage.total_input_tokens||0))};
    } finally {clearTimeout(timeout);options.signal?.removeEventListener('abort',abort);}
  }
}
