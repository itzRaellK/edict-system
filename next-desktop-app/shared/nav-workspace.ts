import type { ConversationDetail, ConversationPage, NavReply } from './nav.js';
/** UI drafts and folders are session-local; messages are loaded through the backend. */
export interface NavMessage { id: string; role: 'user' | 'assistant'; text: string; requestId?: string; reply?: NavReply | null }
export interface NavConversation {
  id: string;
  title: string;
  folderId: string | null;
  status: 'active' | 'inactive';
  draft: string;
  messages: NavMessage[];
  remote?: boolean; loaded?: boolean; beforeTurn?:number|null; pending?:string|null; error?:string|null;
}
export interface NavFolder { id: string; name: string; collapsed: boolean }
export interface NavSession { conversations: NavConversation[]; folders: NavFolder[]; activeId: string }
export type NavAction =
  | { type:'hydrate'; page:ConversationPage }
  | { type:'loaded'; detail:ConversationDetail; older?:boolean }
  | { type:'pending'; id:string; requestId:string|null; error?:string|null }
  | { type:'received'; id:string; requestId:string; text:string; reply?:NavReply }
  | { type:'error'; id:string; error:string|null }

  | { type: 'create-conversation'; id: string }
  | { type: 'activate'; id: string }
  | { type: 'draft'; text: string }
  | { type: 'send'; messageId: string }
  | { type: 'inactivate'; id: string; fallbackId: string }
  | { type: 'create-folder'; id: string; name: string }
  | { type: 'toggle-folder'; id: string }
  | { type: 'delete-folder'; id: string; fallbackId:string }
  | { type: 'move'; id: string; folderId: string | null };

const emptyConversation = (id: string): NavConversation => ({ id, title: 'Nova conversa', folderId: null, status: 'active', draft: '', messages: [] });
export const createNavSession = (id: string): NavSession => ({ conversations: [emptyConversation(id)], folders: [], activeId: id });

export function navReducer(state: NavSession, action: NavAction): NavSession {
  const active = state.conversations.find(chat => chat.id === state.activeId && chat.status === 'active');
  switch (action.type) {
    case 'hydrate': {
      const conversations=[...state.conversations];
      for(const item of action.page.items) {
        const index=conversations.findIndex(chat=>chat.id===item.id);
        if(index>=0)conversations[index]={...conversations[index],remote:true,title:item.title};
        else conversations.push({...emptyConversation(item.id),title:item.title,remote:true});
      }
      return {...state,conversations};
    }
    case 'loaded': return {...state,conversations:state.conversations.map(chat=>chat.id!==action.detail.id?chat:{
      ...chat,remote:true,loaded:true,title:action.detail.title,beforeTurn:action.detail.beforeTurn,
      pending:action.older?chat.pending:action.detail.activeRequestId,
      messages:action.older?[...action.detail.messages,...chat.messages.filter(message=>!action.detail.messages.some(old=>old.id===message.id))]:action.detail.messages,
    })};
    case 'pending': return {...state,conversations:state.conversations.map(chat=>chat.id!==action.id?chat:{...chat,pending:action.requestId,error:action.error??null})};
    case 'error': return {...state,conversations:state.conversations.map(chat=>chat.id!==action.id?chat:{...chat,error:action.error})};
    case 'received': return {...state,conversations:state.conversations.map(chat=>chat.id!==action.id?chat:{
      ...chat,remote:true,loaded:true,pending:chat.pending===action.requestId?null:chat.pending,error:chat.pending&&chat.pending!==action.requestId?chat.error:null,
      messages:chat.messages.some(message=>message.role==='assistant'&&message.requestId===action.requestId)?chat.messages:[...chat.messages,{id:action.requestId+'-assistant',requestId:action.requestId,role:'assistant',text:action.text,reply:action.reply}],
    })};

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
      const text = active?.draft.trim();
      if (!active || !text || active.messages.some(message => message.id === action.messageId)) return state;
      return { ...state, conversations: state.conversations.map(chat => chat.id !== active.id ? chat : {
        ...chat, draft: '', title: chat.messages.length ? chat.title : text.replace(/\s+/g, ' ').slice(0, 64),
        messages: [...chat.messages, { id: action.messageId, requestId: action.messageId, role: 'user', text }],
      }) };
    }
    case 'inactivate': {
      const target = state.conversations.find(chat => chat.id === action.id && chat.status === 'active');
      if (!target) return state;
      const conversations = state.conversations.map(chat => chat.id === action.id ? { ...chat, status: 'inactive' as const } : chat);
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
      const conversations=state.conversations.map(chat=>chat.folderId===action.id?{...chat,status:'inactive' as const}:chat);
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
