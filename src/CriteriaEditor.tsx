import { Icon } from './Icon';

export type Criterion = {
  criterion_id: string;
  name: string;
  definition: string;
  example_fail: string;
  weight: number;
  mandatory: boolean;
};

/** A criterion as the company sees it; `shared` holds the super admin's values. */
export type CompanyCriterion = Criterion & { shared: Criterion | null };

/** A new criterion has no ID: the backend gives it one. */
export type CriterionInput = Omit<Criterion, 'criterion_id'> & { criterion_id?: string };

/** The weight stays text while it is typed, so "2." and an empty field are possible. */
export type CriterionDraft = Omit<Criterion, 'criterion_id' | 'weight'> & {
  key: string;
  criterion_id?: string;
  weight: string;
  shared: Criterion | null;
};

let newCriteria = 0;

export function toDraft(criterion: Criterion | CompanyCriterion): CriterionDraft {
  return {
    key: criterion.criterion_id,
    criterion_id: criterion.criterion_id,
    name: criterion.name,
    definition: criterion.definition,
    example_fail: criterion.example_fail,
    weight: String(criterion.weight),
    mandatory: criterion.mandatory,
    shared: 'shared' in criterion ? criterion.shared : null,
  };
}

function emptyDraft(): CriterionDraft {
  newCriteria += 1;
  return { key: `new-${newCriteria}`, name: '', definition: '', example_fail: '', weight: '1', mandatory: false, shared: null };
}

export function toInput(draft: CriterionDraft): CriterionInput {
  return {
    ...(draft.criterion_id ? { criterion_id: draft.criterion_id } : {}),
    name: draft.name.trim(),
    definition: draft.definition.trim(),
    example_fail: draft.example_fail.trim(),
    weight: Number(draft.weight),
    mandatory: draft.mandatory,
  };
}

/** The first problem in the list, or an empty text. */
export function criteriaError(drafts: CriterionDraft[]): string {
  for (const draft of drafts) {
    const item = toInput(draft);
    const label = item.name || 'Yeni kriter';
    if (!item.name || !item.definition || !item.example_fail) return `${label}: ad, tanım ve başarısız örneği gerekli.`;
    if (!(item.weight > 0 && item.weight <= 100)) return `${label}: ağırlık 0’dan büyük, en fazla 100 olmalı.`;
  }
  return '';
}

function differs(draft: CriterionDraft): boolean {
  const { shared } = draft;
  if (!shared) return true;
  const item = toInput(draft);
  return item.name !== shared.name || item.definition !== shared.definition || item.example_fail !== shared.example_fail
    || item.weight !== shared.weight || item.mandatory !== shared.mandatory;
}

export function CriteriaEditor({ drafts, onChange, company = false }: {
  drafts: CriterionDraft[];
  onChange: (drafts: CriterionDraft[]) => void;
  company?: boolean;
}) {
  const update = (key: string, patch: Partial<CriterionDraft>) =>
    onChange(drafts.map(item => item.key === key ? { ...item, ...patch } : item));

  return <>
    <p className="hint">Ağırlık, kriterin genel puandaki payını belirler: ağırlığı 2 olan kriter, 1 olanın iki katı etkiler.</p>
    <div className="criterion-stack">{drafts.map(draft => <div className="criterion-card criterion-form" key={draft.key}
      role="group" aria-label={draft.name.trim() || 'Yeni kriter'}>
      <div className="criterion-card-top">
        <span className="muted criterion-id">{draft.criterion_id ?? 'Yeni'}</span>
        <span className="criterion-actions">
          {company && differs(draft) ? <span className="own-badge">Şirkete özel</span> : null}
          {company && draft.shared && differs(draft) ? <button type="button" className="secondary compact-button"
            onClick={() => update(draft.key, { ...toDraft(draft.shared!), shared: draft.shared })}>Ortak değere dön</button> : null}
          <button type="button" className="icon-button" aria-label="Kriteri kaldır" title="Kriteri kaldır"
            onClick={() => onChange(drafts.filter(item => item.key !== draft.key))}><Icon name="close" /></button>
        </span>
      </div>
      <div className="criterion-main">
        <label>Kriter adı
          <input value={draft.name} maxLength={120} onChange={event => update(draft.key, { name: event.target.value })} />
        </label>
        <label>Ağırlık
          <input type="number" min="0" max="100" step="any" value={draft.weight}
            onChange={event => update(draft.key, { weight: event.target.value })} />
        </label>
      </div>
      <label>Tanım
        <textarea rows={2} maxLength={1000} value={draft.definition}
          onChange={event => update(draft.key, { definition: event.target.value })} />
      </label>
      <label>Başarısız örneği
        <textarea rows={2} maxLength={500} value={draft.example_fail}
          onChange={event => update(draft.key, { example_fail: event.target.value })} />
      </label>
      <label className="check-label">
        <input type="checkbox" checked={draft.mandatory} onChange={event => update(draft.key, { mandatory: event.target.checked })} />
        Zorunlu kriter
      </label>
    </div>)}</div>
    <button type="button" className="secondary criterion-add" onClick={() => onChange([...drafts, emptyDraft()])}>
      <Icon name="plus" />Kriter ekle
    </button>
  </>;
}
