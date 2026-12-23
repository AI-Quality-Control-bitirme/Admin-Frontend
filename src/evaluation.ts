import { protectedFetch as apiFetch } from './auth';
import type { CallTranscript, SpeakerRole, TranscriptSegment } from './calls';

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
  /** OTA lookups this criterion was scored against. */
  tools_used?: ToolCallLog[];
};

/** A likely STT spelling fix applied before scoring. */
export type TranscriptCorrection = {
  segment_id: string;
  original: string;
  text: string;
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

/** One OTA lookup AIP made while scoring the call. */
export type ToolCallLog = {
  audit_id?: string;
  evaluation_id?: string;
  correlation_id?: string;
  caller: string;
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  data?: Record<string, unknown> | null;
  error?: string | null;
  error_code?: string | null;
  duration_ms: number;
};

/** Draft scorecard bundle aligned with AIP `AgentResult` (SCRUM-60) plus transcript for evidence UX. */
export type EvaluationVersion = {
  number: number;
  score: number | null;
  created_at: string;
  /** Somebody changed what the AI gave. */
  edited: boolean;
  current: boolean;
  published: boolean;
};

export type DraftScorecard = {
  version?: string;
  published?: boolean;
  /** Which evaluation of the call this is, from 1. */
  version_number?: number;
  published_version?: number | null;
  /** What the representative sees now. */
  published_score?: number | null;
  /** This draft differs from the published card. */
  unpublished_changes?: boolean;
  call_id: string;
  ivr_segment_ids?: string[];
  call_type: string | null;
  overall_score: number | null;
  review_required: boolean;
  /** Agents that gave no answer. The score was computed without them. */
  failed_agents: string[];
  /** Empty on drafts from before SCRUM-98. */
  customer_errors: CustomerError[];
  /** Empty on drafts evaluated before tool logs were stored. */
  tool_calls: ToolCallLog[];
  /** Empty when precheck left the STT text unchanged. */
  transcript_corrections: TranscriptCorrection[];
  agents: AgentEvaluation[];
  transcript: CallTranscript;
};

type ApiSegment = {
  segment_id: string;
  start_ms: number;
  end_ms: number;
  text: string;
  speaker: SpeakerRole;
  original_text?: string;
};

type ApiTranscript = {
  transcription_id: string;
  transcript_text: string;
  language: string | null;
  created_at: string;
  segments: ApiSegment[];
};

type ApiPayload = {
  ivr_segment_ids?: string[];
  version?: string;
  published?: boolean;
  version_number?: number | null;
  published_version?: number | null;
  published_score?: number | null;
  unpublished_changes?: boolean;
  call_id: string;
  call_type?: string;
  overall_score?: number | null;
  review_required?: boolean;
  failed_agents?: string[];
  customer_errors?: CustomerError[];
  tool_calls?: ToolCallLog[];
  transcript_corrections?: TranscriptCorrection[];
  agents: AgentEvaluation[];
  transcript: ApiTranscript;
};

function toTranscript(body: ApiTranscript): CallTranscript {
  return {
    transcriptionId: body.transcription_id,
    text: body.transcript_text,
    language: body.language,
    createdAt: body.created_at,
    segments: body.segments as TranscriptSegment[],
  };
}

function fromApi(raw: ApiPayload, callId: string): DraftScorecard {
  if (raw?.call_id !== callId || !Array.isArray(raw.agents) ||
      !raw.agents.some(agent => agent?.criteria?.length) || !Array.isArray(raw.transcript?.segments)) {
    throw new Error('Bu çağrı için kullanılabilir skor kartı yok.');
  }
  return {
    version: raw.version,
    published: raw.published,
    version_number: raw.version_number ?? undefined,
    published_version: raw.published_version,
    published_score: raw.published_score,
    unpublished_changes: raw.unpublished_changes,
    call_id: raw.call_id,
    call_type: raw.call_type ?? null,
    overall_score: raw.overall_score ?? null,
    review_required: Boolean(raw.review_required),
    failed_agents: raw.failed_agents ?? [],
    customer_errors: raw.customer_errors ?? [],
    ivr_segment_ids: raw.ivr_segment_ids ?? [],
    tool_calls: raw.tool_calls ?? [],
    transcript_corrections: raw.transcript_corrections ?? [],
    agents: raw.agents,
    transcript: toTranscript(raw.transcript),
  };
}

export async function loadDraftScorecard(callId?: string, signal?: AbortSignal): Promise<DraftScorecard> {
  if (!callId) throw new Error('Çağrı kimliği gerekli.');
  const response = await apiFetch(`/calls/${encodeURIComponent(callId)}/evaluation/draft`, { signal });
  if (!response.ok) throw new Error('Taslak skor kartı alınamadı.');
  return fromApi(await response.json(), callId);
}

const versionsPath = (callId: string) => `/calls/${encodeURIComponent(callId)}/evaluation/versions`;

export async function loadVersions(callId: string, signal?: AbortSignal): Promise<EvaluationVersion[]> {
  const response = await apiFetch(versionsPath(callId), { signal });
  if (!response.ok) throw new Error('Versiyonlar alınamadı.');
  return response.json();
}

export async function loadVersion(callId: string, number: number): Promise<DraftScorecard> {
  const response = await apiFetch(`${versionsPath(callId)}/${number}`);
  if (!response.ok) throw new Error('Versiyon açılamadı.');
  return fromApi(await response.json(), callId);
}

export async function makeVersionCurrent(callId: string, number: number): Promise<DraftScorecard> {
  const response = await apiFetch(`${versionsPath(callId)}/${number}/use`, { method: 'POST' });
  if (response.status === 409) throw new Error('Değerlendirme sürerken versiyon değiştirilemez.');
  if (!response.ok) throw new Error('Versiyon değiştirilemedi.');
  return fromApi(await response.json(), callId);
}

export async function saveDraftScorecard(callId: string, data: DraftScorecard): Promise<DraftScorecard> {
  const response = await apiFetch(`/calls/${encodeURIComponent(callId)}/evaluation/draft`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      version_number: data.version_number,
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
  return fromApi((await response.json()) as ApiPayload, callId);
}


export const agentTitles: Record<string, string> = {
  communication: 'İletişim',
  product_knowledge: 'Ürün ve fiyat',
  sales: 'Satış',
  procedure: 'Prosedür',
  problem_resolution: 'Çözüm',
};

export const callTypeLabels: Record<string, string> = {
  enquiry: 'Bilgi alma',
  booking: 'Rezervasyon',
  date_change: 'Tarih değişikliği',
  cancellation: 'İptal',
  complaint: 'Şikâyet',
  sales: 'Satış',
};

export function callTypeLabel(value: string | null | undefined): string {
  if (!value) return 'Tür bekleniyor';
  return callTypeLabels[value] ?? value;
}

export function scoreTone(score: number | null): 'high' | 'mid' | 'low' | 'empty' {
  if (score === null) return 'empty';
  if (score >= 85) return 'high';
  if (score >= 60) return 'mid';
  return 'low';
}

export function weightedScore(rows: { score: number | null; weight?: number }[]): number | null {
  let points = 0;
  let weights = 0;
  for (const { score, weight = 1 } of rows) {
    if (score === null) continue;
    points += weight * score;
    weights += weight;
  }
  return weights ? Math.round((100 * points) / (weights * 5)) : null;
}

export function readableEvaluationError(message: string | null | undefined): string | null {
  if (!message) return null;
  try {
    const parsed = JSON.parse(message) as { detail?: unknown };
    if (parsed.detail === 'the company has no active agent') {
      return 'Şirkette aktif değerlendirme ajanı yok.';
    }
    if (typeof parsed.detail === 'string' && parsed.detail.trim()) return parsed.detail;
  } catch {
    /* The API sometimes stores a plain sentence. */
  }
  return message;
}

export function productFromTools(toolCalls: ToolCallLog[]): string | null {
  for (const item of toolCalls) {
    const value = item.args.product_id ?? item.data?.product_id;
    if (typeof value === 'string' && value.trim()) return value;
  }
  return null;
}

export function hotelFromTools(toolCalls: ToolCallLog[]): string | null {
  for (const item of toolCalls) {
    const value = item.data?.hotel_name;
    if (typeof value === 'string' && value.trim()) return value;
  }
  return null;
}

export const criterionTitles: Record<string, string> = {
  COM1: 'Karşılama',
  COM2: 'Nezaket ve anlaşılırlık',
  COM3: 'Kapanış',
  PK1: 'Fiyat ve müsaitlik',
  PK2: 'Tarife koşulları',
  SAL1: 'Alternatif teklif',
  SAL2: 'Uygun ek satış',
  PRC1: 'Doğrulama ve bilgi alma',
  PRC2: 'Zorunlu bildirimler',
  PRC3: 'Özet ve onay',
  RES1: 'Talebin çözülmesi',
  RES2: 'Sonraki adım',
};

export function criterionTitle(row: { criterion_id: string; criterion_name?: string }): string {
  return criterionTitles[row.criterion_id] ?? row.criterion_name ?? row.criterion_id;
}

export function displayScore(score: number | null): string {
  return score === null ? '—' : String(Math.round(score));
}

const criterionTools: Record<string, string[]> = {
  COM1: ['get_hotel', 'get_product'],
  PK1: ['get_product', 'get_availability'],
  PK2: ['get_product', 'get_hotel'],
  PRC1: ['get_procedure'],
  PRC2: ['get_procedure'],
  PRC3: ['get_procedure'],
  SAL1: ['get_product', 'get_availability'],
  SAL2: ['get_product', 'get_availability'],
  RES1: ['get_procedure'],
  RES2: ['get_procedure'],
};

export function toolsForCriterion(
  criterion: CriterionEvaluation,
  toolCalls: ToolCallLog[],
): ToolCallLog[] {
  const wanted = criterionTools[criterion.criterion_id];
  if (!wanted) return [];
  const source = criterion.tools_used?.length ? criterion.tools_used : toolCalls;
  return source.filter(item => wanted.includes(item.tool));
}
