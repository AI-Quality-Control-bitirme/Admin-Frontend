import type { CallTranscript, SpeakerRole, TranscriptSegment } from './calls';
import fixture from './fixtures/scrum-83-draft-evaluation.json';

export type CriterionEvaluation = {
  criterion_id: string;
  criterion_name?: string;
  score: number | null;
  /** Missing on drafts from before the weights: they count as 1. */
  weight?: number;
  reason: string;
  evidence_segment_ids: string[];
  issues?: string[];
  /** Only the customer's own mistake would lower the score, so it is not counted. `reason` explains it. */
  customer_error_only?: boolean;
};

/** A mistake of the customer. It explains the call and never lowers the score. */
export type CustomerError = { description: string; evidence_segment_ids: string[] };

export type AgentEvaluation = {
  agent: string;
  criteria: CriterionEvaluation[];
  rubric_version: string;
  prompt_version: string;
  provider: string;
  model: string;
  input_tokens?: number;
  output_tokens?: number;
};

/** Draft scorecard bundle aligned with AIP `AgentResult` (SCRUM-60) plus transcript for evidence UX. */
export type DraftScorecard = {
  version?: string;
  published?: boolean;
  call_id: string;
  call_type: string | null;
  overall_score: number | null;
  review_required: boolean;
  /** Empty on drafts from before SCRUM-98. */
  customer_errors: CustomerError[];
  agents: AgentEvaluation[];
  transcript: CallTranscript;
};

type FixtureSegment = {
  segment_id: string;
  start_ms: number;
  end_ms: number;
  text: string;
  speaker: SpeakerRole;
};

type FixtureTranscript = {
  transcription_id: string;
  transcript_text: string;
  language: string | null;
  created_at: string;
  segments: FixtureSegment[];
};

type FixturePayload = {
  version?: string;
  published?: boolean;
  call_id: string;
  call_type?: string;
  overall_score?: number | null;
  review_required?: boolean;
  customer_errors?: CustomerError[];
  agents: AgentEvaluation[];
  transcript: FixtureTranscript;
};

function toTranscript(body: FixtureTranscript): CallTranscript {
  return {
    transcriptionId: body.transcription_id,
    text: body.transcript_text,
    language: body.language,
    createdAt: body.created_at,
    segments: body.segments as TranscriptSegment[],
  };
}

function fromFixture(raw: FixturePayload, callId?: string): DraftScorecard {
  return {
    version: raw.version,
    published: raw.published,
    call_id: callId ?? raw.call_id,
    call_type: raw.call_type ?? null,
    overall_score: raw.overall_score ?? null,
    review_required: Boolean(raw.review_required),
    customer_errors: raw.customer_errors ?? [],
    agents: raw.agents,
    transcript: toTranscript(raw.transcript),
  };
}

const configuredSource = (import.meta.env.VITE_SCORECARD_SOURCE ?? 'mock').toLowerCase();

/** Only the standalone development preview may use the fixture. */
async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const { apiBaseUrl, authToken } = await import('./auth');
  const token = authToken();
  if (!token) throw new Error('Oturum gerekli.');
  return fetch(`${apiBaseUrl()}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...init.headers },
  });
}

export async function loadDraftScorecard(callId?: string, signal?: AbortSignal): Promise<DraftScorecard> {
  if (callId || configuredSource === 'api') {
    if (!callId) throw new Error('Çağrı kimliği gerekli.');
    const response = await apiFetch(`/calls/${encodeURIComponent(callId)}/evaluation/draft`, { signal });
    if (!response.ok) throw new Error('Taslak skor kartı alınamadı.');
    const body = (await response.json()) as FixturePayload;
    return fromFixture(body, callId);
  }
  void signal;
  return fromFixture(fixture as FixturePayload, callId);
}

export async function saveDraftScorecard(callId: string, data: DraftScorecard): Promise<DraftScorecard> {
  const response = await apiFetch(`/calls/${encodeURIComponent(callId)}/evaluation/draft`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      agents: data.agents.map(agent => ({
        agent: agent.agent,
        criteria: agent.criteria.map(row => ({
          criterion_id: row.criterion_id,
          score: row.score,
          reason: row.reason,
        })),
      })),
    }),
  });
  if (!response.ok) throw new Error('Skor kartı kaydedilemedi.');
  return fromFixture((await response.json()) as FixturePayload, callId);
}

export const mockFixturePath = 'src/fixtures/scrum-83-draft-evaluation.json';

export const agentTitles: Record<string, string> = {
  communication: 'İletişim',
  product_knowledge: 'Ürün ve fiyat',
  sales: 'Satış',
  procedure: 'Prosedür',
  problem_resolution: 'Çözüm',
};
