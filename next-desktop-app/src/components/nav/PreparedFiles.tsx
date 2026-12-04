import type {PreparedNavDocument} from '../../../shared/nav';
import {Icon} from '../Icon';

export function PreparedFiles({files}:{files:PreparedNavDocument[]}) {
  return <ul className="nav-prepared-files" aria-label="PDFs preparados">
    {files.map(file=><li key={file.id} className="nav-attachment">
      <Icon name="document"/>
      <span>{file.name}</span>
    </li>)}
  </ul>;
}
