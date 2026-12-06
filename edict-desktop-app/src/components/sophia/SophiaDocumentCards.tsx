import { lazy, Suspense, useEffect, useState } from 'react';
import type { SophiaDocument } from '../../../shared/sophia';
import { formatBytes } from '../../../shared/client-documents';
import { IconButton } from '../../design-system/primitives';
import { useExperience } from '../../feedback/ExperienceProvider';
import { DocumentThumbnail } from '../clients/DocumentThumbnail';
import './sophia-document-cards.css';

const FileViewer = lazy(async () => ({ default: (await import('../viewer/FileViewer')).FileViewer }));

/**
 * Documents of a client folder that the Sophia brought into the reply: a card with the stored thumbnail opens the
 * universal viewer, like a quick visual search; the download goes straight to disk through the folder.
 */
export function SophiaDocumentCards({ files }: { files: SophiaDocument[] }) {
  const { play } = useExperience();
  const [viewing, setViewing] = useState<number | null>(null), [lastViewed, setLastViewed] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState('');
  useEffect(() => { if (viewing !== null) setLastViewed(viewing); }, [viewing]);
  const items = files.map(file => ({ id: file.id, name: file.name, mime_type: file.mimeType, byte_size: file.bytes }));
  async function save(id: string) {
    if (busy) return;
    setBusy(id); setError('');
    try {
      const result = await window.edict?.clientDocuments?.save({ id });
      if (!result?.ok) throw new Error(result?.code ?? 'unavailable');
      if (result.data.saved) play('success');
    } catch { setError('Não consegui baixar o arquivo. Tente novamente.'); play('error'); }
    finally { setBusy(null); }
  }
  return <>
    <ul className="sophia-document-cards" aria-label="Documentos encontrados">
      {files.map((file, index) => <li key={file.id} className="sophia-document-card">
        <button type="button" className="sophia-document-open" aria-label={'Abrir ' + file.name} onClick={() => { setViewing(index); play('tap'); }}>
          <DocumentThumbnail id={file.id} name={file.name} mimeType={file.mimeType} hasThumbnail={!!file.thumbnail} />
          <span className="sophia-document-name">{file.name}</span>
          <span className="sophia-document-size">{formatBytes(file.bytes)}</span>
        </button>
        <IconButton size="xs" label={'Baixar ' + file.name} icon={busy === file.id ? 'refresh' : 'download'} variant="blue-hover"
          className={'sophia-document-save' + (busy === file.id ? ' sophia-download-pending' : '')} disabled={busy !== null} onClick={() => void save(file.id)} />
      </li>)}
    </ul>
    {error && <div className="sophia-prepared-error" role="alert">{error}</div>}
    {lastViewed !== null && <Suspense fallback={null}><FileViewer open={viewing !== null} items={items} index={viewing ?? lastViewed} onIndex={setViewing} onClose={() => setViewing(null)}
      onDownload={item => void save(item.id)}
      load={async item => {
        const result = await window.edict!.clientDocuments.preview({ id: item.id });
        return result.ok ? result : { ok: false, message: result.code === 'too_large' ? 'Arquivo grande demais para visualizar no aplicativo (acima de 50 MB). Baixe para abrir no computador.' : 'Não foi possível abrir este documento.' };
      }} /></Suspense>}
  </>;
}
