import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EvaluationSettings } from './EvaluationSettings';
import { enableDialogs } from './test/dialog';

const greeting = { criterion_id: 'COM1', name: 'Karşılama', definition: 'Selam verir', example_fail: 'Vermez', weight: 1, mandatory: true };
const clarity = { criterion_id: 'COM2', name: 'Açıklık', definition: 'Net konuşur', example_fail: 'Konuşmaz', weight: 1, mandatory: false };
const own = { criterion_id: 'COM101', name: 'Slogan', definition: 'Sloganı söyler', example_fail: 'Söylemez', weight: 1, mandatory: false };

const catalog = {
  agents: [
    { key: 'communication', title: 'İletişim', is_ready: true },
    { key: 'product_knowledge', title: 'Ürün ve fiyat', is_ready: true },
    { key: 'sales', title: 'Satış', is_ready: false },
  ],
  tools: [{ key: 'get_product', title: 'Ürün bilgisi' }, { key: 'get_hotel', title: 'Otel bilgisi' }],
};
const communication = {
  agent: 'communication', rules: ['nazik ol'], tools: [], call_types: ['enquiry', 'booking'],
  criteria: [
    { ...greeting, weight: 3, source: 'changed', shared: greeting },
    { ...clarity, source: 'inherited', shared: clarity },
    { ...own, source: 'added', shared: null },
  ],
  removed_criteria: [],
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function api(agents: unknown[]) {
  const bodies: { agents: Record<string, unknown>[] }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/evaluation/catalog')) return json(200, catalog);
    if (!url.endsWith('/companies/me/evaluation')) return json(404, {});
    if (init?.method !== 'PUT') return json(200, { agents });
    const body = JSON.parse(String(init.body));
    bodies.push(body);
    return json(200, { agents: body.agents.map((item: { agent: string }) =>
      item.agent === 'communication' ? communication : { ...item, call_types: ['enquiry'], criteria: [], removed_criteria: [] }) });
  });
  return bodies;
}

async function openCommunication() {
  const user = userEvent.setup();
  render(<EvaluationSettings />);
  await user.click(await screen.findByRole('button', { name: /İletişim.*kriter/ }));
  return user;
}

const card = (name: string) => within(screen.getByRole('group', { name }));

describe('EvaluationSettings', () => {
  beforeEach(() => {
    sessionStorage.setItem('rezona-auth-token', 'token-123');
    enableDialogs();
  });

  it('adds a ready agent and offers no button for one that is not ready', async () => {
    const bodies = api([communication]);
    const user = userEvent.setup();
    render(<EvaluationSettings />);

    await user.click(await screen.findByRole('button', { name: 'Ajan ekle' }));
    expect(screen.getByText('Kullanılıyor')).toBeInTheDocument();
    expect(screen.getByText('Henüz hazır değil')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Satış ekle' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ürün ve fiyat ekle' }));

    expect(await screen.findByRole('button', { name: /Ürün ve fiyat.*kriter/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Hazır ajanlar' })).not.toBeInTheDocument();
    expect(bodies).toEqual([{ agents: [
      { agent: 'communication', rules: ['nazik ol'], tools: [] },
      { agent: 'product_knowledge', rules: [], tools: [] },
    ] }]);
  });

  it('removes a used agent and offers it again', async () => {
    const bodies = api([communication]);
    const user = userEvent.setup();
    render(<EvaluationSettings />);

    await user.click(await screen.findByRole('button', { name: 'İletişim ajanını sil' }));
    expect(screen.getByRole('heading', { name: 'İletişim silinsin mi?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Vazgeç' }));
    expect(screen.getByRole('button', { name: /İletişim.*kriter/ })).toBeInTheDocument();
    expect(bodies).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'İletişim ajanını sil' }));
    await user.click(screen.getByRole('button', { name: 'Sil' }));

    expect(await screen.findByText('Henüz kullanılan ajan yok.')).toBeInTheDocument();
    expect(bodies).toEqual([{ agents: [] }]);

    await user.click(screen.getByRole('button', { name: 'Ajan ekle' }));
    expect(screen.getByRole('button', { name: 'İletişim ekle' })).toBeInTheDocument();
  });

  it('marks what the company changed and never shows the prompt', async () => {
    api([communication]);
    await openCommunication();

    expect(card('Karşılama').getByText('Şirkete özel')).toBeInTheDocument();
    expect(card('Açıklık').queryByText('Şirkete özel')).not.toBeInTheDocument();
    expect(card('Slogan').getByText('Şirkete özel')).toBeInTheDocument();
    expect(card('Slogan').queryByRole('button', { name: 'Ortak değere dön' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Prompt')).not.toBeInTheDocument();
  });

  it('saves weights, call types, a new criterion and a removed one', async () => {
    const bodies = api([communication]);
    const user = await openCommunication();

    await user.click(card('Karşılama').getByRole('button', { name: 'Ortak değere dön' }));
    await user.click(card('Açıklık').getByRole('button', { name: 'Kriteri kaldır' }));
    await user.click(screen.getByRole('button', { name: 'Kriter ekle' }));
    const added = card('Yeni kriter');
    await user.type(added.getByLabelText('Tanım'), 'Adını sorar');
    await user.type(added.getByLabelText('Başarısız örneği'), 'Sormaz');
    await user.clear(added.getByLabelText('Ağırlık'));
    await user.type(added.getByLabelText('Ağırlık'), '2.5');
    await user.type(added.getByLabelText('Kriter adı'), 'İsim');
    await user.click(screen.getByRole('checkbox', { name: 'Rezervasyon' }));
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    expect(await screen.findByText('Ajan ayarları kaydedildi.')).toBeInTheDocument();
    expect(bodies[0].agents[0]).toEqual({
      agent: 'communication', rules: ['nazik ol'], tools: [], call_types: ['enquiry'],
      criteria: [greeting, own, { name: 'İsim', definition: 'Adını sorar', example_fail: 'Sormaz', weight: 2.5, mandatory: false }],
      removed_criteria: ['COM2'],
    });
  });

  it('restores a shared criterion the company removed', async () => {
    const bodies = api([{ ...communication, criteria: [communication.criteria[0]], removed_criteria: [clarity] }]);
    const user = await openCommunication();

    await user.click(screen.getByRole('button', { name: 'Açıklık kriterini geri al' }));
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    await screen.findByText('Ajan ayarları kaydedildi.');
    expect(bodies[0].agents[0]).toMatchObject({ removed_criteria: [], criteria: [{ criterion_id: 'COM1' }, clarity] });
  });

  it('does not send an invalid weight or an agent without a call type', async () => {
    const bodies = api([communication]);
    const user = await openCommunication();

    await user.clear(card('Karşılama').getByLabelText('Ağırlık'));
    await user.type(card('Karşılama').getByLabelText('Ağırlık'), '0');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Karşılama: ağırlık 0’dan büyük, en fazla 100 olmalı.');

    await user.type(card('Karşılama').getByLabelText('Ağırlık'), '.5');
    await user.click(screen.getByRole('checkbox', { name: 'Bilgi alma' }));
    await user.click(screen.getByRole('checkbox', { name: 'Rezervasyon' }));
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(screen.getByRole('alert')).toHaveTextContent('En az bir çağrı türü seç.');
    expect(bodies).toEqual([]);
  });

  it('saves the rules of a used agent that has no criteria because it is not ready', async () => {
    const bodies = api([{ ...communication, agent: 'sales', rules: ['Ek hizmet önerilir.'], criteria: [] }]);
    const user = userEvent.setup();
    render(<EvaluationSettings />);

    await user.click(await screen.findByRole('button', { name: /Satış.*Henüz hazır değil/ }));
    expect(screen.getByText(/değerlendirmede çalışmaz/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    expect(await screen.findByText('Ajan ayarları kaydedildi.')).toBeInTheDocument();
    expect(bodies[0].agents[0]).toMatchObject({ agent: 'sales', criteria: [], rules: ['Ek hizmet önerilir.'] });
  });

  const address = 'https://acente.example/v1/products/{product_id}';
  const product = { ...communication, agent: 'product_knowledge', rules: [], criteria: [clarity], tools: [{ tool: 'get_product', endpoint: address }] };

  it('starts a tool with the address another agent uses and changes it for both', async () => {
    const bodies = api([communication, product]);
    const user = await openCommunication();

    await user.click(screen.getByRole('checkbox', { name: 'Ürün bilgisi' }));
    const field = screen.getByLabelText('API adresi');
    expect(field).toHaveValue(address);
    await user.clear(field);
    await user.type(field, 'https://yeni.example/rooms/{{id}');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    await screen.findByText('Ajan ayarları kaydedildi.');
    const tools = [{ tool: 'get_product', endpoint: 'https://yeni.example/rooms/{id}' }];
    expect(bodies[0].agents).toMatchObject([{ agent: 'product_knowledge', tools }, { agent: 'communication', tools }]);
  });

  it('attaches the hotel tool with its own address', async () => {
    const bodies = api([communication]);
    const user = await openCommunication();

    await user.click(screen.getByRole('checkbox', { name: 'Otel bilgisi' }));
    const field = screen.getByLabelText('API adresi');
    expect(field).toHaveAttribute('placeholder', 'https://acente.example/v1/hotels/{hotel_id}');
    await user.type(field, 'https://acente.example/v1/hotels/{{hotel_id}');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    await screen.findByText('Ajan ayarları kaydedildi.');
    expect(bodies[0].agents[0].tools).toEqual([{ tool: 'get_hotel', endpoint: 'https://acente.example/v1/hotels/{hotel_id}' }]);
  });

  it.each(['', 'acente.example/{id}', 'https://acente.example/v1/products', 'https://acente.example/{{a}/{{b}'])(
    'does not save the tool address "%s"', async value => {
      const bodies = api([communication]);
      const user = await openCommunication();

      await user.click(screen.getByRole('checkbox', { name: 'Ürün bilgisi' }));
      if (value) await user.type(screen.getByLabelText('API adresi'), value);
      await user.click(screen.getByRole('button', { name: 'Kaydet' }));

      expect(screen.getByRole('alert')).toHaveTextContent('Ürün bilgisi: API adresini');
      expect(bodies).toEqual([]);
    });
});
