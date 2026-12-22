import {SearchableSelect,type OptionPage} from '../data/SearchableSelect';
import {fitLabels,type Fit,type FitMode} from './viewer-fit';

const modes=Object.entries(fitLabels) as [FitMode,string][];
const loadModes=async(search:string):Promise<OptionPage>=>{
 const text=search.trim().toLocaleLowerCase('pt-BR');
 return {options:modes.filter(([,label])=>label.toLocaleLowerCase('pt-BR').includes(text)).map(([value,label])=>({value,label})),nextOffset:null};
};

/** How the document fits the window, next to the zoom; after + or − it shows Personalizado until a mode is chosen again. */
export function ViewerFitSelect({fit,onFit}:{fit:Fit;onFit(fit:Fit):void}){
 const selected={value:fit.mode==='custom'?null:fit.mode,label:fit.mode==='custom'?'Personalizado':fitLabels[fit.mode]};
 return <div className="file-viewer-fit">
  <SearchableSelect label="Ajuste" emptyOption={false} selected={selected} loadOptions={loadModes}
   onChange={option=>{if(option?.value)onFit({mode:option.value as FitMode});}}/>
 </div>;
}
