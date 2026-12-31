import './status-chip.css';

export const statusLabels={active:'Ativo',inactive:'Inativo'} as const;

export function StatusChip({status,activeLabel=statusLabels.active,inactiveLabel=statusLabels.inactive}:{status:'active'|'inactive';activeLabel?:string;inactiveLabel?:string}) {
  return <span className="status-chip inline-flex items-center justify-center rounded-pill whitespace-nowrap text-caption" data-status={status}>{status==='active'?activeLabel:inactiveLabel}</span>;
}
