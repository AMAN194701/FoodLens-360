import { useCallback, useEffect, useRef, useState } from 'react';

function stopTracks(stream?: MediaStream) {
  stream?.getTracks().forEach((track) => track.stop());
}

function permissionMessage(error: unknown) {
  switch (error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera permission was denied. Allow access in your browser settings or choose images.';
    case 'NotFoundError':
      return 'No camera was found. Connect a camera or choose images.';
    case 'NotReadableError':
    case 'AbortError':
      return 'The camera is unavailable. Close other apps using it and try again, or choose images.';
    default:
      return 'The camera could not start. Try again or choose images.';
  }
}

type CameraState =
  | { status: 'closed' }
  | { status: 'opening' }
  | { status: 'open'; stream: MediaStream };

export function useCamera(reportError: (message: string) => void) {
  const [camera, setCamera] = useState<CameraState>({ status: 'closed' });
  const activeStream = useRef<MediaStream>(undefined);
  const request = useRef(0);

  const release = useCallback(() => {
    request.current += 1;
    stopTracks(activeStream.current);
    activeStream.current = undefined;
  }, []);

  const close = useCallback(() => {
    release();
    setCamera({ status: 'closed' });
  }, [release]);

  useEffect(() => {
    function onVisibilityChange() {
      if (document.hidden) close();
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', close);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', close);
      release();
    };
  }, [close, release]);

  async function open() {
    if (!navigator.mediaDevices?.getUserMedia) {
      reportError(window.isSecureContext
        ? 'Live camera access is unavailable in this browser. Choose images instead.'
        : 'Live camera needs HTTPS or localhost. You can still choose images.');
      return;
    }

    release();
    const token = request.current;
    setCamera({ status: 'opening' });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (token !== request.current) {
        stopTracks(stream);
        return;
      }

      activeStream.current = stream;
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => {
          if (token !== request.current) return;
          close();
          reportError('The camera stopped. Open it again or choose images.');
        }, { once: true });
      }
      setCamera({ status: 'open', stream });
    } catch (error) {
      if (token !== request.current) return;
      close();
      reportError(permissionMessage(error));
    }
  }

  return { camera, open, close };
}
