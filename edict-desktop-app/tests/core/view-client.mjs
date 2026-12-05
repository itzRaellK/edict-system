/** Minimal thenable PostgREST client used to verify no RPC is called for reads. */
export function viewClient(execute){
 return {schema:schema=>({rpc(){throw Error('Unexpected RPC for a read');},from:view=>{
  const request={schema,view,steps:[]};let builder;
  builder=new Proxy({}, {get(_,key){if(key==='then')return (resolve,reject)=>Promise.resolve().then(()=>execute(request)).then(resolve,reject);
   return (...args)=>{request.steps.push([key,...args]);return builder;};}});return builder;
 }})};
}
