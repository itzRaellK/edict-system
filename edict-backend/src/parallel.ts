/**
 * Runs `work` on every item with at most `limit` running at once; each finished item frees its place for the next one.
 * Results keep the order of the items. The first failure rejects the whole run and no new item starts after it (the ones
 * already running end on their own, with the shared abort signal of the caller).
 */
export async function inParallel<T,R>(items:readonly T[],limit:number,work:(item:T,index:number)=>Promise<R>):Promise<R[]>{
  const results=new Array<R>(items.length);
  let next=0,failed=false;
  const lane=async()=>{
    while(!failed&&next<items.length){
      const index=next++;
      try{results[index]=await work(items[index]!,index);}
      catch(error){failed=true;throw error;}
    }
  };
  await Promise.all(Array.from({length:Math.max(1,Math.min(limit,items.length))},lane));
  return results;
}
