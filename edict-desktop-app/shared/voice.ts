/** Voice conversation of the Sophia: events of the realtime transcription and the speech of replies (main process). */
export type VoiceEvent=
 |{type:'ready'}
 |{type:'partial';text:string}
 |{type:'committed';text:string}
 |{type:'error';code:string}
 |{type:'closed'}
 /** An activation phrase was heard; `audio` is the last seconds before it (16 kHz PCM), for the transcription. */
 |{type:'wake';audio:ArrayBuffer[]}
 |{type:'wake-error';code:string}
 /** Download of the local activation model, the first time the activation is turned on. */
 |{type:'model';phase:'start'|'progress'|'done'|'failed';received?:number;total:number};
export type VoiceResult<T>={ok:true;data:T}|{ok:false;code:string};
export interface VoiceBridge {
 /** Opens a realtime transcription session (single-use token from the backend; the API key never reaches the page). */
 start():Promise<VoiceResult<null>>;
 stop():Promise<void>;
 /** 16-bit mono PCM at 16 kHz from the microphone. */
 audio(chunk:ArrayBuffer):void;
 /** MP3 audio of one part of a reply. */
 /** `expressive`: most expressive model, for short phrases made once and kept (such as "Oi! Pode falar."). */
 speak(input:{text:string;voice?:string;previous?:string;next?:string;expressive?:boolean;keep?:boolean}):Promise<VoiceResult<Uint8Array>>;
 onEvent(callback:(event:VoiceEvent)=>void):()=>void;
 /** Starts the local activation by voice, in an isolated window of the main process. */
 wakeStart():Promise<VoiceResult<null>>;
 /** Stops listening for the activation; `release` also frees the local model. */
 wakeStop(release?:boolean):Promise<void>;
}

/**
 * Activation phrases: any of them opens the voice conversation. `grammar` is how the local model knows the words
 * (it spells the name "sofia"); the list can grow without training anything.
 */
export const WAKE_PHRASES:readonly {label:string;grammar:string}[]=[
 {label:'Sophia',grammar:'sofia'},{label:'Ei Sophia',grammar:'ei sofia'},{label:'Oi Sophia',grammar:'oi sofia'},
 {label:'Olá Sophia',grammar:'olá sofia'},{label:'Ô Sophia',grammar:'ô sofia'},{label:'E aí Sophia',grammar:'e aí sofia'},
];
/**
 * The activation phrase at the start of a transcription, removed before the text goes to the Sophia. Accents and case
 * are ignored ("Sofía", "Olá, Sophia"), and the rest of the text keeps its original spelling. The name also counts as
 * the realtime transcription may write it ("Sofie", "Sophie", "Sofi", "Zofia"), so a misheard call is not a request.
 */
export function withoutWakePhrase(text:string){
 const original=text.normalize('NFC');
 // One plain character per original character, so a match length cuts the original text at the same place.
 const plain=[...original].map(character=>character.normalize('NFD')[0]!.toLowerCase()).join('');
 const match=/^\s*(?:(?:ei|hei|oi|ola|o|e ai|ai|hey|opa)[\s,!.]*)?(?:sophia|sofia|sofie|sophie|sofi|sophi|sofya|zofia|zophia|sufia|soffia)\b[\s,!.?…-]*/.exec(plain);
 return (match?[...original].slice([...match[0]].length).join(''):original).trim();
}
/**
 * What was said after the name, anywhere in the text ("isso, o que? Oi Sofia, me mostra o RG" gives "me mostra o RG"),
 * or null without the name. Used for the audio heard around the activation, which may carry speech said before it.
 */
export function afterWakePhrase(text:string):string|null{
 const original=text.normalize('NFC');
 const plain=[...original].map(character=>character.normalize('NFD')[0]!.toLowerCase()).join('');
 const match=/(?:sophia|sofia|sofie|sophie|sofi|sophi|sofya|zofia|zophia|sufia|soffia)\b[\s,!.?…-]*/.exec(plain);
 return match?[...original].slice([...plain.slice(0,match.index)].length+[...match[0]].length).join('').trim():null;
}
/** Words that only say goodbye or thank; a farewell has at least one of the strong ones and nothing else. */
const FAREWELL_STRONG=/\b(tchau|tchauzinho|ate mais|ate logo|ate depois|ate a proxima|ate amanha|falou|flw|era so isso|e so isso|so isso|era isso|e isso|por hoje e so|por hoje|so isso mesmo|obrigadao|brigadao|pode encerrar|pode desligar|encerra|encerrar|desliga|obrigad[oa]|brigad[oa]|valeu|agradecid[oa])\b/g;
const FAREWELL_SOFT=/\b(ok|okay|beleza|blz|certo|ta bom|ta|entao|muito|mesmo|sophia|sofia|sofie|sophie|sofi|sophi|sofya|zofia|zophia|sufia|soffia|por enquanto|por hoje|boa noite|bom dia|boa tarde|bom trabalho|ate|e|entao ta)\b/g;
/**
 * Whether what was said is only a goodbye ("tchau", "ok, obrigado", "valeu, até mais", "era só isso"): the voice
 * conversation then ends. A thank you followed by a request ("obrigado, agora me mostra o RG") is not one.
 */
export function farewellKind(text:string):'thanks'|'goodbye'|null{
 const plain=text.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^\p{L}\s]+/gu,' ').replace(/\s+/g,' ').trim();
 if(!plain||!FAREWELL_STRONG.test(plain))return null;
 FAREWELL_STRONG.lastIndex=0;
 if(plain.replace(FAREWELL_STRONG,' ').replace(FAREWELL_SOFT,' ').trim())return null;
 return /obrigad|brigad|valeu|agradecid/.test(plain)&&!/tchau|ate |falou|flw/.test(plain+' ')?'thanks':'goodbye';
}
/**
 * Whether a transcription is the Sophia's own voice picked up by the microphone while she speaks (or just after): most of
 * its words are in what she is saying. Used to let the person interrupt her without her interrupting herself.
 */
export function isEcho(heard:string,spoken:string){
 const words=(text:string)=>text.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word=>word.length>=2);
 const said=new Set(words(spoken)),own=words(heard);
 if(!own.length)return true;
 return own.filter(word=>said.has(word)).length/own.length>=0.6;
}

/** Only an explicit decision about the current proposal can authorize a write by voice. */
export function voiceRecordDecision(text:string):'apply'|'discard'|null{
 const phrase=withoutWakePhrase(text).toLowerCase().trim().replace(/[.!]+$/u,'').replace(/\s+/gu,' ');
 if(/^(?:confirmo|confirmar) (?:a )?proposta$/u.test(phrase))return 'apply';
 if(/^(?:descarto|descartar) (?:a )?proposta$/u.test(phrase))return 'discard';
 return null;
}
