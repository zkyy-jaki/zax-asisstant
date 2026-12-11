import { describe, it, expect, vi } from 'vitest';
import { parseUserMessage, resolveGeminiModel } from '../../src/ai/parser';

describe('parseUserMessage', () => {
  it('parses multi-item Indonesian message into structured BotAction array', async () => {
    const generateJson = vi.fn().mockResolvedValue(
      JSON.stringify({
        actions: [
          { type: 'add_assignment', title: 'Bikin ERD', course: 'PBO', dueIso: '2026-12-10T23:59:00+07:00' },
          { type: 'add_schedule', title: 'Rapat Himpunan', startIso: '2026-12-10T10:00:00+07:00', endIso: '2026-12-10T11:00:00+07:00', location: 'Ruang 203' },
        ],
      }),
    );

    const actions = await parseUserMessage({
      text: 'besok ada tugas PBO bikin ERD kumpul 23.59, terus besok jam 10 rapat himpunan di ruang 203',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      apiKey: 'test-key',
      generateJson,
    });

    expect(actions).toHaveLength(2);
    expect(actions[0].type).toBe('add_assignment');
    expect(actions[1].type).toBe('add_schedule');
    expect(generateJson.mock.calls[0][0]).toContain('2026-12-09T09:00:00+07:00');
  });

  it('returns clarify action when schedule has no time or JSON is ambiguous', async () => {
    const generateJson = vi.fn().mockResolvedValue(
      JSON.stringify({ actions: [{ type: 'clarify', question: 'Rapat besok mulai jam berapa ya?' }] }),
    );
    const actions = await parseUserMessage({
      text: 'besok ada rapat',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      apiKey: 'test-key',
      generateJson,
    });
    expect(actions).toEqual([{ type: 'clarify', question: 'Rapat besok mulai jam berapa ya?' }]);
  });

  it('falls back to clarify action when model returns invalid JSON or empty actions', async () => {
    const generateJson = vi.fn().mockResolvedValue('not valid json');
    const actions = await parseUserMessage({
      text: 'hmm apaan ya',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      apiKey: 'test-key',
      generateJson,
    });
    expect(actions).toHaveLength(1);
    expect(actions[0].type).toBe('clarify');
  });

  it('rejects date-only add_schedule without time and falls back to clarify', async () => {
    const generateJson = vi.fn().mockResolvedValue(
      JSON.stringify({
        actions: [{ type: 'add_schedule', title: 'Rapat', startIso: '2026-12-10' }],
      }),
    );
    const actions = await parseUserMessage({
      text: 'besok ada rapat',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      apiKey: 'test-key',
      generateJson,
    });
    expect(actions).toHaveLength(1);
    expect(actions[0].type).toBe('clarify');
  });

  it('resolves Gemini model with default gemini-3.5-flash-lite, env override, and explicit override', () => {
    expect(resolveGeminiModel(undefined, undefined)).toBe('gemini-3.5-flash-lite');
    expect(resolveGeminiModel(undefined, '   ')).toBe('gemini-3.5-flash-lite');
    expect(resolveGeminiModel(undefined, 'gemini-2.5-pro')).toBe('gemini-2.5-pro');
    expect(resolveGeminiModel('gemini-custom', 'gemini-2.5-pro')).toBe('gemini-custom');
  });

  it('parses add_note and list_notes actions for brain dump feature', async () => {
    const generateJson = vi.fn().mockResolvedValue(
      JSON.stringify({
        actions: [
          { type: 'add_note', title: 'Hasil Interview HR', notes: 'Gaji nego 8jt, WFO 3x' },
          { type: 'list_notes' },
        ],
      }),
    );

    const actions = await parseUserMessage({
      text: 'catat hasil interview hr gaji nego 8jt wfo 3x, sama liat catatan',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      apiKey: 'test-key',
      generateJson,
    });

    expect(actions).toEqual([
      { type: 'add_note', title: 'Hasil Interview HR', notes: 'Gaji nego 8jt, WFO 3x' },
      { type: 'list_notes' },
    ]);
  });
});
