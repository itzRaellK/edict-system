import {lazy,Suspense,useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {cpfDigits,formatCpf} from '../../../shared/cpf';
import type {SophiaDocument} from '../../../shared/sophia';
import {FormInput,IconButton} from '../../design-system/primitives';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {SkeletonGroup} from '../Skeleton';
import {WorkspacePage} from '../WorkspacePage';
import './clients.css';

const PdfViewer=lazy(()=>import('./PdfViewer'));

export default function ClientsPage(){
  const [cpf,setCpf]=useState('');
  const [searched,setSearched]=useState('');
  const [items,setItems]=useState<SophiaDocument[]>([]);
  const [nextOffset,setNextOffset]=useState<number|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [validation,setValidation]=useState('');
  const [selected,setSelected]=useState<SophiaDocument|null>(null);
  const request=useRef(0);
  const loadingRef=useRef(false);

  useEffect(()=>()=>{request.current++;},[]);

  async function load(value:string,offset:number){
    if(offset>0&&loadingRef.current)return;
    const requestId=++request.current;
    loadingRef.current=true;
    setLoading(true);
    setError('');
    try{
      const result=await window.edict?.documents?.listByCpf({cpf:value,offset});
      if(requestId!==request.current)return;
      if(!result?.ok)throw new Error(result?.code);
      setItems(current=>offset?[...current,...result.data.items]:result.data.items);
      setNextOffset(result.data.nextOffset);
    }catch{
      if(requestId===request.current)setError('Não consegui carregar os documentos.');
    }finally{
      if(requestId===request.current){loadingRef.current=false;setLoading(false);}
    }
  }

  function search(event:FormEvent){
    event.preventDefault();
    if(cpf.length!==11){setValidation('Informe os 11 dígitos do CPF.');return;}
    setValidation('');
    setSearched(cpf);
    setItems([]);
    setNextOffset(null);
    void load(cpf,0);
  }

  const columns=useMemo<readonly TableColumn<SophiaDocument>[]>(()=>[
    {key:'document',title:'Documento',width:'fluid',render:row=><span>{row.name}</span>},
    {key:'actions',title:'Ações',width:96,render:row=><TableRowActions>
      <IconButton label={'Visualizar '+row.name} icon="eye" size="sm" onClick={()=>setSelected(row)}/>
    </TableRowActions>},
  ],[]);

  return <WorkspacePage title="Clientes">
    {selected?<Suspense fallback={<SkeletonGroup label="Abrindo o visualizador de PDF"/>}>
      <PdfViewer key={selected.id} document={selected} onClose={()=>setSelected(null)}/>
    </Suspense>:<>
      <form className="client-document-search" onSubmit={search}>
        <FormInput label="CPF do cliente" inputMode="numeric" autoComplete="off" maxLength={14} value={formatCpf(cpf)}
          aria-invalid={!!validation} onChange={event=>{setCpf(cpfDigits(event.target.value));setValidation('');}}/>
        <IconButton type="submit" label="Pesquisar documentos" icon="search" variant="blue-hover"/>
      </form>
      {validation&&<p className="client-document-error" role="alert">{validation}</p>}
      {searched&&<DataTable label="Documentos do cliente" columns={columns} rows={items} rowKey={row=>row.id}
        loading={loading} hasMore={nextOffset!==null} error={error} emptyMessage="Nenhum PDF encontrado para este CPF."
        onLoadMore={()=>void load(searched,nextOffset??0)} />}
    </>}
  </WorkspacePage>;
}
