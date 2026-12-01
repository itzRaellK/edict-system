import './status-chip.css';

export function StatusChip({status,activeLabel='Ativo',inactiveLabel='Inativo'}:{status:'active'|'inactive';activeLabel?:string;inactiveLabel?:string}) {
  return <span className="status-chip inline-flex items-center justify-center rounded-pill whitespace-nowrap text-caption" data-status={status}>{status==='active'?activeLabel:inactiveLabel}</span>;
}
