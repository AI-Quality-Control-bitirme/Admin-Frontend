import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { apiBaseUrl, authToken } from './auth';

export type Playback = { playAt: (startMs: number) => void };

function clock(t: number) {
  return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
}

export function Recording({ callId, ref, onReady }: {
  callId: string; ref: Ref<Playback>; onReady: (playing: boolean) => void;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [source, setSource] = useState('');
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const [speed, setSpeed] = useState(1);
  const [attempt, retry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let url = '';
    setSource('');
    setError('');
    setDuration(0); onReady(false);
    setTime(0);
    fetch(apiBaseUrl() + '/calls/' + encodeURIComponent(callId) + '/audio', {
      headers: { Authorization: 'Bearer ' + authToken() }, signal: controller.signal,
    }).then(response => {
      if (!response.ok) throw Error();
      return response.blob();
    }).then(blob => {
      if (!controller.signal.aborted) {
        url = URL.createObjectURL(blob);
        setSource(url);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setError('Ses kaydı yüklenemedi.');
    });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [callId, attempt]);

  function seek(seconds: number) {
    const el = audio.current!;
    el.currentTime = Math.min(duration, Math.max(0, seconds));
    setTime(el.currentTime);
  }
  function play() {
    void audio.current!.play().catch(e => {
      if (e.name !== 'AbortError') setError('Kayıt oynatılamadı.');
    });
  }
  useImperativeHandle(ref, () => ({
    playAt(start) {
      if (!duration) return;
      seek(start / 1000);
      play();
    },
  }));
  return <section className="recording" aria-label="Çağrı kaydı">
    <audio ref={audio} src={source || undefined} preload="auto"
      onLoadedMetadata={e => { setDuration(e.currentTarget.duration); onReady(true); e.currentTarget.playbackRate = speed; }}
      onTimeUpdate={e => setTime(e.currentTarget.currentTime)}
      onPlay={() => setPlaying(true)}
      onPause={e => { setPlaying(false);  setTime(e.currentTarget.currentTime); }}
      onError={() => { if (source) { onReady(false); setError('Kayıt oynatılamadı.'); } }} />
    {error ? <><span role="alert">{error}</span><button onClick={() => retry(n => n + 1)}>Tekrar dene</button></> : <>
      <button className="rec-play" disabled={!duration} aria-label={playing ? 'Duraklat' : 'Oynat'}
        onClick={() => playing ? audio.current!.pause() : play()}>
        <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path d={playing ? 'M4 3h4v14H4zM12 3h4v14h-4z' : 'M5 2L18 10L5 18Z'}/>
        </svg>
      </button>
      <strong>{duration ? 'Çağrı kaydı' : 'Yükleniyor…'}</strong>
      <span>{clock(time)}</span>
      <input type="range" aria-label="Kayıt konumu" min="0" max={duration || 1} step="0.01"
        disabled={!duration} value={time} onChange={e => seek(Number(e.target.value))}/>
      <span>{clock(duration)}</span>
      <button type="button" className="rec-speed" aria-label={`Oynatma hızı ${speed}×`} onClick={() => {
        const next = speed === 1 ? 2 : speed === 2 ? 0.5 : 1;
        audio.current!.playbackRate = next;
        setSpeed(next);
      }}>{speed}×</button>
    </>}
  </section>;
}
