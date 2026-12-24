import { useState } from 'react';
import { callTypeLabels, callTypes, reviewReasonText, type ReviewReason } from './evaluation';

/** `reasons` is null on cards from before the reasons were stored. */
export function ReviewReasonList({ reasons }: { reasons: ReviewReason[] | null }) {
  const texts = new Set(reasons?.length ? reasons.map(reviewReasonText) : [reviewReasonText()]);
  return <ul className="review-reasons">{[...texts].map(text => <li key={text}>{text}</li>)}</ul>;
}

/** The AI found no call type, so nothing was scored. `onEvaluate` is missing for a person who may not edit. */
export function MissingCallType({ disabled, onEvaluate }: {
  disabled: boolean; onEvaluate?: (callType: string) => void;
}) {
  const [callType, setCallType] = useState('');
  return <section aria-labelledby="missing-call-type">
    <h2 id="missing-call-type">Çağrı türü bulunamadı, puan verilmedi</h2>
    <p className="muted">Bu çağrı yayınlanamaz ve ortalamaya girmez. Yanlış numara gibi bir çağrıysa böyle bırakın.</p>
    {onEvaluate ? <div className="call-type-choice">
      <label>Çağrı türü
        <select value={callType} disabled={disabled} onChange={event => setCallType(event.target.value)}>
          <option value="">Seçin</option>
          {callTypes.map(key => <option key={key} value={key}>{callTypeLabels[key]}</option>)}
        </select>
      </label>
      <button type="button" className="primary" disabled={!callType || disabled}
        onClick={() => onEvaluate(callType)}>Bu türle değerlendir</button>
    </div> : null}
  </section>;
}
