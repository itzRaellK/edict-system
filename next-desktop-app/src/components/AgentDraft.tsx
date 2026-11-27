import { useEffect, useRef, useState } from 'react';
import { Button } from '../design-system/primitives';
import { Icon } from './Icon';
import { useExperience } from '../feedback/ExperienceProvider';

export function AgentDraft() {
  const [content, setContent] = useState('');
  const [saved, setSaved] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const revision = useRef(0);
  const { play } = useExperience();
  useEffect(() => {
    let active = true;
    void window.next?.workspace.getDraft().then(draft => {
      if (active) { setContent(draft.content); setSaved(draft.content); }
    }).catch(() => { if (active) setNotice('Não foi possível abrir o rascunho local.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  async function save() {
    if (!window.next || busy) return;
    setBusy(true); setNotice('');
    const current = revision.current;
    try {
      const draft = await window.next.workspace.saveDraft(content);
      setSaved(draft.content);
      setNotice(current === revision.current ? 'Rascunho salvo neste computador.' : 'Versão salva. Há alterações novas para salvar.');
      play('tap');
    } catch { setNotice('Não foi possível salvar. Seu texto continua aqui para tentar novamente.'); play('error'); }
    finally { setBusy(false); }
  }
  return <section className="agent-draft" aria-labelledby="draft-heading">
    <div className="draft-heading"><Icon name="spark" /><h2 id="draft-heading">Seu espaço de trabalho</h2></div>
    <label htmlFor="agent-draft">Rascunho para o assistente</label>
    <textarea id="agent-draft" placeholder="Anote o que você quer trabalhar com o assistente…" maxLength={12000} value={content} disabled={loading} onChange={event => { revision.current++; setContent(event.target.value); setNotice(''); }} />
    <Button variant="secondary" disabled={loading || busy || content === saved} onClick={save}>{busy ? 'Salvando…' : 'Salvar rascunho'}</Button>
    <p className="draft-note">O provedor de IA ainda não está conectado. Este rascunho fica somente neste computador.</p>
    {notice && <p className="draft-note" role="status">{notice}</p>}
  </section>;
}
