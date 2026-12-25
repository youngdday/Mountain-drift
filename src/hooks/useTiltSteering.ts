import { useCallback, useEffect, useRef, useState } from 'react';

const STORAGE_TILT_ENABLED = 'mountain_drift_tilt_steer';
const DEADZONE_DEG = 2.4;
const MAX_TILT_DEG = 22;
const SMOOTH_ALPHA = 0.24;

interface DeviceOrientationEventIOS extends DeviceOrientationEvent {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

function getScreenOrientationAngle(): number {
  if (typeof window === 'undefined') return 0;
  if (typeof window.screen?.orientation?.angle === 'number') {
    return window.screen.orientation.angle;
  }
  const legacy = (window as unknown as { orientation?: number }).orientation;
  return typeof legacy === 'number' ? legacy : 0;
}

/**
 * Extracts raw tilt degrees oriented relative to current phone hold orientation.
 * Positive returned delta = tilt left (counter-clockwise), negative = tilt right.
 */
function readRawTiltDeg(ev: DeviceOrientationEvent): number | null {
  const angle = getScreenOrientationAngle();
  if (angle === 90) {
    // Landscape (top of phone pointing left): leaning left decreases beta
    return typeof ev.beta === 'number' ? -ev.beta : null;
  }
  if (angle === -90 || angle === 270) {
    // Landscape (top of phone pointing right): leaning left increases beta
    return typeof ev.beta === 'number' ? ev.beta : null;
  }
  if (angle === 180) {
    return typeof ev.gamma === 'number' ? ev.gamma : null;
  }
  // Portrait: tilting phone left produces negative gamma, so negate for +1 left
  return typeof ev.gamma === 'number' ? -ev.gamma : null;
}

export interface TiltSteeringState {
  supported: boolean;
  enabled: boolean;
  active: boolean;
  tiltValue: number; // -1 (right) .. +1 (left)
  error: string | null;
  toggle: () => Promise<void>;
  recenter: () => void;
}

export function useTiltSteering(
  onSteer: (val: number | null) => void,
): TiltSteeringState {
  const supported =
    typeof window !== 'undefined' && typeof window.DeviceOrientationEvent !== 'undefined';

  const [enabled, setEnabled] = useState(false);
  const [active, setActive] = useState(false);
  const [tiltValue, setTiltValue] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const baselineRef = useRef<number | null>(null);
  const smoothedRef = useRef(0);
  const lastUiPushRef = useRef(0);
  const onSteerRef = useRef(onSteer);
  onSteerRef.current = onSteer;

  const stopListening = useCallback(() => {
    setEnabled(false);
    setActive(false);
    setTiltValue(0);
    baselineRef.current = null;
    smoothedRef.current = 0;
    onSteerRef.current(null);
    try {
      localStorage.setItem(STORAGE_TILT_ENABLED, '0');
    } catch {
      // noop
    }
  }, []);

  const recenter = useCallback(() => {
    baselineRef.current = null;
    smoothedRef.current = 0;
    setTiltValue(0);
    onSteerRef.current(0);
  }, []);

  // Attempt auto-enable on non-iOS devices if previously enabled
  useEffect(() => {
    if (!supported) return;
    try {
      if (localStorage.getItem(STORAGE_TILT_ENABLED) !== '1') return;
    } catch {
      return;
    }
    const ctor = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof ctor?.requestPermission === 'function') {
      // iOS requires a fresh user gesture to grant permission
      return;
    }
    setEnabled(true);
  }, [supported]);

  useEffect(() => {
    if (!enabled || !supported) return;

    const handleOrientation = (ev: DeviceOrientationEvent) => {
      const raw = readRawTiltDeg(ev);
      if (raw === null) return;

      if (baselineRef.current === null) {
        baselineRef.current = raw;
        setActive(true);
      }

      const delta = raw - baselineRef.current;
      const absDelta = Math.abs(delta);
      let normalized = 0;
      if (absDelta > DEADZONE_DEG) {
        const linear = Math.min(1, (absDelta - DEADZONE_DEG) / (MAX_TILT_DEG - DEADZONE_DEG));
        // Gentle exponential curve for surgical center control + full lock on corners
        const curved = Math.pow(linear, 1.25);
        normalized = Math.sign(delta) * curved;
      }

      const next = smoothedRef.current + (normalized - smoothedRef.current) * SMOOTH_ALPHA;
      smoothedRef.current = Math.abs(next) < 0.008 ? 0 : next;
      onSteerRef.current(smoothedRef.current);

      const now = performance.now();
      if (now - lastUiPushRef.current >= 32) {
        lastUiPushRef.current = now;
        setTiltValue(smoothedRef.current);
      }
    };

    const handleRotate = () => {
      baselineRef.current = null;
      smoothedRef.current = 0;
    };

    window.addEventListener('deviceorientation', handleOrientation, true);
    window.addEventListener('orientationchange', handleRotate);
    window.screen?.orientation?.addEventListener?.('change', handleRotate);

    // Warn cleanly if sensor never fires (e.g., desktop laptop without gyroscope)
    const sensorCheckTimer = window.setTimeout(() => {
      if (baselineRef.current === null) {
        setError('No tilt sensor detected on this device.');
      }
    }, 1200);

    return () => {
      window.clearTimeout(sensorCheckTimer);
      window.removeEventListener('deviceorientation', handleOrientation, true);
      window.removeEventListener('orientationchange', handleRotate);
      window.screen?.orientation?.removeEventListener?.('change', handleRotate);
    };
  }, [enabled, supported]);

  const toggle = useCallback(async () => {
    setError(null);
    if (!supported) {
      setError('Tilt steering is not supported here.');
      return;
    }
    if (enabled) {
      stopListening();
      return;
    }

    const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationEventIOS & {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof ctor?.requestPermission === 'function') {
      try {
        const res = await ctor.requestPermission();
        if (res !== 'granted') {
          setError('Motion permission denied.');
          return;
        }
      } catch {
        setError('Could not enable motion sensor.');
        return;
      }
    }

    baselineRef.current = null;
    smoothedRef.current = 0;
    setEnabled(true);
    try {
      localStorage.setItem(STORAGE_TILT_ENABLED, '1');
    } catch {
      // noop
    }
  }, [enabled, stopListening, supported]);

  return {
    supported,
    enabled,
    active,
    tiltValue,
    error,
    toggle,
    recenter,
  };
}
