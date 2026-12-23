const icons = {
  report:'<path d="M3 3v18h18M8 16v-5m5 5V5m5 11V8"/>',
  home:'<path d="m2.5 10 9.5-7.5 9.5 7.5v11h-7v-7h-5v7h-7z"/>',
  users:'<path d="M16 21H2v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2zm5 0v-2a5 5 0 0 0-4-4.9M16 3.2a4 4 0 0 1 0 7.6"/><circle cx="9" cy="7" r="4"/>',
  team:'<path d="m2 7 10-5 10 5-10 5-10-5zm0 5 10 5 10-5M2 17l10 5 10-5"/>',
  clock:'<circle cx="12" cy="12" r="9.5"/><path d="M12 6v6l4 3"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  bell:'<path d="M18 8a6 6 0 1 0-12 0c0 7-2 7-2 9h16c0-2-2-2-2-9zm-8 12a2 2 0 0 0 4 0"/>',
  user:'<circle cx="12" cy="7" r="4.1"/><path d="M3 22v-2a9 9 0 0 1 18 0v2z"/>',
  down:'<path d="m5 9 7 7 7-7"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',
  dots:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  building:'<path d="M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M9 7h2m2 0h2M9 11h2m2 0h2M9 15h2m2 0h2"/>',
  arrowLeft:'<path d="m15 18-6-6 6-6"/><path d="M9 12h11"/>',
  refresh:'<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
  alert:'<circle cx="12" cy="12" r="9.5"/><path d="M12 8v5"/><circle cx="12" cy="16.5" r=".7" fill="currentColor"/>',
  upload:'<path d="M12 15V3m0 0-5 5m5-5 5 5"/><path d="M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/>',
  check:'<circle cx="12" cy="12" r="9.5"/><path d="m7.5 12.5 3 3 6-6.5"/>',
  slidersHorizontal:'<path d="M3 6h3m4 0h11M3 12h11m4 0h3M3 18h5m4 0h9"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',
  clipboardCheck:'<rect x="8" y="2" width="8" height="5" rx="1.5"/><path d="M8 4.5H6a2 2 0 0 0-2 2V20a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6.5a2 2 0 0 0-2-2h-2M8.5 14l2.5 2.5 5-5"/>',
  list:'<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>'
};

export type IconName = keyof typeof icons;

export function Icon({ name }: { name: IconName }) {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icons[name] }} />;
}

export function Brand() {
  return <div className="brand">
    <div><strong>Admin Service</strong><small>Çağrı Kalitesi</small></div>
  </div>;
}
