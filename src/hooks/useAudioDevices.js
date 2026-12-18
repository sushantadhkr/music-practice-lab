import {
  useState,
  useEffect,
  useCallback,
  useSyncExternalStore,
} from "react";

const DEFAULT_INPUT_KEY = "mpl-audio-input-device";
const listeners = new Set();

function readPreferredDeviceId() {
  try {
    return localStorage.getItem(DEFAULT_INPUT_KEY) || "";
  } catch {
    return "";
  }
}

function subscribe(listener) {
  listeners.add(listener);
  const onStorage = (event) => {
    if (event.key === DEFAULT_INPUT_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getServerSnapshot() {
  return "";
}

export function getPreferredAudioInputDevice() {
  return readPreferredDeviceId();
}

export function setPreferredAudioInputDevice(deviceId) {
  try {
    if (deviceId) {
      localStorage.setItem(DEFAULT_INPUT_KEY, deviceId);
    } else {
      localStorage.removeItem(DEFAULT_INPUT_KEY);
    }
  } catch (e) {
    console.error("Failed to save default audio input device:", e);
  }
  listeners.forEach((listener) => listener());
}

/**
 * Request a microphone stream for the given (or persisted preferred) device.
 * Falls back to the browser default if the selected device is unavailable.
 */
export async function getUserMediaWithDevice(
  audioConstraints = {},
  deviceId = getPreferredAudioInputDevice(),
) {
  const constraints = { ...audioConstraints };
  if (deviceId) {
    constraints.deviceId = { exact: deviceId };
  }
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: constraints });
  } catch (e) {
    const recoverable =
      e &&
      (e.name === "OverconstrainedError" ||
        e.name === "NotFoundError" ||
        e.name === "DevicesNotFoundError");
    if (deviceId && recoverable) {
      delete constraints.deviceId;
      return navigator.mediaDevices.getUserMedia({ audio: constraints });
    }
    throw e;
  }
}

/** Persist the device actually in use once a stream has been opened. */
export function rememberActiveInputDevice(stream, fallbackId) {
  const track = stream?.getAudioTracks?.()[0];
  const actualId = track?.getSettings?.()?.deviceId || fallbackId;
  if (actualId && actualId !== readPreferredDeviceId()) {
    setPreferredAudioInputDevice(actualId);
  }
}

export function useAudioDevices() {
  const [devices, setDevices] = useState([]);
  const preferredDeviceId = useSyncExternalStore(
    subscribe,
    readPreferredDeviceId,
    getServerSnapshot,
  );

  const refresh = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      setDevices(all.filter((d) => d.kind === "audioinput"));
    } catch (e) {
      console.error("Failed to enumerate audio devices:", e);
    }
  }, []);

  useEffect(() => {
    refresh();
    const handler = () => refresh();
    navigator.mediaDevices?.addEventListener?.("devicechange", handler);
    return () =>
      navigator.mediaDevices?.removeEventListener?.("devicechange", handler);
  }, [refresh]);

  // Restore the saved microphone after reload; if it is no longer available fall
  // back to the first device while keeping the stored preference for later.
  const preferredAvailable =
    !!preferredDeviceId &&
    devices.some((d) => d.deviceId === preferredDeviceId);
  const selectedDeviceId = preferredAvailable
    ? preferredDeviceId
    : devices.length > 0
      ? devices[0].deviceId
      : preferredDeviceId;

  const setSelectedDeviceId = useCallback((deviceId) => {
    setPreferredAudioInputDevice(deviceId || "");
  }, []);

  return {
    devices,
    refresh,
    selectedDeviceId,
    setSelectedDeviceId,
    preferredDeviceId,
  };
}
