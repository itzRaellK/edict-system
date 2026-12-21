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
 // A separator typed after one digit closes the day or the month: 5/3/1996 becomes 05/03/1996.
 const padded=value.trim().replace(/^([0-9])[^0-9]+/,'0$1/').replace(/^([0-9]{2}[^0-9]*)([0-9])[^0-9]+/,(_,day,month)=>day+'0'+month+'/');
 const digits=padded.replace(/[^0-9]/g,'').slice(0,8);
 return digits.slice(0,2)+(digits.length>2?'/'+digits.slice(2,4):'')+(digits.length>4?'/'+digits.slice(4):'');
}
const months=['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
/** A pasted day, as an ISO day: 05/03/1996, 5-3-1996, 5.3.96, 05031996, 1996-03-05 (with or without time) or 5 de março de 1996. */
export function dateFromPaste(value:string,now=today()):string|null {
 const text=value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const iso=/^([0-9]{4})[-/.]([0-9]{1,2})[-/.]([0-9]{1,2})(?:[t ].*)?$/.exec(text);
 const written=/^([0-9]{1,2})[o\u00ba]? (?:de )?([a-z]{3,9})\.? (?:de )?([0-9]{4})\.?$/.exec(text);
 const numeric=/^([0-9]{1,2})[-/. ]([0-9]{1,2})[-/. ]([0-9]{4}|[0-9]{2})(?:,? [0-9]{1,2}:.*)?$/.exec(text)??/^([0-9]{2})([0-9]{2})([0-9]{4})$/.exec(text);
 let day:string,month:string,year:string;
 if(iso)[,year,month,day]=iso as unknown as [string,string,string,string];
 else if(written){
  const index=months.findIndex(name=>name===written[2]||name.slice(0,3)===written[2]);
  if(index<0)return null;
  day=written[1]!;month=String(index+1);year=written[3]!;
 }else if(numeric)[,day,month,year]=numeric as unknown as [string,string,string,string];
 else return null;
 // Two digits: the current century up to ten years ahead, the previous one after that.
 if(year.length===2){const current=Number(now.slice(0,4)),century=current-current%100;year=String(century+Number(year)>current+10?century-100+Number(year):century+Number(year));}
 return dateFromBrazilian(`${day.padStart(2,'0')}/${month.padStart(2,'0')}/${year}`)??null;
}
