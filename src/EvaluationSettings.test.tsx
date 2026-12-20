import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EvaluationSettings } from './EvaluationSettings';

const catalog = {
  agents: [
    { key: 'communication', title: 'İletişim' },
    { key: 'sales', title: 'Satış' },
  ],
  tools: [],
};
const saved = {
  agents: [{ agent: 'communication', rules: ['nazik ol'], tools: [] }],
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('EvaluationSettings', () => {
  beforeEach(() => {
    sessionStorage.setItem('rezona-auth-token', 'token-123');
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
        this.open = true;
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
        this.open = false;
      };
    }
  });

  it('lists used agents and adds a ready agent from the modal', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.endsWith('/evaluation/catalog')) return json(200, catalog);
      if (url.endsWith('/companies/me/evaluation') && method === 'PUT') return json(200, JSON.parse(String(init?.body)));
      if (url.endsWith('/companies/me/evaluation')) return json(200, saved);
      return json(404, {});
    });
    const user = userEvent.setup();
    render(<EvaluationSettings />);

    expect(await screen.findByRole('heading', { name: 'Kullanılan ajanlar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /İletişim/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Satış/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ajan ekle' }));
    expect(screen.getByRole('heading', { name: 'Hazır ajanlar' })).toBeInTheDocument();
    expect(screen.getByText('Kullanılıyor')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Satış ekle' }));

    expect(await screen.findByRole('button', { name: /Satış/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Hazır ajanlar' })).not.toBeInTheDocument();
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({
      agents: [
        { agent: 'communication', rules: ['nazik ol'], tools: [] },
        { agent: 'sales', rules: [], tools: [] },
      ],
    });
  });
});
