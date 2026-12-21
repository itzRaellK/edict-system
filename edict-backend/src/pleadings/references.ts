import type {RecordDatabase} from '../record-management.js';

/** The judge and the INSS agency of a city, from the registered jurisdictions and agencies. */
export interface PleadingPlace {
  city:string;state:string;
  /** Federal subsection that serves the city; null when it is not registered. */
  unit:{name:string;court:string;seat:string}|null;
  /** `verified` false: the address is only a suggestion to check. */
  agency:{city:string;address:string;verified:boolean;by:'city'|'unit'}|null;
  /** Medical specialty asked in that subsection for each condition, a rule of the office. */
  specialties:Record<string,string>;
}
export interface Precedent {id:string;court:string;number:number;subject:string;question:string|null;thesis:string;literal:boolean;situation:string;notes:string|null;cases:string[]}

const CONDITIONS:Record<string,string>={orthopedic:'ortopédica',rheumatologic:'reumatológica (artrose, osteoporose, fibromialgia)',cardiac:'cardíaca',ophthalmic:'oftalmológica',psychiatric:'psiquiátrica',other:'outras'};
const plain=(column:string)=>`translate(lower(${column}),'áàâãéêíóôõúüç-''','aaaaeeiooouuc  ')`;
const words=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[-'’]/g,' ').trim();
interface Agency {city_id:string;city:string;state:string;address:string;neighborhood:string|null;postal_code:string;verified_on:string|null;serves:string[]}

export async function placeOf(db:RecordDatabase,city:string,state:string):Promise<PleadingPlace|null>{
  const row=(await db.query(`SELECT city_id,city,state,unit_id,unit,court,seat_id,seat,seat_state FROM judiciary.federal_units WHERE state=$1 AND ${plain('city')}=$2`,[state.trim().toUpperCase(),words(city)])).rows[0];
  if(!row)return null;
  const agencies=(await db.query('SELECT city_id,city,state,address,neighborhood,postal_code,verified_on::text,serves FROM inss.agencies_overview WHERE $1=ANY(serves) OR city_id=$2 ORDER BY id',[row.city_id,row.seat_id])).rows as Agency[];
  // The agency of the city, then the one at the seat of the subsection; a checked address always comes before an unchecked one.
  const options=[...agencies.filter(item=>item.serves.includes(row.city_id)).map(item=>({item,by:'city' as const})),...agencies.filter(item=>item.city_id===row.seat_id).map(item=>({item,by:'unit' as const}))];
  const chosen=options.find(option=>option.item.verified_on)??options[0];
  const specialties=row.unit_id?(await db.query("SELECT condition,specialty FROM judiciary.expert_specialties WHERE judicial_unit_id=$1 AND status='active'",[row.unit_id])).rows as {condition:string;specialty:string}[]:[];
  return {city:row.city,state:row.state,unit:row.unit_id?{name:row.unit,court:row.court,seat:`${row.seat}/${row.seat_state}`}:null,
    agency:chosen?{city:`${chosen.item.city}/${chosen.item.state}`,verified:!!chosen.item.verified_on,by:chosen.by,
      address:[chosen.item.address,chosen.item.neighborhood,'CEP '+chosen.item.postal_code.replace(/^(\d{5})(\d{3})$/,'$1-$2')].filter(Boolean).join(', ')}:null,
    specialties:Object.fromEntries(specialties.map(item=>[CONDITIONS[item.condition]??item.condition,item.specialty]))};
}

/** Citable precedents of the area for the subjects of the case, the most relevant first. */
export async function precedentsFor(db:RecordDatabase,area:string,subjects:readonly string[]):Promise<Precedent[]>{
  if(!subjects.length)return [];
  return (await db.query(`SELECT p.id,p.court,p.number,p.subject,p.question,p.thesis,p.literal,p.situation,p.notes,p.cases FROM judiciary.precedents_overview p
    JOIN LATERAL (SELECT max(ts_rank(p.search,q.query,32)) AS rank FROM unnest($2::text[]) s(term),LATERAL (SELECT plainto_tsquery('portuguese'::regconfig,s.term) AS query) q WHERE p.search @@ q.query) r ON r.rank IS NOT NULL
    WHERE p.area=$1 AND p.citable ORDER BY r.rank DESC,p.court,p.number LIMIT 12`,[area,subjects.slice(0,8).map(item=>item.slice(0,100))])).rows as Precedent[];
}

const COURTS='STF|STJ|TNU';
const THEME=[new RegExp(`\\btemas?\\s+(?:(?:repetitivo|representativo)\\s+)?(?:n[º°o.]\\s*)?(\\d[\\d.]*\\d|\\d)[^.;\\d]{0,60}?\\b(${COURTS})\\b`,'giu'),new RegExp(`\\b(${COURTS})\\b[^.;\\d]{0,20}?\\btemas?\\s+(?:n[º°o.]\\s*)?(\\d[\\d.]*\\d|\\d)`,'giu')] as const;
/** How a theme is written in a pleading: Tema 185 do STJ, Tema 122 da TNU. */
export const themeName=(item:{court:string;number:number|string})=>`Tema ${item.number} ${item.court==='TNU'?'da':'do'} ${item.court}`;
export const precedentKey=(item:{court:string;number:number})=>`${item.court}:${item.number}`;
/** Themes a text cites, as STJ:185. */
export function citedThemes(text:string):string[]{
  const key=(court:string,number:string)=>`${court.toUpperCase()}:${Number(number.replaceAll('.',''))}`;
  return [...new Set([...[...text.matchAll(THEME[0])].map(match=>key(match[2]!,match[1]!)),...[...text.matchAll(THEME[1])].map(match=>key(match[1]!,match[2]!))])];
}
