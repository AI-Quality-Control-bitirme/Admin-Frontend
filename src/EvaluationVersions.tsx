import { displayScore, type EvaluationVersion } from './evaluation';

const dates = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** The evaluations of one call. Choosing one opens it; it does not make it the current one. */
export function EvaluationVersions({ versions, shown, disabled, onOpen }: {
  versions: EvaluationVersion[]; shown: number | undefined; disabled: boolean; onOpen: (number: number) => void;
}) {
  if (versions.length < 2) return null;
  return <div className="version-bar" role="group" aria-label="Versiyonlar">
    {versions.map(version => <button key={version.number} type="button" className="version-chip"
      aria-pressed={version.number === shown} disabled={disabled} title={dates.format(new Date(version.created_at))}
      onClick={() => { if (version.number !== shown) onOpen(version.number); }}>
      <strong>V{version.number} · {displayScore(version.score)}</strong>
      {version.current ? <span className="score-flag score-flag-ok">Güncel</span> : null}
      {version.edited ? <span className="score-flag">Düzenlendi</span> : null}
      {version.published ? <span className="score-flag score-flag-warn">Yayında</span> : null}
    </button>)}
  </div>;
}

export function OldVersionBar({ version, disabled, canUse, onBack, onUse }: {
  version: number; disabled: boolean; canUse: boolean; onBack: () => void; onUse: () => void;
}) {
  return <section className="panel old-version" role="status">
    <p><strong>V{version} açık, salt okunur.</strong> Puanlar ve transkript bu versiyondan.</p>
    <div className="score-desk-actions">
      <button type="button" className="secondary" disabled={disabled} onClick={onBack}>Güncele dön</button>
      {canUse ? <button type="button" className="primary" disabled={disabled} onClick={onUse}>Bu versiyonu kullan</button> : null}
    </div>
  </section>;
}
