import { dateFromBrazilian, dateToBrazilian } from './dates.js';
import { oabValue } from './oab.js';
import { postalDigits } from './postal-code.js';

export interface PersonalProfileFields {
  name: string;
  gender: string | null;
  personal_email: string | null;
  birth_date: string | null;
  phone: string | null;
  postal_code: string | null;
  address: string | null;
  address_number: string | null;
  address_complement: string | null;
  neighborhood: string | null;
  city_id: string | null;
  clothing_size: string | null;
  oab: string | null;
}

export interface PersonalProfile extends PersonalProfileFields {
  cpf: string | null;
  corporate_email: string | null;
  city_label: string | null;
  job_position: string | null;
  contract_type: string | null;
}

export type PersonalProfileResult = { ok: true; data: PersonalProfile }
  | { ok: false; code: 'denied' | 'validation' | 'unavailable' | 'failed' };

const detailLimits = { address: 240, address_number: 32, address_complement: 120, neighborhood: 120, clothing_size: 32 } as const;
const nullableColumns = [
  'gender', 'personal_email', 'birth_date', 'phone', 'postal_code', 'city_id', 'oab', ...Object.keys(detailLimits),
  'cpf', 'corporate_email', 'city_label', 'job_position', 'contract_type',
];
export const personalProfileColumns = ['name', ...nullableColumns].join(',');

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function dateIsValid(value: string): boolean {
  return dateFromBrazilian(dateToBrazilian(value)) === value && !value.startsWith('0000-');
}

export function personalProfileUpdate(data: unknown): Partial<PersonalProfileFields> | null {
  if (!isRecord(data) || Object.keys(data).length === 0) return null;
  const update: Partial<PersonalProfileFields> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== null && typeof value !== 'string') return null;
    const text = value?.trim() || null;
    switch (key) {
      case 'name':
        if (!text || text.length > 120) return null;
        update.name = text;
        break;
      case 'gender':
        if (text && (text.length > 120 || /[\r\n]/.test(text))) return null;
        update.gender = text;
        break;
      case 'personal_email':
        if (text && (text.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text))) return null;
        update.personal_email = text;
        break;
      case 'birth_date':
        if (text && !dateIsValid(text)) return null;
        update.birth_date = text;
        break;
      case 'phone':
        if (text && !/^[0-9]{10,13}$/.test(text)) return null;
        update.phone = text;
        break;
      case 'oab':
        if (text && !oabValue(text)) return null;
        update.oab = text ? oabValue(text) : null;
        break;
      case 'postal_code':
        if (text && !postalDigits(text)) return null;
        update.postal_code = text ? postalDigits(text) : null;
        break;
      case 'city_id':
        if (text && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(text)) return null;
        update.city_id = text;
        break;
      case 'address': case 'address_number': case 'address_complement': case 'neighborhood': case 'clothing_size':
        if (text && (text.length > detailLimits[key] || /[\r\n]/.test(text))) return null;
        update[key] = text;
        break;
      default:
        return null;
    }
  }
  return update;
}

export function readPersonalProfile(data: unknown): PersonalProfile | null {
  if (!isRecord(data) || typeof data.name !== 'string' ||
      nullableColumns.some(key => data[key] !== null && typeof data[key] !== 'string')) return null;
  return Object.fromEntries(personalProfileColumns.split(',').map(key => [key, data[key]])) as unknown as PersonalProfile;
}
