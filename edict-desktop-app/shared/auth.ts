import type {CatalogBridge} from './catalogs.js';
import type { UsersBridge } from './users.js';
import type { LeadsBridge } from './leads.js';
import type { ContextBridge } from './context.js';
import type { ClientsBridge, OriginsBridge } from './clients.js';
import type { DocumentTypesBridge } from './document-types.js';
import type { CasesBridge } from './cases.js';
import type { AuditBridge } from './audit.js';
import type { RunPodBridge } from './runpod.js';
import type { AiBridge } from './ai.js';
import type { NotificationsBridge } from './notifications.js';
import type { FailuresBridge } from './failures.js';
import type { FailuresReadBridge } from './failure-issues.js';
import type { ClientDocumentsBridge } from './client-documents.js';
import type {DocumentsBridge} from './documents.js';
import type { SophiaBridge } from './sophia.js';
import type { UserProfile } from './profile.js';
import type { PersonalProfileFields, PersonalProfileResult } from './personal-profile.js';
import type { WindowBridge } from './window.js';
import type { WorkspaceBridge } from './workspace.js';
import type { IntegrationsBridge } from './integrations.js';
import type { VoiceBridge } from './voice.js';
import type { MessagingBridge } from './messaging.js';
import type { PleadingsBridge } from './pleadings.js';
import type { PresenceBridge } from './presence.js';
import type {TasksBridge} from './tasks.js';
import type {KnowledgeFilesBridge} from './knowledge-files.js';
import type {InstructionsBridge} from './instructions.js';

export interface Account {
  id: string;
  email: string;
  profile: UserProfile;
}

export type AuthFailure = 'invalid_credentials' | 'email_not_confirmed' | 'rate_limited' | 'unavailable' | 'configuration' | 'validation' | 'access_denied';
export type SignInResult = { ok: true; account: Account; remembered?:boolean } | { ok: false; code: AuthFailure };

export interface DesktopBridge {
  documents: DocumentsBridge;
  clipboard: { writeText(text: string): Promise<void> };
  users: UsersBridge;
  leads: LeadsBridge;
  context: ContextBridge;
  clients: ClientsBridge;
  cases: CasesBridge;
  audit: AuditBridge;
  runpod: RunPodBridge;
  ai: AiBridge;
  notifications: NotificationsBridge;
  failures: FailuresBridge;
  failureIssues: FailuresReadBridge;
  voice?: VoiceBridge;
  clientDocuments: ClientDocumentsBridge;
  origins: OriginsBridge;
  documentTypes: DocumentTypesBridge;
  catalogs: CatalogBridge;
  sophia: SophiaBridge;
  messaging: MessagingBridge;
  pleadings: PleadingsBridge;
  knowledgeFiles: KnowledgeFilesBridge;
  instructions: InstructionsBridge;
  presence: PresenceBridge;
  tasks: TasksBridge;
  integrations: IntegrationsBridge;
  workspace: WorkspaceBridge;
  window: WindowBridge;
  auth: {
    getRemembered(): Promise<{email:string}|null>;
    forget():Promise<void>;
    getAccount(): Promise<Account | null>;
    getPersonalProfile(): Promise<PersonalProfileResult>;
    savePersonalProfile(fields: Partial<PersonalProfileFields>): Promise<PersonalProfileResult>;
    signIn(credentials: { email: string; password: string; remember?:boolean }): Promise<SignInResult>;
    signOut(): Promise<void>;
    onAccountChanged(callback: (account: Account | null) => void): () => void;
  };
}
