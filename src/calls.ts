import { apiFetch } from './api';
import { ApiError } from './errors';

export type CallStage = 'uploaded' | 'transcribing' | 'transcribed' | 'evaluating' | 'evaluation_complete' | 'failed';

export type CallStatus = {
  callId: string;
  correlationId: string;
  fileName: string;
  representativeName?: string | null;
  productId?: string | null;
  /** YYYY-MM-DD, or missing when nobody gave it. */
  callDate?: string | null;
  stage: CallStage;
  isTerminal: boolean;
  errorMessage: string | null;
  /** The AI provider refuses more requests for now, so the evaluation takes longer. */
  waitingForLlmLimit?: boolean;
  uploadedAt: string;
  updatedAt: string | null;
};

export type EvaluationPhase = 'none' | 'evaluating' | 'complete' | 'failed';

export type CallListItem = {
  representativeId?: string | null;
  callId: string;
  correlationId: string;
  fileName: string;
  representativeName?: string | null;
  productId?: string | null;
  uploadedAt: string;
  evaluationPhase: EvaluationPhase;
  overallScore: number | null;
  /** What the representative sees, or null while the card is not published. */
  publishedScore: number | null;
  callType: string | null;
  /** The AI is not sure of the result: the score counts only once the card is published. */
  reviewRequired: boolean;
  scorecardReady: boolean;
  errorMessage: string | null;
};

export type CallTranscript = {
  transcriptionId: string;
  text: string;
  language: string | null;
  createdAt: string;
  segments: TranscriptSegment[];
};

export type SpeakerRole = 'representative' | 'customer';

export type TranscriptSegment = {
  segment_id: string;
  start_ms: number;
  end_ms: number;
  text: string;
  speaker: SpeakerRole;
  /** Raw STT text, used to undo spelling fixes and later edits. */
  original_text?: string;
};

export type TranscriptResult =
  | { state: 'ready'; transcript: CallTranscript }
  | { state: 'unavailable'; stage: CallStage; errorMessage: string | null };

export type CallMetadata = {
  representativeId: string;
  productId: string;
  /** YYYY-MM-DD, or empty when it is not known. */
  callDate: string;
};

export const productIdPattern = /^[A-Z0-9]+(-[A-Z0-9]+)*$/;

type ApiCallStatus = {
  call_id: string;
  correlation_id: string;
  original_filename: string;
  representative_name?: string | null;
  product_id?: string | null;
  call_date?: string | null;
  stage: CallStage;
  is_terminal: boolean;
  error_message: string | null;
  waiting_for_llm_limit?: boolean;
  uploaded_at: string;
  updated_at: string | null;
};

type ApiCallListItem = {
  representative_id?: string | null;
  call_id: string;
  correlation_id: string;
  original_filename: string;
  representative_name?: string | null;
  product_id?: string | null;
  uploaded_at: string;
  evaluation_phase: EvaluationPhase;
  overall_score: number | null;
  published_score?: number | null;
  call_type: string | null;
  review_required?: boolean;
  scorecard_ready: boolean;
  error_message: string | null;
};

type ApiTranscript = {
  transcription_id: string;
  transcript_text: string;
  language: string | null;
  created_at: string;
  segments?: TranscriptSegment[];
};

export const stageOrder: readonly CallStage[] = [
  'uploaded', 'transcribing', 'transcribed', 'evaluating', 'evaluation_complete',
];

export const stageLabels: Record<CallStage, string> = {
  uploaded: 'Yüklendi',
  transcribing: 'Transkript işleniyor',
  transcribed: 'Transkript hazır',
  evaluating: 'Değerlendiriliyor',
  evaluation_complete: 'İncelemeye hazır',
  failed: 'Başarısız',
};

export const leavePageMessage = 'Birkaç dakika sürebilir. Bu sayfadan ayrılabilirsiniz, işlem arkada sürer.';

export const llmWaitMessage = 'Gemini istek sınırı doldu, bekleniyor…';

export const evaluationPhaseLabels: Record<EvaluationPhase, string> = {
  none: 'İşleniyor',
  evaluating: 'Değerlendiriliyor',
  complete: 'Değerlendirme tamamlandı',
  failed: 'Başarısız',
};

const configuredMb = Number(import.meta.env.VITE_MAX_UPLOAD_MB);
export const maxUploadMb = Number.isFinite(configuredMb) && configuredMb > 0 ? configuredMb : 25;

const configuredPoll = Number(import.meta.env.VITE_STATUS_POLL_MS);
export const statusPollMs = Number.isFinite(configuredPoll) && configuredPoll > 0 ? configuredPoll : 3000;

const audioTypes = new Map([
  ['mp3', new Set(['audio/mpeg', 'audio/mp3', 'audio/mpeg3', 'audio/x-mpeg-3'])],
  ['wav', new Set(['audio/wav', 'audio/wave', 'audio/x-wav', 'audio/vnd.wave', 'audio/x-pn-wav'])],
]);
const unsupportedAudioMessage = 'Yalnızca MP3 ve WAV biçimindeki ses kayıtları yüklenebilir.';

/** Mirrors the STT Service rules (SCRUM-55) so invalid files never reach the API. */
export function validateAudioFile(file: File | null | undefined): string | null {
  if (!file) return 'Bir ses kaydı seçin.';
  const suffix = file.name.toLowerCase().match(/.\.(mp3|wav)$/)?.[1];
  const acceptedTypes = suffix ? audioTypes.get(suffix) : undefined;
  const contentType = file.type.toLowerCase();
  if (!acceptedTypes || (contentType && contentType !== 'application/octet-stream' && !acceptedTypes.has(contentType))) {
    return unsupportedAudioMessage;
  }
  if (file.size === 0) return 'Seçilen dosya boş.';
  if (file.size > maxUploadMb * 1024 * 1024) {
    return `Dosya ${maxUploadMb} MB sınırını aşıyor.`;
  }
  return null;
}

function toStatus(body: ApiCallStatus): CallStatus {
  return {
    callId: body.call_id,
    correlationId: body.correlation_id,
    fileName: body.original_filename,
    representativeName: body.representative_name,
    productId: body.product_id,
    callDate: body.call_date,
    stage: body.stage,
    isTerminal: body.is_terminal,
    errorMessage: body.error_message,
    waitingForLlmLimit: body.waiting_for_llm_limit === true,
    uploadedAt: body.uploaded_at,
    updatedAt: body.updated_at,
  };
}

export async function uploadCall(file: File, metadata: CallMetadata): Promise<CallStatus> {
  const form = new FormData();
  form.append('representative_id', metadata.representativeId);
  if (metadata.callDate) form.append('call_date', metadata.callDate);
  form.append('product_id', metadata.productId.trim().toUpperCase());
  form.append('audio', file, file.name);
  return toStatus(await apiFetch<ApiCallStatus>('/calls', { method: 'POST', body: form }, {
    413: `Dosya ${maxUploadMb} MB sınırını aşıyor.`,
    415: unsupportedAudioMessage,
  }));
}

export async function fetchCallStatus(callId: string, signal?: AbortSignal): Promise<CallStatus> {
  return toStatus(await apiFetch<ApiCallStatus>(`/calls/${encodeURIComponent(callId)}`, { signal }));
}

function toListItem(body: ApiCallListItem): CallListItem {
  return {
    representativeId: body.representative_id,
    callId: body.call_id,
    correlationId: body.correlation_id,
    fileName: body.original_filename,
    representativeName: body.representative_name,
    productId: body.product_id,
    uploadedAt: body.uploaded_at,
    evaluationPhase: body.evaluation_phase,
    overallScore: body.overall_score,
    publishedScore: body.published_score ?? null,
    callType: body.call_type,
    reviewRequired: Boolean(body.review_required),
    scorecardReady: body.evaluation_phase === 'complete' && body.scorecard_ready,
    errorMessage: body.error_message,
  };
}

export async function fetchCallList(signal?: AbortSignal): Promise<CallListItem[]> {
  return (await apiFetch<ApiCallListItem[]>('/calls', { signal })).map(toListItem);
}

export async function fetchTranscript(callId: string, signal?: AbortSignal): Promise<TranscriptResult> {
  try {
    const body = await apiFetch<ApiTranscript>(`/calls/${encodeURIComponent(callId)}/transcript`, { signal });
    return { state: 'ready', transcript: toTranscript(body) };
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 409)) throw error;
    const detail = error.detail as { stage?: CallStage; error_message?: string | null } | undefined;
    return { state: 'unavailable', stage: detail?.stage ?? 'transcribing', errorMessage: detail?.error_message ?? null };
  }
}

function toTranscript(body: ApiTranscript): CallTranscript {
  return {
    transcriptionId: body.transcription_id,
    text: body.transcript_text,
    language: body.language,
    createdAt: body.created_at,
    segments: body.segments ?? [],
  };
}

export async function saveTranscriptEdits(
  callId: string,
  transcriptionId: string,
  segments: Array<{ segment_id: string; speaker: SpeakerRole; text: string }>,
  versionNumber?: number,
): Promise<CallTranscript> {
  return toTranscript(await apiFetch<ApiTranscript>(`/calls/${encodeURIComponent(callId)}/transcript`, {
    method: 'PATCH',
    body: JSON.stringify({ transcription_id: transcriptionId, segments, version_number: versionNumber }),
  }, { 409: 'Kaydedilmedi: bu skor kartı siz açtıktan sonra değişti. Sayfayı yenileyin.' }));
}

/** `callType`: the type a person selected because the AI found none. */
export async function rerunEvaluation(callId: string, callType?: string): Promise<CallStatus> {
  return toStatus(await apiFetch<ApiCallStatus>(`/calls/${encodeURIComponent(callId)}/evaluation/rerun`, {
    method: 'POST', ...(callType ? { body: JSON.stringify({ call_type: callType }) } : {}),
  }));
}

export async function saveSpeakerCorrections(
  callId: string,
  transcriptionId: string,
  corrections: Record<string, SpeakerRole>,
): Promise<CallTranscript> {
  return toTranscript(await apiFetch<ApiTranscript>(`/calls/${encodeURIComponent(callId)}/transcript/speakers`, {
    method: 'PATCH',
    body: JSON.stringify({ transcription_id: transcriptionId, corrections }),
  }));
}

/** Errors worth retrying while polling: network failures and upstream outages. */
export function isTransient(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.status >= 500);
}

const recentKey = 'rezona-recent-calls';

export type RecentCall = { callId: string; correlationId: string; fileName: string; representativeName?: string | null; uploadedAt: string };

export function recentCalls(): RecentCall[] {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(recentKey) ?? '[]') as unknown;
    return Array.isArray(parsed) ? (parsed as RecentCall[]).filter(item => typeof item?.callId === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberCall(status: CallStatus): RecentCall[] {
  const entry: RecentCall = {
    callId: status.callId,
    correlationId: status.correlationId,
    fileName: status.fileName,
    representativeName: status.representativeName,
    uploadedAt: status.uploadedAt,
  };
  const next = [entry, ...recentCalls().filter(item => item.callId !== entry.callId)].slice(0, 10);
  try {
    sessionStorage.setItem(recentKey, JSON.stringify(next));
  } catch {
    // The list is a convenience; the upload itself already succeeded.
  }
  return next;
}

export function forgetRecentCalls(): void {
  try {
    sessionStorage.removeItem(recentKey);
  } catch {
    // Nothing to clear.
  }
}
