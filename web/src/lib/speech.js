/**
 * Free browser Web Speech API voice alert helper with cooldown per pothole ID.
 */
const spokenCooldownMap = new Map();
const COOLDOWN_MS = 20000;

export function speakPotholeAlert(potholeId, distanceMeters, enabled = true) {
  if (!enabled || typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }

  const now = Date.now();
  const last = spokenCooldownMap.get(potholeId) || 0;
  if (now - last < COOLDOWN_MS) return false;

  spokenCooldownMap.set(potholeId, now);
  const roundedDist = Math.max(10, Math.round(distanceMeters / 10) * 10);
  const message = `Caution, pothole ${roundedDist} meters ahead`;

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.rate = 1.05;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function resetSpeechCooldowns() {
  spokenCooldownMap.clear();
}
