import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { SharedAgentsPage } from './SharedAgents';

const criterion = { criterion_id: 'COM1', name: 'Karşılama', definition: 'Selam verir', example_fail: 'Vermez', weight: 1, mandatory: true };
const agents = [
  { key: 'communication', title: 'İletişim', prompt: 'ESKİ', criteria: [criterion], requires_company_data: false, is_ready: true, updated_at: null },
  { key: 'sales', title: 'Satış', prompt: '', criteria: [], requires_company_data: false, is_ready: false, updated_at: null },
];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

function api(putStatus = 200) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (init?.method === 'PUT') {
      const key = String(input).split('/').pop();
      return putStatus === 200
        ? json(200, { ...agents.find(item => item.key === key), ...JSON.parse(String(init.body)) })
        : json(putStatus, { detail: 'refused' });
    }
    return json(200, agents);
  });
}

beforeEach(() => sessionStorage.setItem('rezona-auth-token', 'token-123'));

it('edits the prompt and the rubric of a shared agent', async () => {
  const fetch = api();
  const user = userEvent.setup();
  render(<SharedAgentsPage />);

  await user.click(await screen.findByRole('button', { name: /İletişim/ }));
  const prompt = screen.getByLabelText('Prompt');
  await user.clear(prompt);
  await user.type(prompt, 'YENİ');
  const weight = within(screen.getByRole('group', { name: 'Karşılama' })).getByLabelText('Ağırlık');
  await user.clear(weight);
  await user.type(weight, '2');
  expect(screen.queryByText('Şirkete özel')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Kaydet' }));

  expect(await screen.findByText(/kaydedildi/)).toBeInTheDocument();
  const [url, init] = fetch.mock.calls.find(([, options]) => options?.method === 'PUT')!;
  expect(url).toBe('http://admin.test/evaluation/agents/communication');
  expect(JSON.parse(String(init?.body))).toEqual({ prompt: 'YENİ', criteria: [{ ...criterion, weight: 2 }], is_ready: true });
});

it('does not mark an agent ready without a prompt and a criterion', async () => {
  const fetch = api();
  const user = userEvent.setup();
  render(<SharedAgentsPage />);

  await user.click(await screen.findByRole('button', { name: /Satış/ }));
  await user.click(screen.getByRole('button', { name: 'Kaydet' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Prompt boş olamaz.');

  await user.type(screen.getByLabelText('Prompt'), 'Satış');
  await user.click(screen.getByRole('checkbox', { name: 'Şirketler kullanabilir' }));
  await user.click(screen.getByRole('button', { name: 'Kaydet' }));
  expect(screen.getByRole('alert')).toHaveTextContent('En az bir kriter gerekli.');
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('keeps the edited text when saving fails', async () => {
  api(422);
  const user = userEvent.setup();
  render(<SharedAgentsPage />);

  await user.click(await screen.findByRole('button', { name: /İletişim/ }));
  await user.type(screen.getByLabelText('Prompt'), ' EK');
  await user.click(screen.getByRole('button', { name: 'Kaydet' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Girilen bilgiler geçersiz.');
  expect(screen.getByLabelText('Prompt')).toHaveValue('ESKİ EK');
});
