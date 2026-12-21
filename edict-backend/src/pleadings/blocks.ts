import {z} from 'zod';
import {ServiceError} from '../errors.js';

/**
 * What the model writes: content blocks, never formatting. Each block takes the style of the same role in the base DOCX
 * of the pleading type (docs/application/29-pecas.md). Inside a text only **bold** and [A conferir: ...] are markup.
 */
const text=z.string().trim().min(1);
// A plain union: structured outputs accept anyOf, and a discriminated union would be sent as oneOf.
export const PleadingBlock=z.union([
  z.object({type:z.literal('heading'),text,numbered:z.boolean()}).strict(),
  z.object({type:z.literal('subheading'),text}).strict(),
  z.object({type:z.literal('action'),text}).strict(),
  z.object({type:z.literal('paragraph'),text}).strict(),
  z.object({type:z.literal('quotation'),text}).strict(),
  z.object({type:z.literal('letters'),items:z.array(text).min(1)}).strict(),
  z.object({type:z.literal('numbers'),items:z.array(text).min(1)}).strict(),
  z.object({type:z.literal('summary'),rows:z.array(z.object({label:text,values:z.array(text).min(1)}).strict()).min(1)}).strict(),
  z.object({type:z.literal('fixed'),name:text,values:z.array(z.object({name:text,value:text}).strict())}).strict(),
]);
export type PleadingBlock=z.output<typeof PleadingBlock>;
export type WrittenBlock=Exclude<PleadingBlock,{type:'fixed'}>;
export type Inline={text:string;style:'plain'|'bold'|'check'};

const invalid=(detail:string)=>new ServiceError('pleading_block_invalid',422,detail);

/** Splits a text into its runs; any markup outside the contract is refused instead of reaching the document. */
export function inlineRuns(value:string):Inline[]{
  if(/[\r\n]/.test(value))throw invalid('line break inside a block');
  if(/\{\{|\}\}|\[\[|\]\]/.test(value))throw invalid('unresolved field');
  const runs:Inline[]=[];let bold=false;
  for(const part of value.split(/(\*\*|\[A conferir:[^\]]*\])/)){
    if(part==='**'){bold=!bold;continue;}
    if(part)runs.push({text:part,style:part.startsWith('[A conferir:')?'check':bold?'bold':'plain'});
  }
  if(bold)throw invalid('unbalanced bold');
  return runs;
}

/**
 * Literal passages of the prompts: [[texto: name]] ... [[fim]]. Each line is a paragraph and may have {{value}} fields.
 * Prompts come from the general to the specific, and a later one may redefine a passage.
 */
export function fixedTexts(...prompts:string[]):Map<string,string[]>{
  const texts=new Map<string,string[]>();
  for(const prompt of prompts){const own=new Set<string>();for(const match of prompt.matchAll(/\[\[texto:\s*([^\]]+?)\s*\]\]([\s\S]*?)\[\[fim\]\]/g)){
    const name=match[1]!,lines=match[2]!.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
    if(own.has(name)||!lines.length)throw new ServiceError('pleading_fixed_text_invalid',422,name);
    own.add(name);texts.set(name,lines);
  }}
  return texts;
}

/** Replaces each reference to a fixed passage by the exact wording of the prompt. */
export function resolveFixed(blocks:readonly PleadingBlock[],texts:ReadonlyMap<string,string[]>):WrittenBlock[]{
  return blocks.flatMap((block):WrittenBlock[]=>{
    if(block.type!=='fixed')return [block];
    const lines=texts.get(block.name);
    if(!lines)throw invalid('unknown fixed text: '+block.name);
    const values=new Map(block.values.map(item=>[item.name,item.value]));
    return lines.map(line=>({type:'paragraph',text:line.replace(/\{\{([^}]+)\}\}/g,(_,name:string)=>{
      const value=values.get(name.trim());
      if(value===undefined)throw invalid(`fixed text ${block.name} without ${name.trim()}`);
      return value;
    })}));
  });
}
