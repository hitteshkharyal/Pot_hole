const config = require("./config");

async function predictWindow(windowSamples, speedKmh, sampleRateHz = 50) {
  const res = await fetch(`${config.mlServiceUrl}/predict`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      window: windowSamples,
      speed_kmh: Number(speedKmh || 0),
      sample_rate_hz: sampleRateHz,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`ML service /predict failed (${res.status}): ${text}`);
  }
  return res.json();
}

async function triggerRetrain(inlineSamples = null) {
  const res = await fetch(`${config.mlServiceUrl}/retrain`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ inline_samples: inlineSamples }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`ML service /retrain failed (${res.status}): ${text}`);
  }
  return res.json();
}

async function getModelStatus() {
  try {
    const res = await fetch(`${config.mlServiceUrl}/model/status`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return { reachable: true, ...data };
  } catch (err) {
    return { reachable: false, loaded: false, error: err.message, metrics: {} };
  }
}

module.exports = { predictWindow, triggerRetrain, getModelStatus };
