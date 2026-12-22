import {viewQuery,optionsQuery,where,searchable} from './view-query.js';
import {rowQuery,saveWrite,type TableWrite} from './table-write.js';
import {FIRST_YEAR,periodRange} from './period.js';

/**
 * Integrações → IA (schema ai, docs/database/supabase/ai/readme.md): every model call with its cost, read through
 * ai.usage_overview (100 per page, newest first), filter options through ai.usage_filter_options (20 per page), the
 * figures through ai.usage_totals and the price list through ai.prices_overview, written straight to ai.prices.
 */
export type AiProvider='openai'|'anthropic'|'local';
export const providerLabels:Record<AiProvider,string>={openai:'OpenAI',anthropic:'Anthropic',local:'Modelo próprio'};
export interface AiUsage {
 id:string;occurred_at:string;provider:AiProvider;model:string;tier:'fast'|'balanced'|'strong'|null;kind:'response'|'embedding';
 input_tokens:number;cached_input_tokens:number;output_tokens:number;cost:number|null;currency:string|null;
 feature_name:string;agent_name:string|null;actor_name:string|null;
}
export interface AiPrice {
 id:string;provider:AiProvider;model:string;input_price:number;cached_input_price:number|null;output_price:number;currency:string;
 valid_from:string;status:'active'|'inactive';updated_at:string;
}
export interface AiPriceValues {provider:AiProvider;model:string;input_price:number;cached_input_price:number|null;output_price:number;valid_from:string}
/** Figures of a period: cost per currency, calls, tokens and calls still without a price. */
export interface AiTotals {costs:{currency:string;cost:number}[];calls:number;input_tokens:number;output_tokens:number;unpriced:number}
export interface AiFilters {period:'month'|'year';year:number;month:number;provider?:AiProvider;model?:string;feature?:string;agent?:string;actor?:string}
export type AiOptionField='provider'|'model'|'feature'|'agent'|'actor';
export type AiOperation='list'|'options'|'totals'|'prices'|'savePrice'|'removePrice';
export type AiFailure='denied'|'validation'|'not_found'|'unavailable'|'failed';
export type AiResult<T>={ok:true;data:T}|{ok:false;code:AiFailure};
export interface AiPage<T> {rows:T[];nextCursor:string|null}
export interface AiOptionPage {options:{value:string;label:string}[];nextOffset:number|null}
export interface AiBridge {
 list(input:{after?:string|null;filters:AiFilters}):Promise<AiResult<AiPage<AiUsage>>>;
 options(input:{field:AiOptionField;search?:string;offset?:number}):Promise<AiResult<AiOptionPage>>;
 totals(input:{from:string;to:string}):Promise<AiResult<AiTotals>>;
 prices(input:{after?:string|null}):Promise<AiResult<AiPage<AiPrice>>>;
 savePrice(input:{id:string|null;values:AiPriceValues}):Promise<AiResult<AiPrice>>;
 removePrice(input:{id:string}):Promise<AiResult<null>>;
}
export const aiMessages:Record<AiFailure,string>={denied:'Sua sessão não permite ver o uso de IA.',validation:'Confira os dados informados.',
 not_found:'Esse preço não existe mais.',unavailable:'Não consegui carregar o uso de IA agora.',failed:'Não consegui ler o uso de IA.'};

const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const text=(value:unknown,max=400):value is string=>typeof value==='string'&&value.length<=max;
const instant=(value:unknown):value is string=>text(value,64)&&!Number.isNaN(Date.parse(value));
const providers=Object.keys(providerLabels) as AiProvider[];
const fields:AiOptionField[]=['provider','model','feature','agent','actor'];
const offsetValid=(value:unknown)=>value===undefined||Number.isSafeInteger(value)&&(value as number)>=0&&(value as number)<=2147483627;
/** numeric arrives as text from PostgREST. */
const amount=(value:unknown)=>{const parsed=typeof value==='number'?value:typeof value==='string'&&value.trim()?Number(value):NaN;return Number.isFinite(parsed)?parsed:null;};
const usageSelect='id,occurred_at,provider,model,tier,kind,input_tokens,cached_input_tokens,output_tokens,cost,currency,feature_name,agent_name,actor_name';
const priceSelect='id,provider,model,input_price,cached_input_price,output_price,currency,valid_from,status,updated_at';
const MAX_PRICE=1000000;

export function aiFilters(value:unknown):AiFilters|null {
 if(!object(value)||!['month','year'].includes(value.period as string))return null;
 const {year,month}=value;
 if(!Number.isInteger(year)||(year as number)<FIRST_YEAR||(year as number)>2100||!Number.isInteger(month)||(month as number)<1||(month as number)>12)return null;
 if(value.provider!==undefined&&!providers.includes(value.provider as AiProvider))return null;
 if(value.model!==undefined&&!(text(value.model,120)&&value.model.trim()))return null;
 for(const key of ['feature','agent','actor'] as const)if(value[key]!==undefined&&!uuid(value[key]))return null;
 return {period:value.period as AiFilters['period'],year:year as number,month:month as number,
  ...(value.provider?{provider:value.provider as AiProvider}:{}),...(value.model?{model:value.model as string}:{}),
  ...(value.feature?{feature:value.feature as string}:{}),...(value.agent?{agent:value.agent as string}:{}),...(value.actor?{actor:value.actor as string}:{})};
}
/** Checks a price before it is written; the database checks it again. */
export function aiPriceValues(value:unknown):AiPriceValues|null {
 if(!object(value)||!providers.includes(value.provider as AiProvider)||!(text(value.model,120)&&value.model.trim())||!instant(value.valid_from))return null;
 const price=(item:unknown)=>typeof item==='number'&&Number.isFinite(item)&&item>=0&&item<=MAX_PRICE;
 if(!price(value.input_price)||!price(value.output_price)||value.cached_input_price!==null&&!price(value.cached_input_price))return null;
 return {provider:value.provider as AiProvider,model:(value.model as string).trim(),input_price:value.input_price as number,
  cached_input_price:value.cached_input_price as number|null,output_price:value.output_price as number,valid_from:value.valid_from as string};
}
const cursorOf=(row:{occurred_at:string;id:string})=>row.occurred_at+'|'+row.id;
function readCursor(value:unknown):{at:string;id:string}|null {
 if(!text(value,80))return null;
 const [at,id]=value.split('|');
 return at&&!Number.isNaN(Date.parse(at))&&uuid(id)?{at,id}:null;
}
const offsetCursor=(value:unknown)=>value===undefined||value===null?0:typeof value==='string'&&/^\d{1,9}$/.test(value)?Number(value):null;

export function aiRequest(operation:AiOperation,input:unknown={}){
 if(!object(input))return null;
 if(operation==='options'){
  if(!fields.includes(input.field as AiOptionField)||input.search!==undefined&&!text(input.search,120)||!offsetValid(input.offset))return null;
  const query=optionsQuery('ai','usage_filter_options',Number(input.offset??0));where(query,'field',input.field as string);
  return searchable(query,String(input.search??''),['label']);
 }
 if(operation==='totals'){
  if(!instant(input.from)||!instant(input.to)||Date.parse(input.to)<=Date.parse(input.from))return null;
  return {rpc:'usage_totals' as const,args:{p_from:input.from,p_to:input.to}};
 }
 if(operation==='prices'){
  const offset=offsetCursor(input.after);if(offset===null)return null;
  const query=viewQuery('ai','prices_overview',priceSelect);query.order=['provider','model','-valid_from','id'];query.offset=offset;return query;
 }
 if(operation==='savePrice'){
  if(input.id!==null&&!uuid(input.id))return null;
  const values=aiPriceValues(input.values);if(!values)return null;
  return saveWrite('ai','prices',input.id as string|null,{...values},rowQuery('ai','prices_overview',priceSelect));
 }
 if(operation==='removePrice'){
  if(!uuid(input.id))return null;
  const write:TableWrite={write:'delete',schema:'ai',table:'prices',id:input.id};return write;
 }
 if(operation!=='list')return null;
 const filters=aiFilters(input.filters);if(!filters)return null;
 const after=input.after===undefined||input.after===null?null:readCursor(input.after);
 if(input.after!==undefined&&input.after!==null&&!after)return null;
 const {from,to}=periodRange(filters);
 const query=viewQuery('ai','usage_overview',usageSelect);
 query.order=['-occurred_at','-id'];
 where(query,'occurred_at',from,'gte');where(query,'occurred_at',to,'lt');
 if(after)query.filters.push({column:'',operator:'or',value:`occurred_at.lt.${JSON.stringify(after.at)},and(occurred_at.eq.${JSON.stringify(after.at)},id.lt.${after.id})`});
 if(filters.provider)where(query,'provider',filters.provider);
 if(filters.model)where(query,'model',filters.model);
 if(filters.feature)where(query,'feature_id',filters.feature);
 if(filters.agent)where(query,'agent_id',filters.agent);
 if(filters.actor)where(query,'actor_id',filters.actor);
 return query;
}

function usageRow(value:unknown):AiUsage|null {
 if(!object(value)||!uuid(value.id)||!instant(value.occurred_at)||!providers.includes(value.provider as AiProvider)||!text(value.model,120)
  ||!(value.tier===null||['fast','balanced','strong'].includes(value.tier as string))||!['response','embedding'].includes(value.kind as string)
  ||![value.input_tokens,value.cached_input_tokens,value.output_tokens].every(item=>Number.isSafeInteger(item)&&(item as number)>=0)
  ||!text(value.feature_name)||!(value.agent_name===null||text(value.agent_name))||!(value.actor_name===null||text(value.actor_name))
  ||!(value.currency===null||text(value.currency,3)))return null;
 const cost=value.cost===null?null:amount(value.cost);
 if(value.cost!==null&&cost===null)return null;
 return {id:value.id,occurred_at:value.occurred_at,provider:value.provider as AiProvider,model:value.model,tier:value.tier as AiUsage['tier'],kind:value.kind as AiUsage['kind'],
  input_tokens:value.input_tokens as number,cached_input_tokens:value.cached_input_tokens as number,output_tokens:value.output_tokens as number,
  cost,currency:value.currency as string|null,feature_name:value.feature_name,agent_name:value.agent_name as string|null,actor_name:value.actor_name as string|null};
}
export function aiPrice(value:unknown):AiPrice|null {
 const row=Array.isArray(value)?value[0]:value;
 if(!object(row)||!uuid(row.id)||!providers.includes(row.provider as AiProvider)||!text(row.model,120)||!text(row.currency,3)||!instant(row.valid_from)
  ||(row.status!=='active'&&row.status!=='inactive')||!instant(row.updated_at))return null;
 const input=amount(row.input_price),output=amount(row.output_price),cached=row.cached_input_price===null?null:amount(row.cached_input_price);
 if(input===null||output===null||row.cached_input_price!==null&&cached===null)return null;
 return {id:row.id,provider:row.provider as AiProvider,model:row.model,input_price:input,cached_input_price:cached,output_price:output,currency:row.currency,
  valid_from:row.valid_from,status:row.status,updated_at:row.updated_at};
}

export function aiResponse(operation:AiOperation,value:unknown,input:unknown):AiPage<AiUsage>|AiPage<AiPrice>|AiOptionPage|AiTotals|AiPrice|null {
 if(operation==='options'){
  if(!Array.isArray(value))return null;
  const options=value.filter(object).filter(row=>text(row.value)&&text(row.label)).map(row=>({value:row.value as string,label:row.label as string}));
  if(options.length!==value.length)return null;
  const offset=Number((input as {offset?:number}).offset??0);
  return {options,nextOffset:options.length===20?offset+20:null};
 }
 if(operation==='totals'){
  if(!Array.isArray(value))return null;
  const totals:AiTotals={costs:[],calls:0,input_tokens:0,output_tokens:0,unpriced:0};
  for(const row of value){
   if(!object(row))return null;
   const calls=amount(row.calls),inputTokens=amount(row.input_tokens),outputTokens=amount(row.output_tokens),unpriced=amount(row.unpriced),cost=row.cost===null?null:amount(row.cost);
   if(calls===null||inputTokens===null||outputTokens===null||unpriced===null)return null;
   totals.calls+=calls;totals.input_tokens+=inputTokens;totals.output_tokens+=outputTokens;totals.unpriced+=unpriced;
   if(text(row.currency,3)&&cost!==null)totals.costs.push({currency:row.currency,cost});
  }
  return totals;
 }
 if(operation==='savePrice')return aiPrice(value);
 if(!Array.isArray(value))return null;
 if(operation==='prices'){
  const rows=value.map(aiPrice);if(!rows.every(Boolean))return null;
  const offset=offsetCursor((input as {after?:unknown}).after)??0;
  return {rows:rows as AiPrice[],nextCursor:rows.length===100?String(offset+100):null};
 }
 const rows=value.map(usageRow);if(!rows.every(Boolean))return null;
 const last=rows.at(-1);
 return {rows:rows as AiUsage[],nextCursor:rows.length===100&&last?cursorOf(last):null};
}
