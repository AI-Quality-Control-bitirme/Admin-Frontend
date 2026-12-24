import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { PerformanceReport } from './PerformanceReport';

const teams = [{ id: 'a', name: 'Satış' }, { id: 'b', name: 'Destek' }];
const users = teams.map(t => ({id:t.id, companyId:'org', name:'Ece', email:t.id+'@example.org', team:t.name,
  teamId:t.id, role:'Operator' as const, active:true, date:''}));
function row(id:string, rep:string | null, score:number | null, phase='complete', published=score) {
  return {call_id:id, original_filename:id+'.wav', representative_id:rep, representative_name:'Ece',
    overall_score:score, published_score:published, evaluation_phase:phase, scorecard_ready:true, uploaded_at:'2026-12-20T12:00:00Z'};
}
function setup() {
  sessionStorage.setItem('rezona-auth-token','test');
  vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(JSON.stringify([
    row('zero','a',0),row('good','a',91),row('missing','a',null),row('draft','a',99,'complete',null),
    row('other','b',100), row('legacy',null,19),
  ])));
  render(<PerformanceReport teams={teams} users={users} params={new URLSearchParams()}/>);
  return userEvent.setup();
}
it('filters employees by team and ID, counts zero and leaves out cards that are not published', async () => {
  const user=setup();
  await screen.findByText('zero.wav');
  await user.selectOptions(screen.getByLabelText('Çalışan'),'a');
  expect(screen.queryByText('other.wav')).toBeNull();
  expect(screen.queryByText('draft.wav')).toBeNull();
  expect(screen.queryByText('missing.wav')).toBeNull();
  expect(within(screen.getByLabelText('Performans özeti')).getByText('45,5')).toBeVisible();
  expect(screen.getByText('zero.wav').closest('a')?.hash).toContain('/calls/zero/scorecard?');
  await user.selectOptions(screen.getByLabelText('Takım'),'b');
  expect(screen.getByLabelText('Çalışan')).toHaveValue('');
  expect(screen.queryByText('zero.wav')).toBeNull();
  expect(screen.getByText('other.wav')).toBeVisible();
  expect(screen.queryByText('legacy.wav')).toBeNull();
});
it('counts the published score while a correction or a new evaluation is open', async () => {
  sessionStorage.setItem('rezona-auth-token','test');
  vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(JSON.stringify([
    row('corrected','a',55,'complete',65), row('rerun','a',20,'evaluating',75),
  ])));
  render(<PerformanceReport teams={teams} users={users} params={new URLSearchParams()}/>);
  await screen.findByText('rerun.wav');
  expect(within(screen.getByLabelText('Performans özeti')).getByText('70')).toBeVisible();
});
it('says how many finished cards wait for publication in the selection', async () => {
  const user=setup();
  const link=await screen.findByRole('link', {name:/1 kart yayınlanmayı bekliyor/});
  expect(link).toHaveAttribute('href','#/calls');
  await user.selectOptions(screen.getByLabelText('Takım'),'b');
  expect(screen.queryByText(/yayınlanmayı bekliyor/)).toBeNull();
});
it('keeps unassigned calls separate and supports inclusive date ranges', async () => {
  const user=setup();
  await screen.findByText('legacy.wav');
  await user.selectOptions(screen.getByLabelText('Çalışan'),'unassigned');
  expect(screen.queryByText('good.wav')).toBeNull();
  await user.type(screen.getByLabelText('Bitiş'),'2026-12-20');
  expect(screen.getByText('legacy.wav')).toBeVisible();
  await user.type(screen.getByLabelText('Başlangıç'),'2026-12-21');
  expect(screen.getByRole('alert')).toBeVisible();
  await user.click(screen.getByText('Sıfırla'));
  expect(screen.getByText('good.wav')).toBeVisible();
});

it('links to the selected scorecard with report filters for the return trip', async () => {
  const user = setup();
  await screen.findByText('good.wav');
  await user.selectOptions(screen.getByLabelText('Takım'), 'a');
  await user.selectOptions(screen.getByLabelText('Çalışan'), 'a');
  await user.selectOptions(screen.getByLabelText('Sıralama'), 'high');
  const link = screen.getByRole('link', { name: /good.wav.*Dinle/ });
  const [path, query] = link.getAttribute('href')!.split('?');
  expect(path).toBe('#/calls/good/scorecard');
  expect(Object.fromEntries(new URLSearchParams(query))).toMatchObject({
    report: '1', team: 'a', person: 'a', sort: 'high',
  });
});
it('enters like the other pages, one block after the other', async () => {
  setup();
  await screen.findByText('zero.wav');
  const blocks=[screen.getByRole('heading',{level:1}).parentElement!, screen.getByLabelText('Rapor filtreleri'),
    screen.getByLabelText('Performans özeti'), screen.getByText('zero.wav').closest('.report-layout')!];
  for (const block of blocks) expect(block).toHaveClass('reveal');
});
