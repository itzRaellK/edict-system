import {z} from 'zod';

/**
 * A guide is the structured base of a subject: data that both pleading agents read, kept apart from the engine. It says
 * what to look for, how to treat each situation, the order of the piece and what to check. Trainings of the Memories page
 * complement it. A new subject is a new file here plus its line in index.ts.
 */
const text=z.string().trim().min(1);
const situation=z.object({name:text,when:text,treatment:text}).strict();
export const PleadingGuide=z.object({
  id:z.string().regex(/^[a-z0-9-]+$/),title:text,
  /** What the choosing step reads: which pleading, which subjects, and what is out. */
  covers:text,
  /** What the case must provide. `when` limits an item to some cases; required items are reported before writing. */
  information:z.array(z.object({id:z.string().regex(/^[a-z_]+$/),name:text,required:z.boolean(),documents:z.array(text).min(1),when:text.optional()}).strict()),
  /** Kinds of case inside the subject and points that may appear in any of them; both can combine. */
  types:z.array(situation),points:z.array(situation),
  /** Parts of the pleading, in order. */
  sections:z.array(z.object({name:text,instructions:text}).strict()),
  writing:z.array(text),
  /** What the correction agent confirms one by one. */
  checks:z.array(text),
  /** Literal passages, one paragraph per line; {{field}} is filled case by case. */
  fixed:z.record(z.string().regex(/^[a-z_]+$/),z.array(text).min(1)),
}).strict();
export type PleadingGuide=z.output<typeof PleadingGuide>;

const list=(title:string,items:readonly string[])=>items.length?`\n\n## ${title}\n\n`+items.map(item=>'- '+item).join('\n'):'';
const situations=(title:string,items:PleadingGuide['types'])=>list(title,items.map(item=>`${item.name}. Quando: ${item.when} Como tratar: ${item.treatment}`));
/** The guide as text for an agent: the checks go only to the correction. */
export function guideText(guide:PleadingGuide,agent:'writer'|'reviewer'){
  return `# ${guide.title}\n\n${guide.covers}`
    +list('Informações que o caso deve trazer',guide.information.map(item=>`${item.name}${item.required?' (obrigatória)':''}: ${item.documents.join(', ')}.${item.when?' '+item.when:''}`))
    +situations('Tipos de caso',guide.types)+situations('Pontos que podem aparecer',guide.points)
    +(guide.sections.length?'\n\n## Partes da peça, em ordem\n\n'+guide.sections.map((item,index)=>`${index+1}. ${item.name}: ${item.instructions}`).join('\n'):'')
    +list('Redação',guide.writing)+(agent==='reviewer'?list('Confira um por um',guide.checks):'')
    +(Object.keys(guide.fixed).length?'\n\n## Textos fixos\n\n'+Object.entries(guide.fixed).map(([name,lines])=>`[[texto: ${name}]]\n${lines.join('\n')}\n[[fim]]`).join('\n\n'):'');
}
