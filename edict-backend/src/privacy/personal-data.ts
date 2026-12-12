import {AsyncLocalStorage} from 'node:async_hooks';

/**
 * Pseudonymization of personal numbers in every text sent to a model. Before a call, CPF, CNPJ, RG, PIS/NIS, phones,
 * e-mails and CEPs are found by fixed rules (CPF and CNPJ also by their check digits) and replaced by markers such as
 * [CPF_1]; the map from marker to number stays only in the backend's memory, for one Sophia request (all its model
 * calls share it, so the same number is always the same marker). The model reasons with the markers; its answer gets the
 * numbers back before anything else reads it (tool arguments, the reply shown and stored). Images and PDFs sent for
 * reading are not changed. docs/application/27-pseudonimizacao.md.
 */
export type PersonalKind='CPF'|'CNPJ'|'RG'|'PIS'|'TELEFONE'|'EMAIL'|'CEP'|'MATRICULA'|'DNV';

const digits=(value:string)=>value.replace(/\D/g,'');
export function validCpf(value:string){
 const d=digits(value);
 if(d.length!==11||/^(\d)\1{10}$/.test(d))return false;
 const check=(length:number)=>{let sum=0;for(let i=0;i<length;i++)sum+=Number(d[i])*(length+1-i);const rest=(sum*10)%11;return rest===10?0:rest;};
 return check(9)===Number(d[9])&&check(10)===Number(d[10]);
}
export function validCnpj(value:string){
 const d=digits(value);
 if(d.length!==14||/^(\d)\1{13}$/.test(d))return false;
 const check=(length:number)=>{const weights=length===12?[5,4,3,2,9,8,7,6,5,4,3,2]:[6,5,4,3,2,9,8,7,6,5,4,3,2];
  const sum=weights.reduce((total,weight,i)=>total+Number(d[i])*weight,0);const rest=sum%11;return rest<2?0:11-rest;};
 return check(12)===Number(d[12])&&check(13)===Number(d[13]);
}

/** In the full mask and not a placeholder like 111.111.111-11. */
const masked=(value:string,mask:RegExp)=>mask.test(value)&&!/^(\d)\1+$/.test(digits(value));

/** Rules in order: the first that matches a span wins. Numbers without the expected format are left alone. */
const RULES:{kind:PersonalKind;pattern:RegExp;accept?:(match:string)=>boolean}[]=[
 {kind:'EMAIL',pattern:/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu},
 // Civil registry number of birth, marriage and death certificates: 32 digits in fixed groups (spaces or dots between).
 {kind:'MATRICULA',pattern:/(?<!\d)\d{6}[ .]?\d{2}[ .]?\d{2}[ .]?\d{4}[ .]?\d[ .]?\d{5}[ .]?\d{3}[ .]?\d{7}[ .-]?\d{2}(?!\d)/g},
 // Numbers out of their usual format, recognized by the label right before them.
 {kind:'DNV',pattern:/(?<=\b(?:DNV|NASCIDO\s+VIVO)\b[^\d\n]{0,24})\d[\d.\- ]{8,14}\d(?!\d)/gi},
 {kind:'PIS',pattern:/(?<=\b(?:PIS|NIS|PASEP|NIT)\b[\s:.ºNn°o/]{0,6})\d{3}\.?\d{5}\.?\d{2}-?\d(?!\d)/gi},
 {kind:'CEP',pattern:/(?<=\bCEP[\s:.]{0,4})\d{5}\.?\d{3}(?!\d)/gi},
 // In the full mask (000.000.000-00, 00.000.000/0000-00) or right after their label, the number is a CPF/CNPJ even with
 // wrong check digits (typos, test records); bare digits need valid check digits, or any 11-digit number would match.
 {kind:'CNPJ',pattern:/(?<=\bCNPJ\b[\s:.ºNn°o/]{0,6})\d{14}(?!\d)/gi},
 {kind:'CPF',pattern:/(?<=\bCPF\b[\s:.ºNn°o/]{0,6})\d{11}(?!\d)/gi},
 {kind:'CNPJ',pattern:/(?<!\d|\d\.)\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}(?!\d|\.\d)/g,accept:value=>masked(value,/^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/)||validCnpj(value)},
 {kind:'CPF',pattern:/(?<!\d|\d\.)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d|\.\d)/g,accept:value=>masked(value,/^\d{3}\.\d{3}\.\d{3}-\d{2}$/)||validCpf(value)},
 {kind:'PIS',pattern:/(?<!\d|\d\.)\d{3}\.\d{5}\.\d{2}-\d(?!\d|\.\d)/g},
 {kind:'RG',pattern:/(?<![\w]|\d\.)(?:[A-Z]{2}-?)?\d{1,2}\.\d{3}\.\d{3}(?:-[\dXx])?(?!\d|\.\d)/g},
 {kind:'TELEFONE',pattern:/(?<![\d])(?:\(\d{2}\)\s?|\d{2}\s)9?\d{4}-?\d{4}(?![\d])|(?<![\d-])9\d{4}-\d{4}(?![\d-])/g},
 {kind:'CEP',pattern:/(?<!\d|\d\.)\d{5}-\d{3}(?![\d])/g},
];
const MARKER=/\[?\b(CPF|CNPJ|RG|PIS|TELEFONE|EMAIL|CEP|MATRICULA|DNV)_(\d{1,4})\b\]?/g;

export interface PersonalMatch {kind:PersonalKind;start:number;end:number;value:string}
/** Where each personal number is in a text, by the same rules and order as protect (the first rule wins a span). */
export function personalMatches(text:string):PersonalMatch[]{
 const found:PersonalMatch[]=[];
 const overlaps=(start:number,end:number)=>found.some(item=>start<item.end&&end>item.start);
 for(const rule of RULES)for(const match of text.matchAll(rule.pattern)){
  const start=match.index!,end=start+match[0].length;
  if(rule.accept&&!rule.accept(match[0])||overlaps(start,end))continue;
  found.push({kind:rule.kind,start,end,value:match[0]});
 }
 return found.sort((a,b)=>a.start-b.start);
}

export class PersonalData {
 private readonly byMarker=new Map<string,string>();
 private readonly byValue=new Map<string,string>();
 private readonly counts=new Map<PersonalKind,number>();
 get size(){return this.byMarker.size;}

 private marker(kind:PersonalKind,value:string){
  const key=kind+':'+(kind==='EMAIL'?value.toLowerCase():kind==='RG'?value.toUpperCase():digits(value));
  const known=this.byValue.get(key);if(known)return known;
  const next=(this.counts.get(kind)??0)+1;this.counts.set(kind,next);
  const marker=`[${kind}_${next}]`;
  this.byValue.set(key,marker);this.byMarker.set(marker,value);
  return marker;
 }
 /** Marker of a number found outside a text (covered in an image, for example); the same number keeps the same marker. */
 register(kind:PersonalKind,value:string){return this.marker(kind,value);}
 /** The text with each personal number replaced by its marker. */
 protect(text:string){
  let result=text;
  for(const rule of RULES)result=result.replace(rule.pattern,match=>rule.accept&&!rule.accept(match)?match:this.marker(rule.kind,match));
  return result;
 }
 /** The text with the markers back to the numbers (also when the model drops the brackets). */
 restore(text:string){
  return text.replace(MARKER,(match,kind:string,index:string)=>{
   const value=this.byMarker.get(`[${kind}_${index}]`);if(value===undefined)return match;
   // CPF and CNPJ come back in their standard mask, whatever form they came in (tools take that form).
   const d=digits(value);
   return kind==='CPF'?d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4'):kind==='CNPJ'?d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5'):value;
  });
 }
 /** Every string inside a value (a JSON schema, for example) protected. */
 protectDeep<T>(value:T):T{
  if(typeof value==='string')return this.protect(value) as T;
  if(Array.isArray(value))return value.map(item=>this.protectDeep(item)) as T;
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,this.protectDeep(item)])) as T;
  return value;
 }
}

const scope=new AsyncLocalStorage<PersonalData>();
/** Runs a Sophia request with one map for all its model calls. */
export const withPersonalData=<T>(work:()=>Promise<T>)=>scope.run(new PersonalData(),work);
/** The map of the request in course, or a new one for a call outside a request. */
export const currentPersonalData=()=>scope.getStore()??new PersonalData();
