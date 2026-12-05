import type { DesktopBridge } from '../shared/auth';

declare global {
  interface Window { edict?: DesktopBridge }
}
