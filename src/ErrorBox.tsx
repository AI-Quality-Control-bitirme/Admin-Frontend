import { Icon } from './Icon';

export function ErrorBox({ title, message, onRetry, backHref }: {
  title: string; message: string; onRetry: () => void; backHref?: string;
}) {
  return (
    <div className="state-box state-error" role="alert">
      <h3>{title}</h3>
      <p>{message}</p>
      <div className="state-actions">
        <button type="button" className="primary" onClick={onRetry}><Icon name="refresh" />Tekrar dene</button>
        {backHref ? <a className="secondary" href={backHref}><Icon name="arrowLeft" />Listeye dön</a> : null}
      </div>
    </div>
  );
}
