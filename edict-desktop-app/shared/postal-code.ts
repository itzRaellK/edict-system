import type {ProfileReference} from './profile.js';
export interface PostalAddress {postal_code:string;address:string;neighborhood:string;city:ProfileReference|null}
export type PostalResult={ok:true;data:PostalAddress}|{ok:false;code:'validation'|'not_found'|'denied'|'unavailable'};
export function postalDigits(input:unknown):string|null {
 if(typeof input!=='string'||!/^([0-9]{8}|[0-9]{5}-[0-9]{3})$/.test(input.trim()))return null;
 return input.trim().replace('-','');
}
export function parsePostalResponse(value:unknown,requested:string){
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const data=value as Record<string,unknown>;
 if(data.erro===true||data.erro==='true')return {notFound:true as const};
 if(postalDigits(data.cep)!==requested||typeof data.ibge!=='string'||!/^\d{7}$/.test(data.ibge)||typeof data.uf!=='string'||!/^([A-Z]{2})$/.test(data.uf))return null;
 if(typeof data.logradouro!=='string'||data.logradouro.length>4096||typeof data.bairro!=='string'||data.bairro.length>4096)return null;
 return {notFound:false as const,postal_code:requested.slice(0,5)+'-'+requested.slice(5),address:data.logradouro,neighborhood:data.bairro,ibge:data.ibge,state:data.uf};
}
