import { KEY_NAMES, ScaleDef, derivePatternFromIntervals } from './utils/tercaEngine';

export type PresetNoteKey = (typeof KEY_NAMES)[number];
export type PresetIntervalsMap = Record<PresetNoteKey, number>;

export interface BuiltInPreset {
  id: string;
  name: string;
  intervals: PresetIntervalsMap;
}

export interface BuiltinPresetOverride {
  label: string;
  intervals: number[];
}

export const BUILTIN_PRESETS: readonly BuiltInPreset[] = [
  {
    id: 'builtin-durska-i-molska',
    name: 'Durska i Molska',
    intervals: {
      C: 4,
      'C#': 3,
      D: 3,
      'D#': 4,
      E: 3,
      F: 4,
      'F#': 3,
      G: 4,
      'G#': 3,
      A: 4,
      'A#': 3,
      H: 3,
    },
  },
  {
    id: 'builtin-harmonska',
    name: 'Harmonska',
    intervals: {
      C: 4,
      'C#': 4,
      D: 3,
      'D#': 4,
      E: 3,
      F: 3,
      'F#': 3,
      G: 4,
      'G#': 4,
      A: 3,
      'A#': 3,
      H: 3,
    },
  },
  {
    id: 'builtin-srbski',
    name: 'Srbski',
    intervals: {
      C: -5,
      'C#': -3,
      D: -3,
      'D#': -3,
      E: -4,
      F: -3,
      'F#': -3,
      G: -3,
      'G#': -4,
      A: -3,
      'A#': -4,
      H: -4,
    },
  },
];

export function presetToIntervalArray(intervals: PresetIntervalsMap): number[] {
  return KEY_NAMES.map((note) => intervals[note] ?? 0);
}

export function builtinPresetToScaleDef(
  preset: BuiltInPreset,
  override?: BuiltinPresetOverride,
  noteLabel = 'Korekcija +/-'
): ScaleDef {
  const intervalArr = override?.intervals?.length === 12
    ? [...override.intervals]
    : presetToIntervalArray(preset.intervals);

  return {
    id: preset.id,
    label: override?.label?.trim() || preset.name,
    pattern: derivePatternFromIntervals(intervalArr),
    intervals: intervalArr,
    note: noteLabel,
    custom: true,
    recordId: preset.id,
  };
}

const BUILTIN_OVERRIDES_KEY = 'coceski-terca-builtin-overrides-v1';
const HIDDEN_BUILTINS_KEY = 'coceski-terca-hidden-builtins-v1';

export function loadBuiltinOverrides(): Record<string, BuiltinPresetOverride> {
  try {
    const raw = localStorage.getItem(BUILTIN_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, BuiltinPresetOverride> = {};
    Object.entries(parsed).forEach(([k, val]) => {
      if (!val || typeof val !== 'object') return;
      const item = val as Record<string, unknown>;
      if (
        typeof item.label === 'string' &&
        Array.isArray(item.intervals) &&
        item.intervals.length === 12 &&
        item.intervals.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= -12 && n <= 12)
      ) {
        clean[k] = { label: item.label, intervals: item.intervals };
      }
    });
    return clean;
  } catch {
    return {};
  }
}

export function saveBuiltinOverrides(overrides: Record<string, BuiltinPresetOverride>): void {
  try {
    localStorage.setItem(BUILTIN_OVERRIDES_KEY, JSON.stringify(overrides));
  } catch {
    // ignore
  }
}

export function loadHiddenBuiltins(): string[] {
  try {
    const raw = localStorage.getItem(HIDDEN_BUILTINS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveHiddenBuiltins(ids: string[]): void {
  try {
    localStorage.setItem(HIDDEN_BUILTINS_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}
