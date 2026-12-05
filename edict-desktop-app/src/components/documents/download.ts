import type {DownloadedDocument} from '../../../shared/documents';

export function downloadFile(file:DownloadedDocument) {
  const url=URL.createObjectURL(new Blob([Uint8Array.from(file.bytes)],{type:file.mimeType}));
  const link=document.createElement('a');
  link.href=url;
  link.download=file.name;
  link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
