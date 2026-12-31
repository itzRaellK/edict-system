import { useEffect, useId, useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { formatPostalCode } from '../../../shared/clients';
import { formatCpf } from '../../../shared/cpf';
import { today } from '../../../shared/dates';
import { formatOab, oabValue } from '../../../shared/oab';
import { personalProfileUpdate, type PersonalProfile, type PersonalProfileFields, type PersonalProfileResult } from '../../../shared/personal-profile';
import { postalDigits } from '../../../shared/postal-code';
import type { UserProfile } from '../../../shared/profile';
import { Button, FormInput} from '../../design-system/primitives';
import { formatPhone, phoneDigits } from '../commercial/LeadFields';
import { DateInput } from '../data/DateInput';
import { SearchableSelect } from '../data/SearchableSelect';
import { useSessionCache } from '../data/session-cache';
import { Icon } from '../Icon';
import { PrivacyNoticeContent } from '../privacy/PrivacyNotice';
import { toast } from '../toast';
import { ProfileLayout, ProfileSkeleton, profileTab } from './ProfileLayout';

type Field = { key: keyof PersonalProfileFields; label: string; wide?: boolean } & InputHTMLAttributes<HTMLInputElement>;
const personalFields: Field[] = [
  { key: 'name', label: 'Nome', maxLength: 120, autoComplete: 'name', required: true, wide: true },
  { key: 'gender_id', label: 'Gênero' },
  { key: 'birth_date', label: 'Data de nascimento' },
  { key: 'personal_email', label: 'E-mail pessoal', type: 'email', maxLength: 320, autoComplete: 'email' },
  { key: 'phone', label: 'Celular', type: 'tel', maxLength: 21, autoComplete: 'tel' },
  { key: 'clothing_size', label: 'Tamanho de roupa', maxLength: 32 },
  { key: 'oab', label: 'OAB', placeholder: 'UF 000.000', maxLength: 16 },
];
const addressFields: Field[] = [
  { key: 'address', label: 'Logradouro', maxLength: 240, autoComplete: 'address-line1', wide: true },
  { key: 'address_number', label: 'Número', maxLength: 32 },
  { key: 'address_complement', label: 'Complemento', maxLength: 120, autoComplete: 'address-line2' },
  { key: 'neighborhood', label: 'Bairro', maxLength: 120, autoComplete: 'address-level3', wide: true },
];
const editableKeys = [...personalFields.map(field => field.key), ...addressFields.map(field => field.key), 'postal_code', 'city_id'] as const;
type Draft = Record<keyof PersonalProfileFields, string> & { city_label: string; gender_label: string };

function toDraft(profile: PersonalProfile): Draft {
  return {
    ...Object.fromEntries(editableKeys.map(key => [key, profile[key] ?? ''])) as Record<keyof PersonalProfileFields, string>,
    city_label: profile.city_label ?? '',
    gender_label: profile.gender_label ?? '',
    phone: formatPhone(profile.phone), postal_code: formatPostalCode(profile.postal_code),
    oab: formatOab(profile.oab),
  };
}

const errors: Record<Extract<PersonalProfileResult, { ok: false }>['code'], string> = {
  denied: 'Sua sessão não está disponível. Entre novamente para acessar seu perfil.',
  validation: 'Confira os dados do perfil antes de salvar.',
  unavailable: 'Não foi possível conectar agora. Tente novamente.',
  failed: 'Não foi possível ler o retorno do perfil.',
};

async function loadCities(search: string, offset: number) {
  const result = await window.edict?.users.options({ field: 'city', purpose: 'form', search, offset });
  if (!result?.ok) throw new Error('Não foi possível consultar as cidades.');
  return result.data;
}

async function loadGenders(search: string, offset: number) {
  const result = await window.edict?.users.options({ field: 'gender', purpose: 'form', search, offset });
  if (!result?.ok) throw new Error('Não foi possível consultar os tipos de gênero.');
  return result.data;
}

function ReadOnlyField({ label, value }: { label: string; value: string | null }) {
  const id = useId();
  return <div className="profile-field">
    <label className="text-ink-secondary" htmlFor={id} aria-hidden="true">{label}</label>
    <div className="profile-field-locked">
      <FormInput id={id} label={label} aria-label={label} value={value ?? ''} placeholder="—" className="read-only:bg-raised" readOnly />
      <Icon name="lock" />
    </div>
  </div>;
}

export default function ProfilePage({ profile }: { profile: UserProfile }) {
  const cache=useSessionCache();
  const [tab, setTab] = useState(profileTab);
  const [dataVisited, setDataVisited] = useState(() => tab === 'data');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [record, setRecord] = useState<PersonalProfile | null>(()=>cache?.readQuery<PersonalProfile>('profile:personal')??null);
  const [draft, setDraft] = useState<Draft | null>(()=>record&&toDraft(record));
  const [loadError, setLoadError] = useState(false);
  // An incomplete date lives only in its field: discarding starts that field again.
  const [discards, setDiscards] = useState(0);
  const [saving, setSaving] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const lookupRequest = useRef(0);
  const scope = useId();
  const formId = `${scope}-form`;
  const initial = record && toDraft(record);

  useEffect(() => {
    function updateTab() {
      const next = profileTab();
      setTab(next);
      if (next === 'data') setDataVisited(true);
    }
    window.addEventListener('hashchange', updateTab);
    return () => window.removeEventListener('hashchange', updateTab);
  }, []);

  useEffect(() => {
    if (!dataVisited) return;
    let active = true;
    const revision=cache?.revision;
    async function load() {
      try {
        const saved=loadAttempt===0?cache?.readQuery<PersonalProfile>('profile:personal'):undefined;
        if(saved){setRecord(saved);setDraft(toDraft(saved));return;}
        const result = await window.edict?.auth.getPersonalProfile();
        if (!active) return;
        if (!result?.ok) { setLoadError(true); toast.error(errors[result?.code ?? 'unavailable']); return; }
        if(cache?.revision===revision)cache?.writeQuery('profile:personal',result.data);
        const values = toDraft(result.data);
        setRecord(result.data);
        setDraft(values);
      } catch {
        if (active) { setLoadError(true); toast.error(errors.unavailable); }
      }
    }
    void load();
    return () => { active = false; lookupRequest.current++; };
  }, [cache, dataVisited, loadAttempt]);


  const dirty = initial && draft && editableKeys.some(key => draft[key] !== initial[key]);

  function discard() {
    lookupRequest.current++;
    setDraft(initial);
    setDiscards(count => count + 1);
    setLookingUp(false);
  }

  function edit(key: keyof PersonalProfileFields, value: string) {
    setDraft(current => current && { ...current, [key]: value });
  }

  async function findPostalCode() {
    const start = draft;
    const digits = postalDigits(start?.postal_code);
    if (!start || !digits) { toast.error('Informe um CEP com oito dígitos.'); return; }
    const request = ++lookupRequest.current;
    setLookingUp(true);
    const result = await window.edict?.users.lookupPostalCode({ postalCode: digits }).catch(() => undefined);
    if (lookupRequest.current !== request) return;
    if (!result?.ok) {
      setLookingUp(false);
      toast.error(result?.code === 'not_found' ? 'CEP não encontrado.' : 'Não foi possível consultar o CEP.');
      return;
    }
    const { address, neighborhood, city } = result.data;
    setDraft(current => {
      if (!current || postalDigits(current.postal_code) !== digits) return current;
      return {
        ...current,
        address: address && current.address === start.address ? address : current.address,
        neighborhood: neighborhood && current.neighborhood === start.neighborhood ? neighborhood : current.neighborhood,
        ...(city && current.city_id === start.city_id ? { city_id: city.id, city_label: city.name } : {}),
      };
    });
    setLookingUp(false);
    if (!city) toast.info('Selecione a cidade no catálogo.');
  }

  /** The browser's own validation goes to the toaster, one field at a time. */
  function refuse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const field = event.currentTarget.querySelector<HTMLInputElement>('input:invalid');
    if (!field || field !== event.target) return;
    toast.error(field.validity.customError ? field.validationMessage : `Confira o campo “${field.getAttribute('aria-label')}”.`);
    field.focus();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !initial || !dirty || saving || lookingUp) return;
    const changes: Record<string, string | null> = {};
    for (const key of editableKeys) {
      if (initial[key] === draft[key]) continue;
      const value = key === 'phone' ? phoneDigits(draft[key]) : draft[key];
      if (key === 'oab' && draft.oab.trim() && !oabValue(draft.oab)) { toast.error('Informe a OAB com a UF e o número, como MG 123.456.'); return; }
      changes[key] = value;
    }
    const update = personalProfileUpdate(changes);
    if (!update) { toast.error(errors.validation); return; }
    setSaving(true);
    try {
      const result = await window.edict?.auth.savePersonalProfile(update);
      if (!result?.ok) { toast.error(errors[result?.code ?? 'unavailable']); return; }
      cache?.invalidateQueries();
      cache?.writeQuery('profile:personal',result.data);
      const values = toDraft(result.data);
      setRecord(result.data);
      setDraft(values);
      toast.success('Perfil atualizado.');
    } catch {
      toast.error(errors.unavailable);
    } finally {
      setSaving(false);
    }
  }

  function renderField({ key, label, wide, ...input }: Field) {
    if (key === 'gender_id') {
      const genderId = draft?.gender_id;
      return <div className="profile-field" key={key}>
        <span className="text-ink-secondary" aria-hidden="true">{label}</span>
        <SearchableSelect label={label} selected={genderId ? { value: genderId, label: draft.gender_label } : undefined}
          loadOptions={loadGenders} disabled={saving} onChange={option => {
            setDraft(current => current && { ...current, gender_id: option?.value ?? '', gender_label: option?.label ?? '' });
          }} />
      </div>;
    }
    if (key === 'birth_date') return <div className="profile-field" key={key}>
      <span className="text-ink-secondary" aria-hidden="true">{label}</span>
      <DateInput key={discards} label={label} placeholder="DD/MM/AAAA" value={draft?.birth_date ?? ''} max={today()} disabled={saving} onChange={value => edit(key, value)} />
    </div>;
    const id = `${scope}-${key}`;
    return <div className={wide ? 'profile-field profile-field-wide' : 'profile-field'} key={key}>
      <label className="text-ink-secondary" htmlFor={id} aria-hidden="true">{label}</label>
      <FormInput id={id} label={label} aria-label={label} placeholder="" {...input} value={draft?.[key] ?? ''} disabled={saving} onChange={event => {
        const text = event.target.value;
        edit(key, key === 'phone' ? formatPhone(text) : text);
      }} />
    </div>;
  }

  return <ProfileLayout tab={tab} actions={tab === 'data' && <>
    {dirty && <Button iconOnly icon="refresh" label="Descartar alterações" disabled={saving} onClick={discard} />}
    <Button iconOnly type="submit" icon="save" label="Salvar alterações" title={saving ? 'Salvando…' : 'Salvar alterações'}
      variant="primary" form={formId} disabled={!dirty || saving || lookingUp} aria-busy={saving} />
  </>}>
    {tab === 'privacy' ? <div className="profile-privacy"><PrivacyNoticeContent /></div> : loadError ? <div>
      <Button type="button" variant="secondary" className="w-auto" onClick={() => { setLoadError(false); setLoadAttempt(attempt => attempt + 1); }}>Tentar novamente</Button>
    </div> : draft && record ? <>
      <form id={formId} className="profile-form" onInvalid={refuse} onSubmit={event => void save(event)} aria-busy={saving}>
        <fieldset className="user-field-group" disabled={saving}>
          <legend>Dados pessoais</legend>
          <div className="profile-section-fields">
            {personalFields.map(renderField)}
            <ReadOnlyField label="CPF" value={record.cpf ? formatCpf(record.cpf) : null} />
          </div>
        </fieldset>
        <fieldset className="user-field-group" disabled={saving}>
          <legend>Endereço</legend>
          <div className="profile-section-fields">
            <div className="profile-field">
              <label className="text-ink-secondary" htmlFor={`${scope}-postal_code`} aria-hidden="true">CEP</label>
              <div className="postal-code-field">
                <FormInput id={`${scope}-postal_code`} label="CEP" aria-label="CEP" placeholder="00000-000" autoComplete="postal-code" inputMode="numeric" maxLength={9} value={draft.postal_code} onChange={event => {
                  lookupRequest.current++;
                  edit('postal_code', formatPostalCode(event.target.value));
                  setLookingUp(false);
                }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void findPostalCode(); } }} />
                <Button iconOnly size="xs" label="Buscar CEP" icon="search" disabled={saving || lookingUp} onClick={() => void findPostalCode()} />
              </div>
            </div>
            <div className="profile-field">
              <span className="text-ink-secondary" aria-hidden="true">Cidade e UF</span>
              <SearchableSelect label="Cidade e UF" selected={draft.city_id ? { value: draft.city_id, label: draft.city_label } : undefined}
                loadOptions={loadCities} disabled={saving} onChange={city => {
                  setDraft(current => current && { ...current, city_id: city?.value ?? '', city_label: city?.value ? city.label : '' });
                }} />
            </div>
            {addressFields.map(renderField)}
          </div>
        </fieldset>
      </form>
      <fieldset className="user-field-group profile-professional">
          <legend>Vínculo profissional</legend>
          <div className="profile-work-details">
            <ReadOnlyField label="Cargo" value={record.job_position} />
            <ReadOnlyField label="Tipo de contrato" value={record.contract_type} />
            <ReadOnlyField label="E-mail corporativo" value={record.corporate_email} />
            <ReadOnlyField label="Setor" value={profile.sector.name} />
            <ReadOnlyField label="Unidade" value={profile.unit.name} />
            <ReadOnlyField label="Papel" value={profile.role.name} />
          </div>
      </fieldset>
    </> : <ProfileSkeleton />}
  </ProfileLayout>;
}
