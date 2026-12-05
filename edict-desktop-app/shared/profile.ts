export interface ProfileReference { id: string; name: string }
export interface UserProfile {
  id: string;
  name: string;
  unit: ProfileReference;
  sector: ProfileReference;
  role: ProfileReference & { code: string };
}

const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const reference = (value: unknown): value is ProfileReference => record(value) && text(value.id) && text(value.name);

export function isUserProfile(value: unknown): value is UserProfile {
  return record(value) && text(value.id) && text(value.name) && reference(value.unit) && reference(value.sector)
    && reference(value.role) && 'code' in value.role && text(value.role.code);
}

export function firstName(name:string):string { return name.trim().split(/\s+/)[0]??''; }

export type CommercialChannel='external'|'online';
