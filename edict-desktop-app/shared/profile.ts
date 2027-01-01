export interface ProfileReference { id: string; name: string }
export interface UserProfile {
  id: string;
  name: string;
  unit: ProfileReference;
  sector: ProfileReference;
  role: ProfileReference;
  permissions: string[];
}

const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const reference = (value: unknown): value is ProfileReference => record(value) && text(value.id) && text(value.name);

export function readUserProfile(value: unknown): UserProfile | null {
  if (!record(value) || !text(value.id) || !text(value.name) || !reference(value.unit)
    || !reference(value.sector) || !reference(value.role)) return null;
  const permissions = value.permissions === undefined ? [] : value.permissions;
  if (!Array.isArray(permissions) || !permissions.every(text)) return null;
  return { id: value.id, name: value.name, unit: value.unit, sector: value.sector, role: value.role, permissions };
}

export function firstName(name:string):string { return name.trim().split(/\s+/)[0]??''; }

export type CommercialChannel='external'|'online';
