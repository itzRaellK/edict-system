import { CLIENT_FILE_EXTENSIONS } from '../../../shared/client-documents';
import { useId, useLayoutEffect, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { IconButton } from '../../design-system/primitives';
import { Icon } from '../Icon';
import { Tooltip } from '../Tooltip';

/**
 * One field: the text on top, a subtle footer below with attach, model provider, activation by voice and voice, and the
 * send action in a column on the field's right side, the arrow centered (no border, as the round button was).
 */
export function SophiaComposer({ value, onChange, onSend, focusRequest, busy = false, onFocus, onBlur, attachments = [], onAttach, onRemove, onVoice, voiceActive = false, onWakeToggle, wakeOn = false, providers = [], provider = null, onProvider }: {
  /** Starts or ends the voice conversation; absent when the voice is not available. */
  onVoice?():void;voiceActive?:boolean;
  /** Turns the activation by voice ("Ei Sophia") on or off. */
  onWakeToggle?():void;wakeOn?:boolean;
  /** Model providers offered by the backend and the one in use; the picker hides with fewer than two. */
  providers?:{id:string;label:string}[];provider?:string|null;onProvider?(id:string):void;
  attachments?:{id:string;name:string;uploading?:boolean}[];onAttach?(files:File[]):void;onRemove?(id:string):void;
  value: string; onChange(value: string): void; onSend(): void; focusRequest: number; busy?:boolean; onFocus?():void; onBlur?():void;
}) {
  const files=useRef<HTMLInputElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const menu=useRef<HTMLDivElement>(null);
  const menuId=useId();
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
  const canSend=!busy && (!!value.trim()||attachments.length>0);
  const submit = (event: FormEvent) => { event.preventDefault(); if (canSend) onSend(); };
  const keyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault(); if (canSend) onSend();
    }
  };
  const current=providers.find(item=>item.id===provider);
  return <div className="sophia-composer-group">{attachments.length>0&&<div className="sophia-attachments" aria-label="Arquivos selecionados">{attachments.map(item=><div className="sophia-attachment" key={item.id}><span>{item.name}</span><IconButton size="xs" icon={item.uploading?'refresh':'close'} label={item.uploading?'Enviando '+item.name:'Remover '+item.name} className={item.uploading?'is-uploading':''} disabled={busy} onClick={()=>onRemove?.(item.id)}/></div>)}</div>}<form className="sophia-composer" aria-label="Escrever para a Sophia" onSubmit={submit} onMouseDown={event=>{if(event.target===event.currentTarget){event.preventDefault();field.current?.focus();}}}>
    <input ref={files} className="sr-only" tabIndex={-1} type="file" multiple accept={CLIENT_FILE_EXTENSIONS.map(extension=>"."+extension).join(",")} aria-label="Selecionar documentos" onChange={event=>{onAttach?.(Array.from(event.target.files??[]));event.target.value='';}}/>
    <textarea maxLength={12000} ref={field} rows={1} value={value} aria-label="Mensagem para a Sophia" placeholder="Converse com a Sophia…" onChange={event => onChange(event.target.value)} onKeyDown={keyDown} onFocus={onFocus} onBlur={onBlur} />
    <div className="sophia-composer-footer">
      <div className="sophia-composer-tools">
        <IconButton size="xs" icon="paperclip" label="Anexar documentos" disabled={busy} onClick={()=>files.current?.click()}/>
        {providers.length>1&&current&&<>
          <Tooltip content="Provedor de IA"><button type="button" className="sophia-provider" popoverTarget={menuId} aria-haspopup="menu" aria-label={'Provedor de IA: '+current.label}><span>{current.label}</span><Icon name="chevron-down"/></button></Tooltip>
          <div ref={menu} id={menuId} popover="auto" role="menu" aria-label="Provedor de IA" className="sophia-provider-menu">
            {providers.map(item=><button key={item.id} type="button" role="menuitemradio" aria-checked={item.id===provider} onClick={()=>{onProvider?.(item.id);menu.current?.hidePopover();field.current?.focus();}}><span>{item.label}</span>{item.id===provider&&<Icon name="check"/>}</button>)}
          </div>
        </>}
        {onWakeToggle&&<IconButton size="xs" icon={wakeOn?'sound':'muted'} variant="blue-hover" aria-pressed={wakeOn} label={wakeOn?'Silenciar a ativação por voz ("Ei Sophia")':'Ligar a ativação por voz ("Ei Sophia")'} onClick={onWakeToggle}/>}
        {onVoice&&<IconButton size="xs" icon="mic" variant={voiceActive?'danger-hover':'blue-hover'} aria-pressed={voiceActive} label={voiceActive?'Encerrar conversa por voz':'Conversar por voz'} onClick={onVoice}/>}
      </div>
    </div>
    <Tooltip content="Enviar mensagem"><button type="submit" className="sophia-send" aria-label="Enviar mensagem" disabled={!canSend}><Icon name="send"/></button></Tooltip>
  </form></div>;
}
