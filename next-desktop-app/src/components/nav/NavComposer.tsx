import { useLayoutEffect, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { IconButton } from '../../design-system/primitives';

export function NavComposer({ value, onChange, onSend, focusRequest, busy = false, onFocus, onBlur }: {
  value: string; onChange(value: string): void; onSend(): void; focusRequest: number; busy?:boolean; onFocus?():void; onBlur?():void;
}) {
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
  const submit = (event: FormEvent) => { event.preventDefault(); if (!busy && value.trim()) onSend(); };
  const keyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault(); if (!busy && value.trim()) onSend();
    }
  };
  return <form className="nav-composer" aria-label="Escrever para o Nav" onSubmit={submit}>
    <textarea maxLength={12000} ref={field} rows={1} value={value} aria-label="Mensagem para o Nav" placeholder="Converse com o Nav…" onChange={event => onChange(event.target.value)} onKeyDown={keyDown} onFocus={onFocus} onBlur={onBlur} />
    <IconButton size="sm" className="nav-send" label="Enviar mensagem" icon="send" disabled={busy || !value.trim()} onClick={() => { if (!busy && value.trim()) onSend(); }} />
  </form>;
}
