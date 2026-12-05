export interface ProfileReference { id: string; name: string }
export interface UserProfile {
  id: string;
  name: string;
  unit: ProfileReference;
  sector: ProfileReference;
  role: ProfileReference & { code: string };
  isAdmin: boolean;
  permissions: string[];
}

const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const reference = (value: unknown): value is ProfileReference => record(value) && text(value.id) && text(value.name);

export function isUserProfile(value: unknown): value is UserProfile {
  return record(value) && text(value.id) && text(value.name) && reference(value.unit) && reference(value.sector)
    && reference(value.role) && 'code' in value.role && text(value.role.code)
    && typeof value.isAdmin === 'boolean' && value.isAdmin === (value.role.code === 'admin')
    && Array.isArray(value.permissions) && value.permissions.every(text);
}

export function canManageSettings(profile:UserProfile):boolean { return profile.isAdmin||profile.permissions?.includes('settings.manage')===true; }

export function firstName(name:string):string { return name.trim().split(/\s+/)[0]??''; }

export function canTrainSophia(profile:UserProfile):boolean { return profile.isAdmin||profile.permissions.includes('sophia.train'); }
