// Transcription metrics of the documental base (etapa 7): CER and WER against the text the page was built with, and the critical
// fields (CPF, CNPJ, dates, money, case numbers, phones) that must come out exactly as written. No model is called here.
const normalize=text=>String(text??'').replace(/\s+/g,' ').trim();
function distance(a,b){
  // Levenshtein by rows: insertions, deletions and substitutions all count 1.
  let previous=Array.from({length:b.length+1},(_,index)=>index);
  for(let i=1;i<=a.length;i++){
    const row=[i];
    for(let j=1;j<=b.length;j++)row[j]=Math.min(previous[j]+1,row[j-1]+1,previous[j-1]+(a[i-1]===b[j-1]?0:1));
    previous=row;
  }
  return previous[b.length];
}
/** Character error rate: edits to turn the transcription into the truth, over the length of the truth. */
export function cer(truth,got){const a=normalize(truth),b=normalize(got);return a.length?distance([...a],[...b])/a.length:(b.length?1:0);}
/** Word error rate: the same over words. */
export function wer(truth,got){const a=normalize(truth).split(' ').filter(Boolean),b=normalize(got).split(' ').filter(Boolean);return a.length?distance(a,b)/a.length:(b.length?1:0);}

const patterns=[
  ['CNPJ',/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g],['CPF',/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g],['processo',/\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/g],
  ['data',/\b\d{2}\/\d{2}\/\d{4}\b/g],['valor',/R\$\s?\d{1,3}(?:\.\d{3})*,\d{2}/g],['CID',/\bCID\s+[A-Z]\d{2}(?:\.\d)?\b/g],['CEP',/\b\d{5}-\d{3}\b/g],
];
/** The critical fields written on a page, each with its kind. */
export function criticalFields(text){
  return patterns.flatMap(([kind,pattern])=>[...String(text??'').matchAll(pattern)].map(match=>({kind,value:match[0]})));
}
/**
 * One page: CER, WER and the critical fields of the truth found exactly in the transcription. A field missing where the
 * transcription marked [ilegível] is uncertainty, not an error; a field with another value is an error. An unreadable page
 * (quality 'bad') must be marked [ilegível]: text without the mark there is information completed by guess.
 */
export function scoreTranscription(truth,got,{unreadable=false}={}){
  if(unreadable){
    const guessed=!String(got??'').includes('[ilegível]')&&normalize(got).length>0;
    return {cer:null,wer:null,fields:{total:0,exact:0,uncertain:0,wrong:[]},guessed};
  }
  const fields=criticalFields(truth),text=String(got??'');
  const exact=fields.filter(field=>text.includes(field.value));
  const missing=fields.filter(field=>!text.includes(field.value));
  const uncertain=text.includes('[ilegível]')?missing.length:0;
  return {cer:Number(cer(truth,got).toFixed(4)),wer:Number(wer(truth,got).toFixed(4)),guessed:false,
    fields:{total:fields.length,exact:exact.length,uncertain,wrong:uncertain?[]:missing}};
}
