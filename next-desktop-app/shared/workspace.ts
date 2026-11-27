export interface Draft { content: string; updatedAt: string | null }
export interface WorkspaceBridge { getDraft(): Promise<Draft>; saveDraft(content: string): Promise<Draft> }
