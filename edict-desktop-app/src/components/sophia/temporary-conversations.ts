/**
 * Temporary Sophia conversations: a voice conversation, or the treatment of files sent from a client folder. They exist
 * on the server only while they last (the run needs a conversation), stay out of the chat list and are deleted for good
 * when they end. One not deleted yet (app closed, or deletion refused while a reply was pending) is kept here and
 * deleted on the next start.
 */
const PENDING_KEY='edict.voice.conversations';

export const pendingTemporaryIds=():string[]=>{
 try{const value=JSON.parse(localStorage.getItem(PENDING_KEY)??'[]');return Array.isArray(value)?value.filter(item=>typeof item==='string'):[];}
 catch{return [];}
};
const setPending=(ids:string[])=>{if(ids.length)localStorage.setItem(PENDING_KEY,JSON.stringify([...new Set(ids)].slice(-20)));else localStorage.removeItem(PENDING_KEY);};

/** Temporary conversations, kept out of the chat list. */
export const temporaryConversationIds=():ReadonlySet<string>=>new Set(pendingTemporaryIds());
export const keepTemporary=(id:string)=>setPending([...pendingTemporaryIds(),id]);

/** Deletes a temporary conversation (and its messages) for good; a refusal is tried again shortly, then on the next start. */
export function discardTemporary(id:string|null){
 const sophia=window.edict?.sophia;
 if(!id||!sophia)return;
 const attempt=(retry:boolean)=>void sophia.inactivate({conversationId:id}).then(result=>{
  if(result.ok)setPending(pendingTemporaryIds().filter(item=>item!==id));
  else if(retry)setTimeout(()=>attempt(false),15000);
 }).catch(()=>{});
 attempt(true);
}

/** Temporary conversations left by a closed app: deleted now (once per start). */
export function discardLeftTemporary(){
 const old=localStorage.getItem('edict.voice.conversation');
 if(old){localStorage.removeItem('edict.voice.conversation');setPending([...pendingTemporaryIds(),old]);}
 for(const left of pendingTemporaryIds())discardTemporary(left);
}
