import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { SuperAdminEvaluationDetail, SuperAdminEvaluationList } from './SuperAdminEvaluations';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const row = {
  call_id: '9a0e60d9-1fe0-445a-b771-674ed4e9da87',
  company_id: '0900cfeb-58f5-4065-ab76-0a24c99d3d23',
  company_name: 'Mock OTA',
  original_filename: 'kaz.wav',
  product_id: 'KAZ-SUP',
  representative_name: 'sad',
  uploaded_at: '2026-12-24T08:00:00Z',
  evaluation_phase: 'complete',
  overall_score: 82,
  call_type: 'enquiry',
};

beforeEach(() => sessionStorage.setItem('rezona-auth-token', 'token-123'));

it('lists every company upload and links to the trace', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, [row]));
  render(<SuperAdminEvaluationList />);
  expect(await screen.findByText('Mock OTA')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'kaz.wav' })).toHaveAttribute(
    'href', '#/super-admin/evaluations/9a0e60d9-1fe0-445a-b771-674ed4e9da87',
  );
});

it('shows the prompt, tool call and model response of the selected agent', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, {
    ...row,
    correlation_id: 'corr-1',
    evaluation_error: null,
    agents: [],
    tool_calls: [],
    trace_recorded: true,
    agent_traces: [{
      agent: 'precheck',
      system_prompt: 'You are precheck.',
      user_prompt: 'S1 temsilci: fiyat 36000',
      response: '{"call_type":"enquiry"}',
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      tool_calls: [{
        tool: 'get_product',
        caller: 'precheck',
        args: { product_id: 'KAZ-SUP' },
        ok: true,
        data: { payment: { card_total: 35000 } },
      }],
      conversation: [],
    }],
  }));
  const user = userEvent.setup();
  render(<SuperAdminEvaluationDetail callId={row.call_id} />);
  expect(await screen.findByText('You are precheck.')).toBeInTheDocument();
  expect(screen.getByText('S1 temsilci: fiyat 36000')).toBeInTheDocument();
  expect(screen.getByText('{"call_type":"enquiry"}')).toBeInTheDocument();
  await user.click(screen.getByText('get_product'));
  expect(screen.getByText(/35000/)).toBeInTheDocument();
});
