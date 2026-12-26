import { describe, expect, it } from 'vitest';
import { clockIn, deviceZoneIfDifferent, instantAt, zoneCity } from './dayZone';

describe('dayZone', () => {
  it('reads and writes clock times in a zone, whatever the device is set to', () => {
    expect(clockIn('2026-08-16T22:30:00Z', 'Europe/London')).toEqual({ date: '2026-08-16', time: '23:30' });
    expect(clockIn('2026-08-16T22:30:00Z', 'Europe/Madrid')).toEqual({ date: '2026-08-17', time: '00:30' });
    expect(instantAt('2026-08-17', '00:30', 'Europe/Madrid')).toBe('2026-08-16T22:30:00.000Z');
    expect(instantAt('2026-12-17', '07:30', 'Europe/London')).toBe('2026-12-17T07:30:00.000Z');
  });

  it('handles times either side of a clock change', () => {
    // London goes back at 02:00 BST on 25 Oct 2026.
    expect(instantAt('2026-10-25', '00:30', 'Europe/London')).toBe('2026-10-24T23:30:00.000Z');
    expect(instantAt('2026-10-25', '08:00', 'Europe/London')).toBe('2026-10-25T08:00:00.000Z');
    expect(instantAt('2026-03-29', '07:00', 'Europe/London')).toBe('2026-03-29T06:00:00.000Z');
  });

  it('rejects missing or invalid parts', () => {
    expect(instantAt('', '07:00', 'Europe/London')).toBeNull();
    expect(instantAt('2026-10-25', '', 'Europe/London')).toBeNull();
    expect(clockIn('nope', 'Europe/London')).toBeNull();
  });

  it('notices a device on another clock', () => {
    expect(deviceZoneIfDifferent('2026-08-16', 'Europe/London', 'Europe/Madrid')).toBe('Europe/Madrid');
    expect(deviceZoneIfDifferent('2026-08-16', 'Europe/Paris', 'Europe/Madrid')).toBeNull();
    expect(zoneCity('America/New_York')).toBe('New York');
  });
});
