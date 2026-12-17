import {createContext,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode,type SetStateAction,type UIEvent} from 'react';

const queryLifetime=30_000;
const maxQueries=24;
const maxViewEntries=64;

function remember<V>(entries:Map<string,V>,key:string,value:V,limit:number){
  entries.delete(key);
  entries.set(key,value);
  if(entries.size>limit)entries.delete(entries.keys().next().value!);
}

class SessionCache {
  private readonly queries=new Map<string,{value:unknown;expires:number}>();
  private readonly views=new Map<string,unknown>();
  revision=0;

  readQuery<T>(key:string):T|undefined {
    const entry=this.queries.get(key);
    return entry&&entry.expires>Date.now()?entry.value as T:undefined;
  }

  writeQuery(key:string,value:unknown){
    remember(this.queries,key,{value,expires:Date.now()+queryLifetime},maxQueries);
  }

  deleteQuery(key:string){this.queries.delete(key);}

  invalidateQueries(){
    this.revision++;
    this.queries.clear();
  }

  readView<T>(key:string):T|undefined {return this.views.get(key) as T|undefined;}
  writeView(key:string,value:unknown){remember(this.views,key,value,maxViewEntries);}
}

const CacheContext=createContext<SessionCache|null>(null);

export function SessionCacheProvider({children}:{children:ReactNode}){
  const [cache]=useState(()=>new SessionCache());
  return <CacheContext.Provider value={cache}>{children}</CacheContext.Provider>;
}

export function useSessionCache(){return useContext(CacheContext);}

/** Keep committed view preferences for the lifetime of the signed-in window. */
export function useViewState<T>(key:string,initial:T){
  const cache=useSessionCache();
  const read=()=>{
    const saved=cache?.readView<T>(key);
    return saved===undefined?initial:saved;
  };
  const [snapshot,setSnapshot]=useState(()=>({key,value:read()}));
  const value=snapshot.key===key?snapshot.value:read();
  useEffect(()=>{cache?.writeView(key,value);},[cache,key,value]);
  const setValue=(next:SetStateAction<T>)=>setSnapshot(current=>({key,value:typeof next==='function'
    ?(next as (previous:T)=>T)(current.key===key?current.value:read()):next}));
  return [value,setValue] as const;
}

export function useViewScroll<T extends HTMLElement>(key:string|undefined,ready:boolean){
  const cache=useSessionCache();
  const ref=useRef<T>(null);
  const restored=useRef<string|undefined>(undefined);
  useLayoutEffect(()=>{
    if(!ready){restored.current=undefined;return;}
    if(!key||restored.current===key)return;
    const position=cache?.readView<{top:number;left:number}>(key);
    ref.current?.scrollTo(position?.left??0,position?.top??0);
    restored.current=key;
  },[cache,key,ready]);
  return {ref,onScroll:(event:UIEvent<T>)=>{
    if(key&&ready&&restored.current===key){
      const {scrollTop,scrollLeft}=event.currentTarget;
      cache?.writeView(key,{top:scrollTop,left:scrollLeft});
    }
  }};
}
