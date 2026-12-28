'use client';
import { useEffect, useRef, useState } from 'react';
import { bytes, save, Say } from '../lib/files';
import { Check, Status, useJob } from '../ui';
import styles from '../tools.module.css';

const TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function ScreenRecorder() {
  const [can, setCan] = useState(true), [mic, setMic] = useState(true), [on, setOn] = useState(false), [paused, setPaused] = useState(false), [secs, setSecs] = useState(0), [video, setVideo] = useState<{ blob: Blob; url: string } | null>(null);
  const rec = useRef<MediaRecorder | null>(null), end = useRef<() => void>(() => {}), { busy, error, setError, run } = useJob();
  useEffect(() => { setCan(!!navigator.mediaDevices?.getDisplayMedia && 'MediaRecorder' in window); return () => end.current(); }, []);
  useEffect(() => { if (!on || paused) return; const t = setInterval(() => setSecs((s) => s + 1), 1000); return () => clearInterval(t); }, [on, paused]);
  useEffect(() => () => { if (video) URL.revokeObjectURL(video.url); }, [video]);

  const start = () => run('Choose what to share…', async () => {
    let screen: MediaStream, voice: MediaStream | null = null;
    try { screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true }); } catch { return; } // they changed their mind
    const all = [screen], sound = new AudioContext();
    const stop = () => { all.forEach((s) => s.getTracks().forEach((t) => t.stop())); if (sound.state !== 'closed') sound.close(); };
    end.current = stop;
    try {
      if (mic) try { voice = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); all.push(voice); } catch { stop(); throw new Say('I couldn’t use your microphone. Allow it in your browser, or untick it.'); }
      // one track with the microphone and the computer's own sound together
      const mix = sound.createMediaStreamDestination(), heard = [screen, voice].filter((s): s is MediaStream => !!s?.getAudioTracks().length);
      heard.forEach((s) => sound.createMediaStreamSource(s).connect(mix));
      const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t)), parts: Blob[] = [];
      const r = new MediaRecorder(new MediaStream([...screen.getVideoTracks(), ...(heard.length ? mix.stream.getAudioTracks() : [])]), { mimeType: type, videoBitsPerSecond: 5e6 });
      r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      r.onstop = () => { stop(); setOn(false); setPaused(false); const blob = new Blob(parts, { type: (type ?? 'video/webm').split(';')[0] }); if (blob.size) setVideo({ blob, url: URL.createObjectURL(blob) }); else setError('Nothing was recorded. Try again.'); };
      screen.getVideoTracks()[0].onended = () => { if (r.state !== 'inactive') r.stop(); };
      setVideo(null); setSecs(0); rec.current = r; r.start(1000); setOn(true);
    } catch (e) { stop(); throw e; }
  }, 'I couldn’t start recording. Check that your browser may record the screen.');

  if (!can) return <p className={styles.panel}>Phones and tablets don’t let a website record the screen. Open this page on a computer, in Chrome, Edge, Firefox or Safari.</p>;
  return (
    <>
      {!on && <Check value={mic} set={setMic}>Record my microphone too</Check>}
      {on && <p className={styles.big} data-live={!paused} role="timer">{clock(secs)}</p>}
      {video && !on && <video src={video.url} controls playsInline className={styles.canvas} />}
      <div className={styles.row}>
        {on ? <>
          <button type="button" className={styles.main} onClick={() => rec.current?.stop()}>Stop</button>
          <button type="button" onClick={() => { const r = rec.current!; if (paused) r.resume(); else r.pause(); setPaused(!paused); }}>{paused ? 'Carry on' : 'Pause'}</button>
        </> : <>
          {video && <button type="button" className={styles.main} onClick={() => save({ name: `recording.${video.blob.type.includes('mp4') ? 'mp4' : 'webm'}`, blob: video.blob })}>Save video, {bytes(video.blob.size)}</button>}
          <button type="button" className={video ? undefined : styles.main} disabled={!!busy} onClick={start}>{video ? 'Record again' : 'Start recording'}</button>
        </>}
      </div>
      <Status busy={busy} error={error} />
      <p className={styles.fine}>No time limit and no watermark. Keep this tab open while you record, and save the video before you leave. To record a tab’s sound, tick “share audio” when your browser asks.</p>
    </>
  );
}
