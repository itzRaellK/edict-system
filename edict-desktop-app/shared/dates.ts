/** Today in Brasília, as an ISO day. */
export const today=(now=new Date())=>new Date(now.getTime()-3*3600000).toISOString().slice(0,10);
/** Presentation follows Brazil; transport and SQL retain date-only ISO strings. */
export function dateToBrazilian(value:string|null):string {
 if(!value)return '';
 const match=/^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(value);
 return match?match[3]+'/'+match[2]+'/'+match[1]:value;
}
export function dateFromBrazilian(value:string|null):string|null|undefined {
 if(!value?.trim())return null;
 const match=/^([0-9]{2})\/([0-9]{2})\/([0-9]{4})$/.exec(value.trim());
 if(!match)return undefined;
 const iso=match[3]+'-'+match[2]+'-'+match[1],date=new Date(iso);
 return Number.isNaN(date.getTime())||date.toISOString().slice(0,10)!==iso?undefined:iso;
}
export function formatBrazilianDateInput(value:string):string {
 const digits=value.replace(/[^0-9]/g,'').slice(0,8);
 return digits.slice(0,2)+(digits.length>2?'/'+digits.slice(2,4):'')+(digits.length>4?'/'+digits.slice(4):'');
}
