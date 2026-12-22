import {useEffect,useMemo,useState} from 'react';
import {aiMessages,aiPriceValues,providerLabels,type AiPrice,type AiProvider} from '../../../../shared/ai';
import {FormInput} from '../../../design-system/primitives';
import {DateInput} from '../../data/DateInput';
import {SearchableSelect,type OptionPage} from '../../data/SearchableSelect';
import {Modal} from '../../Modal';
import {toast} from '../../toast';

type Draft={provider:AiProvider;model:string;input:string;cached:string;output:string;validFrom:string};
const today=()=>new Date(Date.now()-3*3600000).toISOString().slice(0,10);
const decimal=(value:number|null)=>value===null?'':String(value).replace('.',',');
const draftOf=(price:AiPrice|null):Draft=>price?{provider:price.provider,model:price.model,input:decimal(price.input_price),cached:decimal(price.cached_input_price),
 output:decimal(price.output_price),validFrom:new Date(Date.parse(price.valid_from)-3*3600000).toISOString().slice(0,10)}
 :{provider:'openai',model:'',input:'',cached:'',output:'',validFrom:today()};
/** "2,50", "2.50" or "2" → 2.5; empty → null. */
const parseDecimal=(value:string)=>{const text=value.trim().replace(/\s/g,'').replace(',','.');return text?/^\d+(\.\d+)?$/.test(text)?Number(text):NaN:null;};
const providerOptions=async(search:string):Promise<OptionPage>=>({options:(Object.entries(providerLabels) as [AiProvider,string][])
 .filter(([,label])=>label.toLowerCase().includes(search.trim().toLowerCase())).map(([value,label])=>({value,label})),nextOffset:null});

/** One price per model, in US$ per million tokens; a new price is a new line with its own start (costs already counted keep theirs). */
export function AiPriceModal({open,price,onClose,onSaved}:{open:boolean;price:AiPrice|null;onClose():void;onSaved(price:AiPrice):void}){
 const [draft,setDraft]=useState<Draft>(()=>draftOf(price)),[busy,setBusy]=useState(false);
 useEffect(()=>{if(open)setDraft(draftOf(price));},[open,price]);
 const set=<K extends keyof Draft>(key:K,value:Draft[K])=>setDraft(current=>({...current,[key]:value}));
 const selected=useMemo(()=>({value:draft.provider,label:providerLabels[draft.provider]}),[draft.provider]);
 const save=async()=>{
  const values=aiPriceValues({provider:draft.provider,model:draft.model,input_price:parseDecimal(draft.input),cached_input_price:parseDecimal(draft.cached),
   output_price:parseDecimal(draft.output),valid_from:draft.validFrom?`${draft.validFrom}T00:00:00-03:00`:''});
  if(!values){toast.error('Informe o modelo, os preços de entrada e saída e a vigência.');return;}
  setBusy(true);
  try{
   const result=await window.edict?.ai.savePrice({id:price?.id??null,values});
   if(result?.ok)onSaved(result.data);
   else toast.error(result?.code==='validation'?'Já existe um preço deste modelo com essa vigência, ou algum valor é inválido.':aiMessages[result?.code??'unavailable']);
  }catch{toast.error(aiMessages.unavailable);}
  finally{setBusy(false);}
 };
 const title=price?'Editar preço':'Novo preço';
 return <Modal open={open} size="form" title={title} formLabel={title} busy={busy} onClose={onClose} onSubmit={()=>void save()}>
  <SearchableSelect label="Provedor" emptyOption={false} disabled={busy} selected={selected} loadOptions={providerOptions} onChange={option=>option?.value&&set('provider',option.value as AiProvider)}/>
  <FormInput data-modal-autofocus label="Modelo (identificador enviado ao provedor)" value={draft.model} maxLength={120} disabled={busy} onChange={event=>set('model',event.target.value)}/>
  <FormInput label="Entrada, US$ por milhão de tokens" inputMode="decimal" value={draft.input} disabled={busy} onChange={event=>set('input',event.target.value)}/>
  <FormInput label="Entrada em cache, US$ por milhão (opcional)" inputMode="decimal" value={draft.cached} disabled={busy} onChange={event=>set('cached',event.target.value)}/>
  <FormInput label="Saída, US$ por milhão de tokens" inputMode="decimal" value={draft.output} disabled={busy} onChange={event=>set('output',event.target.value)}/>
  <DateInput label="Vigência" value={draft.validFrom} disabled={busy} onChange={value=>set('validFrom',value)}/>
 </Modal>;
}

