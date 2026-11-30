import type { UserProfile } from './profile.js';
import type { WindowBridge } from './window.js';
import type { WorkspaceBridge } from './workspace.js';

export interface Account {
  id: string;
  email: string;
  profile: UserProfile;
}

export type AuthFailure = 'invalid_credentials' | 'email_not_confirmed' | 'rate_limited' | 'unavailable' | 'configuration' | 'validation' | 'access_denied';
export type SignInResult = { ok: true; account: Account } | { ok: false; code: AuthFailure };

export interface DesktopBridge {
  workspace: WorkspaceBridge;
  window: WindowBridge;
  auth: {
    getAccount(): Promise<Account | null>;
    signIn(credentials: { email: string; password: string }): Promise<SignInResult>;
    signOut(): Promise<void>;
    onAccountChanged(callback: (account: Account | null) => void): () => void;
  };
}
