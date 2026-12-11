import { describe, expect, it } from 'vitest';
import { resolvePastePlan } from './paste-payload';
import { DEFAULT_PREFERENCES } from './storage';
import type { CaptureSlicePlan } from './types';

describe('resolvePastePlan', () => {
  const sampleCapture = {
    id: 'cap-1',
    pixelWidth: 1200,
    pixelHeight: 4500,
  };

  it('auto-slices with user preferences when no matching saved plan exists', () => {
    const plan = resolvePastePlan(sampleCapture, DEFAULT_PREFERENCES);
    expect(plan.maxEdge).toBe(1568);
    expect(plan.enabledSlices).toHaveLength(3);
    expect(plan.enabledSlices.map((s) => [s.yStart, s.yEnd])).toEqual([
      [0, 1500],
      [1500, 3000],
      [3000, 4500],
    ]);
  });

  it('ignores saved slice plans belonging to a different captureId', () => {
    const stalePlan: CaptureSlicePlan = {
      captureId: 'cap-old',
      preset: 'original',
      customMaxEdge: 1568,
      cropTop: 200,
      cropBottom: 1000,
      cutPoints: [],
      disabledIndexes: [],
      imageFormat: 'jpeg',
      jpegQuality: 0.85,
      updatedAt: Date.now(),
    };

    const plan = resolvePastePlan(sampleCapture, DEFAULT_PREFERENCES, stalePlan);
    expect(plan.maxEdge).toBe(1568);
    expect(plan.enabledSlices).toHaveLength(3);
    expect(plan.imageFormat).toBe('webp');
  });

  it('applies matching Workbench edits including crop, custom cuts, and disabled slices', () => {
    const savedPlan: CaptureSlicePlan = {
      captureId: 'cap-1',
      preset: 'chatgpt',
      customMaxEdge: 1568,
      cropTop: 200,
      cropBottom: 4000,
      cutPoints: [1400, 2800],
      disabledIndexes: [1],
      imageFormat: 'jpeg',
      jpegQuality: 0.9,
      updatedAt: Date.now(),
    };

    const plan = resolvePastePlan(sampleCapture, DEFAULT_PREFERENCES, savedPlan);
    expect(plan.maxEdge).toBe(2048);
    expect(plan.imageFormat).toBe('jpeg');
    expect(plan.enabledSlices).toHaveLength(2);
    expect(plan.enabledSlices.map((s) => [s.yStart, s.yEnd])).toEqual([
      [200, 1400],
      [2800, 4000],
    ]);
  });

  it('throws a clear error when every slice is disabled', () => {
    const allDisabled: CaptureSlicePlan = {
      captureId: 'cap-1',
      preset: 'original',
      customMaxEdge: 1568,
      cropTop: 0,
      cropBottom: 4500,
      cutPoints: [],
      disabledIndexes: [0],
      imageFormat: 'png',
      jpegQuality: 0.92,
      updatedAt: Date.now(),
    };

    expect(() => resolvePastePlan(sampleCapture, DEFAULT_PREFERENCES, allDisabled)).toThrow(
      '至少保留一张切片',
    );
  });

  it('supports original and custom presets cleanly', () => {
    const originalPlan = resolvePastePlan(sampleCapture, {
      ...DEFAULT_PREFERENCES,
      defaultPreset: 'original',
    });
    expect(originalPlan.maxEdge).toBeNull();
    expect(originalPlan.enabledSlices).toHaveLength(1);

    const customPlan = resolvePastePlan(sampleCapture, {
      ...DEFAULT_PREFERENCES,
      defaultPreset: 'custom',
      customMaxEdge: 1000,
    });
    expect(customPlan.maxEdge).toBe(1000);
    expect(customPlan.enabledSlices).toHaveLength(4);
  });
});
