import { CLIENT_FILE_EXTENSIONS } from '../../../shared/client-documents';
import { useLayoutEffect, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { IconButton } from '../../design-system/primitives';

export function SophiaComposer({ value, onChange, onSend, focusRequest, busy = false, onFocus, onBlur, attachments = [], onAttach, onRemove, onVoice, voiceActive = false, onWakeToggle, wakeOn = false }: {
  /** Starts or ends the voice conversation; absent when the voice is not available. */
  onVoice?():void;voiceActive?:boolean;
  /** Turns the activation by voice ("Ei Sophia") on or off. */
  onWakeToggle?():void;wakeOn?:boolean;
  attachments?:{id:string;name:string;uploading?:boolean}[];onAttach?(files:File[]):void;onRemove?(id:string):void;
  value: string; onChange(value: string): void; onSend(): void; focusRequest: number; busy?:boolean; onFocus?():void; onBlur?():void;
}) {
  const files=useRef<HTMLInputElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    const resize = () => {
      element.style.height = '0px';
      element.style.height = `${element.scrollHeight}px`;
    };
    resize();
    let lastWidth = element.clientWidth;
    const observer = new ResizeObserver(() => {
      const width = element.clientWidth;
      if (width !== lastWidth) { lastWidth = width; resize(); }
    });
    observer.observe(element);
    window.addEventListener('resize', resize);
    return () => { observer.disconnect(); window.removeEventListener('resize', resize); };
  }, [value]);
  useLayoutEffect(() => { if (focusRequest) field.current?.focus(); }, [focusRequest]);
  const submit = (event: FormEvent) => { event.preventDefault(); if (!busy && (value.trim()||attachments.length)) onSend(); };
  const keyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault(); if (!busy && (value.trim()||attachments.length)) onSend();
    }
  };
  return <div className="sophia-composer-group">{attachments.length>0&&<div className="sophia-attachments" aria-label="Arquivos selecionados">{attachments.map(item=><div className="sophia-attachment" key={item.id}><span>{item.name}</span><IconButton size="xs" icon={item.uploading?'refresh':'close'} label={item.uploading?'Enviando '+item.name:'Remover '+item.name} className={item.uploading?'is-uploading':''} disabled={busy} onClick={()=>onRemove?.(item.id)}/></div>)}</div>}<form className="sophia-composer" aria-label="Escrever para a Sophia" onSubmit={submit}>
    <input ref={files} className="sr-only" tabIndex={-1} type="file" multiple accept={CLIENT_FILE_EXTENSIONS.map(extension=>"."+extension).join(",")} aria-label="Selecionar documentos" onChange={event=>{onAttach?.(Array.from(event.target.files??[]));event.target.value='';}}/>
    <IconButton size="sm" icon="paperclip" label="Anexar documentos" disabled={busy} onClick={()=>files.current?.click()}/>
    <textarea maxLength={12000} ref={field} rows={1} value={value} aria-label="Mensagem para a Sophia" placeholder="Converse com a Sophia…" onChange={event => onChange(event.target.value)} onKeyDown={keyDown} onFocus={onFocus} onBlur={onBlur} />
    {onWakeToggle&&<IconButton size="sm" icon={wakeOn?'sound':'muted'} variant="blue-hover" aria-pressed={wakeOn} label={wakeOn?'Silenciar a ativação por voz ("Ei Sophia")':'Ligar a ativação por voz ("Ei Sophia")'} onClick={onWakeToggle}/>}
    {onVoice&&<IconButton size="sm" icon="mic" variant={voiceActive?'danger-hover':'blue-hover'} aria-pressed={voiceActive} label={voiceActive?'Encerrar conversa por voz':'Conversar por voz'} onClick={onVoice}/>}
    <IconButton size="sm" className="sophia-send" label="Enviar mensagem" icon="send" disabled={busy || !value.trim()&&!attachments.length} onClick={() => { if (!busy && (value.trim()||attachments.length)) onSend(); }} />
  </form></div>;
}
