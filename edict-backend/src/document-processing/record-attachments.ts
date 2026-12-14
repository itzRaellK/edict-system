import {createHash} from 'node:crypto';
import type {Extraction} from './extract.js';

export interface RecordAttachment {
  id:string;
  name:string;
  mimeType:string;
  extraction:Extraction|null;
}

export interface RecordAttachmentPart {
  documentId:string;
  name:string;
  unit:string;
  firstLine?:number;
  lastLine?:number;
  firstLineOfUnit?:string;
  text:string;
}

/** CSV rows were already serialized as one JSON object per line. In older spreadsheets, a cell can span lines. */
function spreadsheetLines(text:string,mimeType:string){
  const lines=text.split(/\r?\n/u);
  if(mimeType==='text/csv')return lines;
  const rows:string[]=[];
  for(const line of lines){
    if(!rows.length||/^[A-Z]{1,3}[1-9]\d*: /u.test(line))rows.push(line);
    else rows[rows.length-1]+='\n'+line;
  }
  return rows;
}

/** Sizes guide the division. Each row, or each text unit without a reliable row structure, stays whole. */
export async function groupRecordAttachments(files:AsyncIterable<RecordAttachment>|Iterable<RecordAttachment>,targetCharacters:number,targetRows:number,index:number){
  const fingerprint=createHash('sha256').update('record-attachments-v1');
  const reading:RecordAttachmentPart[]=[];
  const issues:{documentId:string;name:string;coverage:'partial'|'none';issues:string[]}[]=[];
  let position=1,characters=0,rows=0;
  const flush=()=>{
    if(characters)position++;
    characters=0;rows=0;
  };
  for await(const {id,name,mimeType,extraction} of files){
    fingerprint.update(JSON.stringify([id,name,mimeType,extraction?.coverage,extraction?.issues]));
    const hasText=extraction?.units.some(unit=>unit.text.trim())??false;
    if(!hasText||extraction?.coverage!=='full'){
      issues.push({documentId:id,name,coverage:hasText?'partial':'none',
        issues:extraction?.issues??['Texto indisponível para consulta.']});
    }
    const tabular=mimeType==='text/csv'||mimeType==='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const lineOriented=tabular||mimeType==='text/plain';
    for(const {label,text} of extraction?.units??[]){
      fingerprint.update(JSON.stringify([label,text.length])).update(text);
      if(!text.trim())continue;
      const units=tabular?spreadsheetLines(text,mimeType):lineOriented?text.split(/\r?\n/u):[text];
      const firstLineOfUnit=tabular&&units[0]!.length<targetCharacters?units[0]:undefined;
      let part:RecordAttachmentPart|undefined;
      for(const [line,unit] of units.entries()){
        const cost=unit.length+1;
        if(characters&&(characters+cost>targetCharacters||rows>=targetRows)){
          flush();
          part=undefined;
        }
        if(position===index){
          if(part){
            part.text+='\n'+unit;
            part.lastLine=line+1;
          }else{
            part={documentId:id,name,unit:label,text:unit,...(lineOriented?{
              firstLine:line+1,lastLine:line+1,...(line>0&&firstLineOfUnit?{firstLineOfUnit}:{}),
            }:{})};
            reading.push(part);
          }
        }
        characters+=cost;
        if(lineOriented)rows++;
      }
    }
  }
  flush();
  return {fingerprint:fingerprint.digest('hex'),total:position-1,reading,issues};
}
