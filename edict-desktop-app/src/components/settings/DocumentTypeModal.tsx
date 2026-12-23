import {useState} from 'react';
import type {DocumentFolder,DocumentType,DocumentTypeFields,MarkerPlace} from '../../../shared/document-types';
import {folderLabels,placeLabels,MARKER_MIN_LENGTH} from '../../../shared/document-types';
import {Button,FormInput,FormTextarea} from '../../design-system/primitives';
import {Modal} from '../Modal';
import {SelectionChip} from '../SelectionChip';
import {SearchableSelect,type SelectedOption} from '../data/SearchableSelect';

export interface DocumentTypeEditor {id:string|null;settingsId:string|null;fields:DocumentTypeFields;row:DocumentType|null}
const staticOptions=(entries:Record<string,string>)=>async(search:string)=>({options:Object.entries(entries).map(([value,label])=>({value,label}))
  .filter(option=>option.label.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'))),nextOffset:null});
const loadFolders=staticOptions(folderLabels),loadPlaces=staticOptions(placeLabels);

/**
 * Tipo de documento: o que ele é (nome, descrição), o que o escritório faz com ele (pasta, padrão de nome, retenção) e, depois de
 * salvo, os sinônimos e as frases que o reconhecem pelo texto. Cada sinônimo e cada frase é gravado na hora, e o banco recusa o
 * que levaria um nome ou uma frase a dois tipos ativos.
 */
export function DocumentTypeModal({editor,busy,onChange,onSubmit,onClose,onAddAlias,onRemoveAlias,onAddMarker,onRemoveMarker}:{editor:DocumentTypeEditor|null;busy:boolean;
  onChange(editor:DocumentTypeEditor):void;onSubmit():void;onClose():void;onAddAlias(alias:string):Promise<boolean>;onRemoveAlias(id:string):void;
  onAddMarker(phrase:string,place:MarkerPlace):Promise<boolean>;onRemoveMarker(id:string):void}){
  const [alias,setAlias]=useState(''),[phrase,setPhrase]=useState(''),[place,setPlace]=useState<MarkerPlace>('title');
  const set=<K extends keyof DocumentTypeFields>(key:K,value:DocumentTypeFields[K])=>editor&&onChange({...editor,fields:{...editor.fields,[key]:value}});
  const row=editor?.row;
  return <Modal open={!!editor} title="Tipo de documento" formLabel={editor?.id?'Editar tipo de documento':'Novo tipo de documento'} size="form" busy={busy}
    formClassName="document-type-form" onSubmit={onSubmit} onClose={onClose}>
    {editor&&<>
      <FormInput label="Nome" data-modal-autofocus="" required maxLength={120} autoComplete="off" value={editor.fields.name} disabled={busy} onChange={event=>set('name',event.target.value)}/>
      <FormTextarea label="Descrição" rows={3} maxLength={3000} autoComplete="off" value={editor.fields.description??''} disabled={busy} onChange={event=>set('description',event.target.value||null)}/>
      <SearchableSelect label="Pasta padrão" selected={editor.fields.category?{value:editor.fields.category,label:folderLabels[editor.fields.category]}:{value:null,label:'Vazio'}}
        disabled={busy} loadOptions={loadFolders} onChange={(option?:SelectedOption)=>set('category',(option?.value??null) as DocumentFolder|null)}/>
      <FormInput label="Padrão do nome do arquivo" placeholder="Padrão do nome: {tipo} - {titular}" maxLength={200} autoComplete="off" value={editor.fields.title_pattern??''} disabled={busy}
        onChange={event=>set('title_pattern',event.target.value||null)}/>
      <FormInput label="Validade em dias" placeholder="Validade em dias (vazio: sem validade)" inputMode="numeric" maxLength={4} autoComplete="off"
        value={editor.fields.review_valid_days?.toString()??''} disabled={busy} onChange={event=>{const digits=event.target.value.replace(/\D/g,'');set('review_valid_days',digits?Number(digits):null);}}/>
      <label className="document-type-flag"><input type="checkbox" checked={editor.fields.review_back_side} disabled={busy}
        onChange={event=>set('review_back_side',event.target.checked)}/>Reter para conferência quando só chegar um lado</label>
      {row&&<>
        <fieldset className="document-type-group"><legend>Sinônimos</legend>
          <div className="document-type-chips">{row.aliases.map(item=><SelectionChip key={item.id} compact label={item.alias} removeLabel={`Remover ${item.alias}`} disabled={busy} onRemove={()=>onRemoveAlias(item.id)}/>)}</div>
          <div className="document-type-add">
            <FormInput label="Novo sinônimo" placeholder="Novo sinônimo" maxLength={120} autoComplete="off" value={alias} disabled={busy} onChange={event=>setAlias(event.target.value)}/>
            <Button type="button" iconOnly size="sm" icon="plus" variant="primary" label="Acrescentar sinônimo" disabled={busy||!alias.trim()}
              onClick={()=>void onAddAlias(alias).then(saved=>{if(saved)setAlias('');})}/>
          </div>
        </fieldset>
        <fieldset className="document-type-group"><legend>Reconhecimento pelo texto</legend>
          <div className="document-type-chips">{row.markers.map(item=><SelectionChip key={item.id} compact label={`${item.phrase} · ${placeLabels[item.place]}`} removeLabel={`Remover ${item.phrase}`} disabled={busy} onRemove={()=>onRemoveMarker(item.id)}/>)}</div>
          <div className="document-type-add document-type-add-marker">
            <FormInput label="Frase" placeholder={`Frase (mínimo ${MARKER_MIN_LENGTH} caracteres)`} maxLength={200} autoComplete="off" value={phrase} disabled={busy} onChange={event=>setPhrase(event.target.value)}/>
            <SearchableSelect label="Onde" selected={{value:place,label:placeLabels[place]}} emptyOption={false} disabled={busy} loadOptions={loadPlaces}
              onChange={(option?:SelectedOption)=>option?.value&&setPlace(option.value as MarkerPlace)}/>
            <Button type="button" iconOnly size="sm" icon="plus" variant="primary" label="Acrescentar frase" disabled={busy||phrase.trim().length<MARKER_MIN_LENGTH}
              onClick={()=>void onAddMarker(phrase,place).then(saved=>{if(saved)setPhrase('');})}/>
          </div>
        </fieldset>
      </>}
    </>}
  </Modal>;
}
