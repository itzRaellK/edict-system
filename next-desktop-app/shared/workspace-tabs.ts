export interface WorkspaceTab { id: string; title: string; closable: boolean }
export interface WorkspaceNavigation { tabs: WorkspaceTab[]; activeId: string }
export type WorkspaceAction = { type: 'reset' } | { type: 'open'; tab: WorkspaceTab } | { type: 'activate' | 'close'; id: string };
export const createWorkspace = (): WorkspaceNavigation => ({ tabs: [{ id: 'home', title: 'Início', closable: false }], activeId: 'home' });

export function workspaceReducer(state: WorkspaceNavigation, action: WorkspaceAction): WorkspaceNavigation {
  if (action.type === 'reset') return createWorkspace();
  if (action.type === 'open') {
    const existing = state.tabs.find(tab => tab.id === action.tab.id);
    return { tabs: existing ? state.tabs : [...state.tabs, action.tab], activeId: action.tab.id };
  }
  const index = state.tabs.findIndex(tab => tab.id === action.id);
  if (index < 0) return state;
  if (action.type === 'activate') return { ...state, activeId: action.id };
  if (!state.tabs[index].closable || state.tabs.length === 1) return state;
  const tabs = state.tabs.filter(tab => tab.id !== action.id);
  return { tabs, activeId: state.activeId === action.id ? tabs[Math.min(index, tabs.length - 1)].id : state.activeId };
}
