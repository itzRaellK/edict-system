import type { ConversationDetail, ConversationPage, SophiaReply, SophiaDocument, RecordChange } from './sophia.js';
/** Durable workspace is hydrated through the backend; UI edits remain local until acknowledged. */
export interface SophiaMessage { documents?:SophiaDocument[]; id: string; role: 'user' | 'assistant'; text: string; requestId?: string; reply?: SophiaReply | null; createdAt?: string; backgroundProcessing?:true }

/**
 * Time a reply took, as the person felt it: from the message sent to the reply received (queue and reading included).
 * Readable, without decimals: 1 s, 35 s, 1 min 20 s, 1 h 2 min. Null without both times.
 */
export function elapsedTime(asked?:string,answered?:string):string|null{
  if(!asked||!answered)return null;
  const ms=Date.parse(answered)-Date.parse(asked);
  if(!Number.isFinite(ms)||ms<0)return null;
  const seconds=Math.max(1,Math.round(ms/1000));
  if(seconds<60)return seconds+' s';
  const minutes=Math.floor(seconds/60),rest=seconds%60;
  if(minutes<60)return minutes+' min'+(rest?' '+rest+' s':'');
  const hours=Math.floor(minutes/60),left=minutes%60;
  return hours+' h'+(left?' '+left+' min':'');
}
export interface SophiaConversation {
  id: string;
  title: string;
  folderId: string | null;
  status: 'active' | 'inactive';
  draft: string;
  messages: SophiaMessage[];
  remote?: boolean; loaded?: boolean; beforeTurn?:number|null; error?:string|null;
  /** Requests in progress, oldest first (up to three run at once); `pending` is the newest of them. */
  running?:string[]; pending?:string|null;
}
export interface SophiaFolder { id: string; name: string; collapsed: boolean }
export interface SophiaSession { conversations: SophiaConversation[]; folders: SophiaFolder[]; activeId: string }
export type SophiaAction =
  | { type:'hydrate'; page:ConversationPage }
  | { type:'loaded'; detail:ConversationDetail; older?:boolean }
  | { type:'pending'; id:string; requestId:string|null; error?:string|null }
  /** One request ended without a reply to show (the toaster tells it); the others go on. */
  | { type:'settled'; id:string; requestId:string }
  | {type:'documents-stored';id:string;requestId:string;documents:SophiaDocument[]}
  | {type:'background-accepted';id:string;requestId:string}
  | {type:'record-decided';id:string;requestId:string;change:RecordChange}
  | { type:'received'; id:string; requestId:string; text:string; reply?:SophiaReply }
  | { type:'error'; id:string; error:string|null }

  | {type:'folders-loaded';items:{id:string;name:string}[]}
  | {type:'workspace-saved';id:string;folderId:string|null}
  | { type: 'create-conversation'; id: string }
  | { type: 'activate'; id: string }
  | { type: 'draft'; text: string }
  | { type: 'send'; conversationId?:string; text?:string; messageId: string; documents?:SophiaDocument[] }
  | { type: 'inactivate'; id: string; fallbackId: string }
  | { type: 'create-folder'; id: string; name: string }
  | { type: 'toggle-folder'; id: string }
  | { type: 'delete-folder'; id: string; fallbackId:string }
  | { type: 'move'; id: string; folderId: string | null };

/** The requests in progress and the newest of them, kept together. */
const running=(ids:string[])=>({running:ids,pending:ids.at(-1)??null});
const emptyConversation = (id: string): SophiaConversation => ({ id, title: 'Nova conversa', folderId: null, status: 'active', draft: '', messages: [], loaded:true });
export const createSophiaSession = (id: string): SophiaSession => ({ conversations: [emptyConversation(id)], folders: [], activeId: id });

function mergeRecordDecisions(messages:ConversationDetail['messages'],current:readonly SophiaMessage[]):SophiaMessage[]{
  return messages.map(message=>{
    if(message.reply?.recordChange?.state!=='pending')return message;
    const established=current.find(item=>item.role==='assistant'&&item.requestId===message.requestId)?.reply?.recordChange;
    return established&&established.state!=='pending'?{...message,reply:{...message.reply,recordChange:established}}:message;
  });
}

export function messagesInTimeline(messages:readonly SophiaMessage[]):readonly SophiaMessage[]{
  if(messages.some(message=>!Number.isFinite(Date.parse(message.createdAt??''))))return messages;
  return [...messages].sort((a,b)=>Date.parse(a.createdAt!)-Date.parse(b.createdAt!));
}

export function sophiaReducer(state: SophiaSession, action: SophiaAction): SophiaSession {
  const active = state.conversations.find(chat => chat.id === state.activeId && chat.status === 'active');
  switch (action.type) {
    case 'folders-loaded': return {...state,folders:[...state.folders.filter(folder=>!action.items.some(item=>item.id===folder.id)),...action.items.map(item=>({...item,collapsed:state.folders.find(folder=>folder.id===item.id)?.collapsed??false}))]};
    case 'workspace-saved': return {...state,conversations:state.conversations.map(chat=>chat.id===action.id?{...chat,remote:true,folderId:action.folderId}:chat)};
    case 'hydrate': {
      const conversations=[...state.conversations];
      for(const item of action.page.items) {
        const index=conversations.findIndex(chat=>chat.id===item.id);
        if(index>=0)conversations[index]={...conversations[index],remote:true,title:item.title,folderId:item.folderId??null};
        else conversations.push({...emptyConversation(item.id),title:item.title,folderId:item.folderId??null,remote:true,loaded:false});
      }
      const placeholder=conversations.find(chat=>chat.id===state.activeId&&!chat.remote&&!chat.draft&&!chat.messages.length&&!chat.pending);
      if(placeholder&&action.page.items.length)return {...state,activeId:action.page.items[0].id,conversations:conversations.filter(chat=>chat.id!==placeholder.id)};
      return {...state,conversations};
    }
    case 'loaded': return {...state,conversations:state.conversations.map(chat=>chat.id!==action.detail.id?chat:{
      ...chat,remote:true,loaded:true,title:action.detail.title,folderId:action.detail.folderId??chat.folderId,beforeTurn:action.detail.beforeTurn,
      ...(action.older?{}:running(action.detail.activeRequestIds??(action.detail.activeRequestId?[action.detail.activeRequestId]:[]))),
      messages:action.older?[...mergeRecordDecisions(action.detail.messages,chat.messages),...chat.messages.filter(message=>!action.detail.messages.some(old=>old.id===message.id))]:mergeRecordDecisions(action.detail.messages,chat.messages),
    })};
    case 'documents-stored': return {...state,conversations:state.conversations.map(chat=>chat.id!==action.id?chat:{...chat,messages:chat.messages.map(message=>message.role==='user'&&message.requestId===action.requestId?{...message,documents:action.documents}:message)})};
    case 'background-accepted': return {...state,conversations:state.conversations.map(chat=>chat.id!==action.id?chat:{...chat,
      messages:chat.messages.map(message=>message.role==='user'&&message.requestId===action.requestId?{...message,backgroundProcessing:true}:message)})};
    case 'record-decided': return {...state,conversations:state.conversations.map(chat=>chat.id!==action.id?chat:{...chat,messages:chat.messages.map(message=>
      message.role==='assistant'&&message.requestId===action.requestId&&message.reply?.recordChange?{...message,reply:{...message.reply,recordChange:action.change}}:message)})};
    case 'pending': return {...state,conversations:state.conversations.map(chat=>chat.id!==action.id?chat:{...chat,error:action.error??null,
      ...running(action.requestId?[...(chat.running??[]).filter(id=>id!==action.requestId),action.requestId]:(chat.running??[]).filter(id=>id!==chat.pending))})};
    case 'settled': return {...state,conversations:state.conversations.map(chat=>chat.id!==action.id?chat:{...chat,...running((chat.running??[]).filter(id=>id!==action.requestId))})};
    case 'error': return {...state,conversations:state.conversations.map(chat=>chat.id!==action.id?chat:{...chat,error:action.error})};
    case 'received': {
      const updatedDocuments=new Map(action.reply?.documents?.map(document=>[document.id,document]));
      return {...state,conversations:state.conversations.map(chat=>{
        if(chat.id!==action.id)return chat;
        const messages=chat.messages.some(message=>message.role==='assistant'&&message.requestId===action.requestId)
          ?chat.messages:[...chat.messages,{id:action.requestId+'-assistant',requestId:action.requestId,role:'assistant' as const,text:action.text,reply:action.reply,createdAt:new Date().toISOString()}];
        const rest=(chat.running??[]).filter(id=>id!==action.requestId);
        return {
          ...chat,remote:true,loaded:true,...running(rest),error:chat.pending&&chat.pending!==action.requestId?chat.error:null,
          messages:messages.map(message=>{
            if(message.documents?.some(document=>updatedDocuments.has(document.id)))
              return {...message,documents:message.documents.map(document=>updatedDocuments.get(document.id)??document)};
            return message;
          }),
        };
      })};
    }

    case 'create-conversation': {
      if (state.conversations.some(chat => chat.id === action.id)) return state;
      // Repeated clicks must not fill the list with unused blank conversations.
      if (active && !active.messages.length && !active.draft.trim()) return state;
      return { ...state, activeId: action.id, conversations: [...state.conversations, emptyConversation(action.id)] };
    }
    case 'activate':
      return state.conversations.some(chat => chat.id === action.id && chat.status === 'active') ? { ...state, activeId: action.id } : state;
    case 'draft':
      return { ...state, conversations: state.conversations.map(chat => chat.id === state.activeId && chat.status === 'active' ? { ...chat, draft: action.text } : chat) };
    case 'send': {
      const target=action.conversationId?state.conversations.find(chat=>chat.id===action.conversationId&&chat.status==='active'):active;
      const text = action.text??target?.draft.trim();
      if (!target || !text&&!action.documents?.length || target.messages.some(message => message.id === action.messageId)) return state;
      return { ...state, conversations: state.conversations.map(chat => chat.id !== target.id ? chat : {
        ...chat, draft:target?.draft.trim()===text?'':chat.draft, title: chat.messages.length ? chat.title : (text||action.documents?.[0]?.name||'Documento').replace(/\s+/g, ' ').slice(0, 64),
        messages: [...chat.messages, { id: action.messageId, requestId: action.messageId, role: 'user', text:text??'', createdAt:new Date().toISOString(), ...(action.documents?.length?{documents:action.documents}:{}) }],
      }) };
    }
    case 'inactivate': {
      const target = state.conversations.find(chat => chat.id === action.id && chat.status === 'active');
      if (!target) return state;
      const conversations = state.conversations.filter(chat => chat.id !== action.id);
      if (action.id !== state.activeId) return { ...state, conversations };
      const neighbor = conversations.find(chat => chat.status === 'active');
      if (neighbor) return { ...state, conversations, activeId: neighbor.id };
      if (conversations.some(chat => chat.id === action.fallbackId)) return state;
      return { ...state, activeId: action.fallbackId, conversations: [...conversations, emptyConversation(action.fallbackId)] };
    }
    case 'create-folder': {
      const name = action.name.trim().slice(0, 60);
      if (!name || state.folders.some(folder => folder.id === action.id || folder.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) return state;
      return { ...state, folders: [...state.folders, { id: action.id, name, collapsed: false }] };
    }
    case 'delete-folder': {
      if(!state.folders.some(folder=>folder.id===action.id))return state;
      const conversations=state.conversations.filter(chat=>chat.folderId!==action.id);
      const folders=state.folders.filter(folder=>folder.id!==action.id);
      const active=conversations.find(chat=>chat.id===state.activeId&&chat.status==='active')??conversations.find(chat=>chat.status==='active');
      if(active)return {...state,folders,conversations,activeId:active.id};
      if(conversations.some(chat=>chat.id===action.fallbackId))return state;
      return {...state,folders,conversations:[...conversations,emptyConversation(action.fallbackId)],activeId:action.fallbackId};
    }
    case 'toggle-folder':
      return { ...state, folders: state.folders.map(folder => folder.id === action.id ? { ...folder, collapsed: !folder.collapsed } : folder) };
    case 'move': {
      if (action.folderId !== null && !state.folders.some(folder => folder.id === action.folderId)) return state;
      return { ...state, conversations: state.conversations.map(chat => chat.id === action.id && chat.status === 'active' ? { ...chat, folderId: action.folderId } : chat) };
    }
  }
}
