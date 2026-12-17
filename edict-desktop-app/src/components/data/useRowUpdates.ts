import {useCallback,useRef,useState} from 'react';

export type BeginRowUpdate=(id:string|null|undefined)=>()=>void;

export function useRowUpdates(){
  const active=useRef(new Map<string,number>());
  const [updatingRows,setUpdatingRows]=useState<ReadonlySet<string>>(()=>new Set());
  const beginRowUpdate=useCallback<BeginRowUpdate>(id=>{
    if(!id)return ()=>{};
    active.current.set(id,(active.current.get(id)??0)+1);
    setUpdatingRows(new Set(active.current.keys()));
    let ended=false;
    return ()=>{
      if(ended)return;
      ended=true;
      const count=active.current.get(id)??0;
      if(count>1)active.current.set(id,count-1);
      else active.current.delete(id);
      setUpdatingRows(new Set(active.current.keys()));
    };
  },[]);
  return {updatingRows,beginRowUpdate};
}
