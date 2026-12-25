// Shared scoring logic used by both the server and the dashboard.
//
// The core idea from the spec: stability beats raw speed. A room that is
// usually fast but sometimes spikes to 800 ms (and drops requests) is worse
// for a live call than a slightly slower room that never spikes.
//
// TODO(you): this weighting is the one real business-logic decision in
// CallSpot. The default below penalises timeouts most, then worst-case
// latency, then average latency. Try changing the weights and see how the
// bedroom / living room / kitchen example from the spec re-ranks:
//   Bedroom:     avg 35 ms, slowest 800 ms, 3/30 timed out
//   Living room: avg 55 ms, slowest  85 ms, 0/30 timed out  <- should win
//   Kitchen:     avg 95 ms, slowest 310 ms, 1/30 timed out

export function calculateRoomScore(latencies, timeouts, pingsSent) {
  if (!pingsSent || pingsSent === 0) return 0;
  if (!latencies.length) return 0; // nothing ever came back

  const timeoutRate = timeouts / pingsSent; // 0..1
  const avg = latencies.reduce((a, b) => a + b, 0) / latencies.length;
  const slowest = Math.max(...latencies);

  let score = 100;
  score -= timeoutRate * 70; // dropped requests hurt most: up to -70
  score -= Math.min(25, slowest / 32); // worst-case spike: up to -25
  score -= Math.min(15, avg / 20); // usual speed matters least: up to -15

  return Math.max(0, Math.min(100, Math.round(score)));
}

export function scoreToTier(score) {
  if (score >= 85) return 'Excellent';
  if (score >= 70) return 'Good';
  if (score >= 50) return 'Fair';
  return 'Poor';
}

// Plain-language interpretation of a completed result. This is a prediction
// from local stability measurements, not a guarantee about a real meeting.
export function predictCallQuality(result) {
  if (!result || result.incomplete) return 'Unknown';
  const score = result.score ?? 0;
  const jitter = result.jitterMs ?? 0;
  const timeoutRate = result.pingsSent ? (result.timeouts ?? 0) / result.pingsSent : 0;
  if (score >= 85 && jitter <= 20 && timeoutRate === 0) return 'Smooth video call likely';
  if (score >= 70 && timeoutRate < 0.03) return 'Usable, occasional glitches possible';
  if (score >= 50) return 'Risky for an important call';
  return 'Likely to freeze or drop audio';
}

// Average absolute change between consecutive round-trip times.
// Low jitter means the connection feels steady during a live call.
export function calculateJitter(latencies) {
  if (!latencies || latencies.length < 2) return 0;
  let totalChange = 0;
  for (let i = 1; i < latencies.length; i += 1) {
    totalChange += Math.abs(latencies[i] - latencies[i - 1]);
  }
  return Math.round(totalChange / (latencies.length - 1));
}

// Pick the most stable room from completed, non-incomplete results.
// results: [{ room, result: { incomplete, score, ... } }]
export function recommendRoom(results) {
  const eligible = results.filter((r) => r.result && !r.result.incomplete);
  if (!eligible.length) return null;
  return eligible.reduce((best, r) =>
    r.result.score > best.result.score ? r : best
  );
}
