import { describe, it, expect } from '@jest/globals';
import { calculateRoomScore, calculateJitter, predictCallQuality, scoreToTier, recommendRoom } from '../shared.js';

describe('calculateRoomScore', () => {
  it('spec example: living room beats bedroom despite higher average latency', () => {
    const bedroom = calculateRoomScore([...Array(29).fill(9), 800], 3, 30); // avg ~35, slowest 800, 3 timeouts
    const living = calculateRoomScore([...Array(29).fill(54), 85], 0, 30); // avg ~55, slowest 85, 0 timeouts
    const kitchen = calculateRoomScore([...Array(29).fill(88), 310], 1, 30); // avg ~95, slowest 310, 1 timeout

    // Living room should score highest (most stable) even though bedroom is faster on average.
    expect(living).toBeGreaterThan(bedroom);
    expect(living).toBeGreaterThan(kitchen);
    console.log(`Bedroom: ${bedroom}, Living room: ${living}, Kitchen: ${kitchen}`);
  });

  it('stable 50 ms test scores 96 rather than a misleading perfect 100', () => {
    expect(calculateRoomScore([50], 0, 30)).toBe(96);
  });

  it('no pings returns 0', () => {
    expect(calculateRoomScore([], 0, 0)).toBe(0);
  });

  it('all timeouts scores very low', () => {
    const score = calculateRoomScore([], 30, 30);
    expect(score).toBeLessThan(40);
  });

  it('clamps to [0, 100]', () => {
    expect(calculateRoomScore([1000], 30, 30)).toBeGreaterThanOrEqual(0);
    expect(calculateRoomScore([1], 0, 1)).toBeLessThanOrEqual(100);
  });
});

describe('calculateJitter', () => {
  it('measures average change between consecutive response times', () => {
    expect(calculateJitter([50, 55, 45, 50])).toBe(7);
    expect(calculateJitter([50])).toBe(0);
    expect(calculateJitter([])).toBe(0);
  });
});

describe('predictCallQuality', () => {
  it('describes stable and unstable rooms in plain language', () => {
    expect(predictCallQuality({ incomplete: false, score: 95, jitterMs: 4, timeouts: 0, pingsSent: 150 })).toBe('Smooth video call likely');
    expect(predictCallQuality({ incomplete: false, score: 35, jitterMs: 90, timeouts: 12, pingsSent: 150 })).toBe('Likely to freeze or drop audio');
    expect(predictCallQuality({ incomplete: true })).toBe('Unknown');
  });
});

describe('scoreToTier', () => {
  it('maps scores to tiers', () => {
    expect(scoreToTier(90)).toBe('Excellent');
    expect(scoreToTier(80)).toBe('Good');
    expect(scoreToTier(60)).toBe('Fair');
    expect(scoreToTier(30)).toBe('Poor');
  });
});

describe('recommendRoom', () => {
  it('picks the highest-scoring complete room', () => {
    const results = [
      { room: 'Bedroom', result: { incomplete: false, score: 40 } },
      { room: 'Living room', result: { incomplete: false, score: 85 } },
      { room: 'Kitchen', result: { incomplete: false, score: 70 } },
    ];
    expect(recommendRoom(results).room).toBe('Living room');
  });

  it('returns null when all tests are incomplete', () => {
    const results = [
      { room: 'Bedroom', result: { incomplete: true } },
    ];
    expect(recommendRoom(results)).toBeNull();
  });

  it('ignores incomplete results', () => {
    const results = [
      { room: 'Bedroom', result: { incomplete: true, score: 90 } },
      { room: 'Living room', result: { incomplete: false, score: 50 } },
    ];
    expect(recommendRoom(results).room).toBe('Living room');
  });
});
