/** Text of the Sophia's replies prepared for speech: no formatting, and cut into parts at real sentence ends. */
/** Text as it should be spoken: no Markdown marks, links, code or long addresses. */
export function speechText(text:string){
 return text
  .replace(/```[\s\S]*?```/g,' ')
  .replace(/`([^`]*)`/g,'$1')
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g,'$1')
  .replace(/https?:\/\/\S+/g,'o link')
  .replace(/^\s{0,3}#{1,6}\s+/gm,'')
  .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm,'')
  .replace(/[*_~>|]+/g,'')
  .replace(/\s+/g,' ')
  .trim();
}
/** Abbreviations whose period does not end a sentence. */
const ABBREVIATIONS=/(?:\b(?:sr|sra|srta|dr|dra|prof|profa|av|art|arts|n|nº|pág|págs|inc|ltda|cia|etc|ex|vs|obs|tel)\.)$/i;
/**
 * Parts of up to `limit` characters, cut at sentence ends (not inside numbers such as 125.018.036 or 75,50, nor after
 * abbreviations), so the first part plays while the next ones are made.
 */
export function speechParts(text:string,limit=320){
 const sentences:string[]=[];let start=0;
 for(let index=0;index<text.length;index++){
  const character=text[index]!;
  if(!'.!?…'.includes(character))continue;
  const next=text[index+1];
  if(next!==undefined&&!/\s/.test(next))continue;
  const sentence=text.slice(start,index+1).trim();
  if(character==='.'&&ABBREVIATIONS.test(sentence))continue;
  if(sentence)sentences.push(sentence);start=index+1;
 }
 const rest=text.slice(start).trim();if(rest)sentences.push(rest);
 const parts:string[]=[];let current='';
 for(const sentence of sentences){
  if(current&&(current+' '+sentence).length>limit){parts.push(current);current=sentence;}
  else current=current?current+' '+sentence:sentence;
  // A first short part makes the voice start sooner.
  if(parts.length===0&&current.length>=80){parts.push(current);current='';}
 }
 if(current)parts.push(current);
 return parts.flatMap(part=>part.length<=2500?[part]:part.match(/.{1,2400}(\s|$)/g)!.map(piece=>piece.trim()));
}

