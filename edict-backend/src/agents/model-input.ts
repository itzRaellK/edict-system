import type {ResponseInputItem} from 'openai/resources/responses/responses';
import {ServiceError} from '../errors.js';

/**
 * The flows build their input in one shape (the Responses API items: role + text, image and file parts). Providers other
 * than OpenAI read it through this neutral form, so no flow changes when its model changes provider.
 */
export type NeutralPart = {kind:'text';text:string}|{kind:'image';mime:string;data:string}|{kind:'pdf';data:string};
export interface NeutralMessage {role:'user'|'assistant';parts:NeutralPart[]}

const DATA_URL=/^data:([^;,]+);base64,(.*)$/s;
function dataUrl(value:unknown){
  const match=typeof value==='string'?DATA_URL.exec(value):null;
  if(!match)throw new ServiceError('provider_request_invalid',502);
  return {mime:match[1]!.toLowerCase(),data:match[2]!};
}

function part(raw:{type?:string;text?:string;image_url?:unknown;file_data?:unknown}):NeutralPart{
  if((raw.type==='input_text'||raw.type==='output_text')&&typeof raw.text==='string')return {kind:'text',text:raw.text};
  if(raw.type==='input_image'){const {mime,data}=dataUrl(raw.image_url);return {kind:'image',mime,data};}
  if(raw.type==='input_file'){const {mime,data}=dataUrl(raw.file_data);if(mime!=='application/pdf')throw new ServiceError('provider_request_invalid',502);return {kind:'pdf',data};}
  throw new ServiceError('provider_request_invalid',502);
}

/** Messages in order, consecutive messages of the same role joined (both providers expect alternating turns). */
export function neutralMessages(input:readonly ResponseInputItem[]):NeutralMessage[]{
  const messages:NeutralMessage[]=[];
  for(const item of input){
    const message=item as {role?:string;content?:unknown};
    const role=message.role==='assistant'?'assistant':message.role==='user'||message.role==='system'||message.role==='developer'?'user':null;
    if(!role)throw new ServiceError('provider_request_invalid',502);
    const parts=typeof message.content==='string'?[{kind:'text',text:message.content} as NeutralPart]:
      Array.isArray(message.content)?message.content.map(part):[];
    if(!parts.length)continue;
    const last=messages.at(-1);
    if(last?.role===role)last.parts.push(...parts);else messages.push({role,parts});
  }
  if(messages[0]?.role!=='user')messages.unshift({role:'user',parts:[{kind:'text',text:'Continue.'}]});
  return messages;
}
