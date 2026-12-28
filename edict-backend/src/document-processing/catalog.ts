import type pg from 'pg';

/**
 * Catálogo de tipos de documento (docs/plans/pipeline-documental-integrado.md, etapa 6): read from documents.document_catalog
 * with a short cache, so an edit made in Configurações reaches the treatment within a minute, without rebuilding the backend.
 * An empty catalog (or one that cannot be read) changes nothing: every function here returns "no information" and the
 * treatment follows the rules of the code, as before.
 */
export interface CatalogType {
  id:string;name:string;description:string|null;aliases:string[];markers:{phrase:string;place:'title'|'anywhere'}[];
  settings:{category:'personal'|'office'|'process'|'financial'|null;titlePattern:string|null;reviewBackSide:boolean;reviewValidDays:number|null}|null;
}
export interface DocumentCatalog {version:string|null;types:CatalogType[]}
export const EMPTY_CATALOG:DocumentCatalog={version:null,types:[]};

/** Same comparison as documents.plain_name: no accents, no case, single spaces. */
export function plainName(value:string){
  return value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim();
}

/** The catalog type of a name: its canonical name or one of its aliases; null when the catalog does not know it. */
export function resolveType(catalog:DocumentCatalog,name:string|null|undefined):CatalogType|null{
  if(!name?.trim()||!catalog.types.length)return null;
  const wanted=plainName(name);
  return catalog.types.find(type=>plainName(type.name)===wanted||type.aliases.some(alias=>plainName(alias)===wanted))??null;
}

/**
 * The type a page's text shows by the markers, by code. 'title': the phrase is in one of the first three lines; 'anywhere': in
 * any line. The longest phrase wins; two types tied at the longest phrase are no decision (the model decides, as without catalog).
 */
export function recognize(catalog:DocumentCatalog,text:string|null|undefined):{type:CatalogType;phrase:string}|null{
  if(!text?.trim()||!catalog.types.length)return null;
  const lines=text.split(/\r?\n/).map(plainName).filter(Boolean),title=lines.slice(0,3);
  const found=catalog.types.flatMap(type=>type.markers.filter(marker=>{
    const phrase=plainName(marker.phrase);
    return (marker.place==='title'?title:lines).some(line=>line.includes(phrase));
  }).map(marker=>({type,phrase:marker.phrase,length:plainName(marker.phrase).length})));
  if(!found.length)return null;
  const longest=Math.max(...found.map(item=>item.length)),best=found.filter(item=>item.length===longest);
  return new Set(best.map(item=>item.type.id)).size===1?{type:best[0]!.type,phrase:best[0]!.phrase}:null;
}

/** The title of a file by the pattern of the type ({tipo}, {titular}, {data}); without a pattern, null (the code's default). */
export function titleByPattern(pattern:string|null|undefined,values:{type:string;holder:string|null;date:string|null}):string|null{
  if(!pattern)return null;
  const title=pattern.replaceAll('{tipo}',values.type).replaceAll('{titular}',values.holder??'').replaceAll('{data}',values.date??'')
    .replace(/\s*-\s*(?=-|$)/g,'').replace(/^\s*-\s*/,'').replace(/\s{2,}/g,' ').trim();
  return title||null;
}

/** Reads the active catalog with its version; keeps it for ttlMs; a failure keeps the last good one (or the empty catalog). */
export class CatalogReader {
  private cached:{catalog:DocumentCatalog;at:number}|null=null;
  constructor(private readonly database:Pick<pg.Pool,'query'>,private readonly ttlMs=60000,private readonly now=()=>Date.now()){}
  async get():Promise<DocumentCatalog>{
    if(this.cached&&this.now()-this.cached.at<this.ttlMs)return this.cached.catalog;
    try{
      const {rows:[row]}=await this.database.query<{version:string;types:CatalogType[]}>('SELECT version,types FROM documents.document_catalog');
      const catalog:DocumentCatalog=row?{version:row.version,types:row.types??[]}:EMPTY_CATALOG;
      this.cached={catalog,at:this.now()};
      return catalog;
    }catch{
      return this.cached?.catalog??EMPTY_CATALOG;
    }
  }
}
