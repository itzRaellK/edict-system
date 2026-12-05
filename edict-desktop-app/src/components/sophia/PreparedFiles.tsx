import type {PreparedSophiaDocument} from '../../../shared/sophia';
import {Icon} from '../Icon';

export function PreparedFiles({files}:{files:PreparedSophiaDocument[]}) {
  return <ul className="sophia-prepared-files" aria-label="PDFs preparados">
    {files.map(file=><li key={file.id} className="sophia-attachment">
      <Icon name="document"/>
      <span>{file.name}</span>
    </li>)}
  </ul>;
}
