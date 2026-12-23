import { useEffect, useRef, useState } from 'react';
import { saveSpeakerCorrections, type CallTranscript, type SpeakerRole } from './calls';

const labels: Record<SpeakerRole, string> = {
  representative: 'Temsilci',
  customer: 'Müşteri',
};

function time(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function SpeakerTranscript({ callId, transcript, canEdit, highlightedSegmentId = null, ivrSegmentIds = [], checking = false }: {
  callId: string;
  transcript: CallTranscript;
  canEdit: boolean;
  highlightedSegmentId?: string | null;
  /** Automated announcements the precheck found. They have no speaker role and are not scored. */
  ivrSegmentIds?: string[];
  /** The evaluation has not said yet which segments are announcements, so no speaker is named. */
  checking?: boolean;
}) {
  const segmentRefs = useRef<Record<string, HTMLLIElement | null>>({});
  const [saved, setSaved] = useState(transcript);
  const [draft, setDraft] = useState<Record<string, SpeakerRole>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!highlightedSegmentId) return;
    segmentRefs.current[highlightedSegmentId]?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [highlightedSegmentId]);

  function changeRole(segmentId: string, speaker: SpeakerRole, savedRole: SpeakerRole) {
    setDraft(current => {
      const next = { ...current };
      if (speaker === savedRole) delete next[segmentId];
      else next[segmentId] = speaker;
      return next;
    });
    setNotice('');
  }

  async function save() {
    if (!canEdit || saving || !Object.keys(draft).length) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const next = await saveSpeakerCorrections(callId, saved.transcriptionId, draft);
      setSaved(next);
      setDraft({});
      setNotice('Konuşmacı rolleri kaydedildi.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Roller kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  }

  if (!saved.segments.length) return <p className="transcript-text">{saved.text}</p>;

  return <>
    {checking ? <p className="in-progress"><span className="spinner" aria-hidden="true" />
      Konuşmacılar ve otomatik anonslar kontrol ediliyor…</p> : null}
    <ol className="speaker-segments">
      {saved.segments.map((segment, index) => (
        <li key={segment.segment_id} ref={element => { segmentRefs.current[segment.segment_id] = element; }}
          data-segment-id={segment.segment_id}
          className={[ivrSegmentIds.includes(segment.segment_id) && 'ivr', highlightedSegmentId === segment.segment_id && 'segment-highlight']
            .filter(Boolean).join(' ') || undefined}>
          <div className="speaker-meta">
            <span className="muted">{time(segment.start_ms)} – {time(segment.end_ms)}</span>
            {checking ? null : ivrSegmentIds.includes(segment.segment_id)
              ? <strong className="ivr-label">Telesekreter · Puan dışı</strong>
              : canEdit
              ? <select aria-label={`${index + 1}. bölümün konuşmacısı`}
                  disabled={saving} value={draft[segment.segment_id] ?? segment.speaker}
                  onChange={event => changeRole(segment.segment_id, event.target.value as SpeakerRole, segment.speaker)}>
                  <option value="representative">{labels.representative}</option>
                  <option value="customer">{labels.customer}</option>
                </select>
              : <strong>{labels[segment.speaker]}</strong>}
          </div>
          <p>{segment.text}</p>
        </li>
      ))}
    </ol>
    {canEdit && !checking ? <button type="button" className="primary"
        disabled={saving || !Object.keys(draft).length} onClick={() => void save()}>
        {saving ? 'Kaydediliyor…' : 'Rolleri kaydet'}
      </button> : null}
    {error ? <p role="alert">{error}</p> : null}
    {notice ? <p role="status">{notice}</p> : null}
  </>;
}
