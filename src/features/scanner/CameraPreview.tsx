import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { captureFrame } from './images';

export function CameraPreview({ stream, retaking, onCapture, onFailure }: {
  stream: MediaStream;
  retaking: boolean;
  onCapture: (photo: Blob) => void;
  onFailure: (message: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let active = true;
    video.srcObject = stream;
    void video.play().catch(() => {
      if (active) onFailure('The camera preview could not play. Reopen the camera or choose images.');
    });
    return () => {
      active = false;
      video.srcObject = null;
    };
  }, [stream, onFailure]);

  async function takePhoto() {
    const video = videoRef.current;
    if (!video || capturing || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    setCapturing(true);
    try {
      const photo = await captureFrame(video);
      if (videoRef.current === video) onCapture(photo);
    } catch {
      if (videoRef.current === video) onFailure('This photo could not be captured. Open the camera to try again.');
    }
  }

  return (
    <div className="camera-preview">
      <video ref={videoRef} aria-label="Live camera preview" autoPlay muted playsInline
        onPlaying={() => setReady(true)} onWaiting={() => setReady(false)} />
      <button type="button" className="button primary mt-3" disabled={!ready || capturing} onClick={takePhoto}>
        <Camera size={18} aria-hidden="true" />{retaking ? 'Retake photo' : 'Take photo'}
      </button>
    </div>
  );
}
