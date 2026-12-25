import type { SceneDocument } from '../types/index.ts';

export interface HistoryState {
  past: SceneDocument[];
  present: SceneDocument;
  future: SceneDocument[];
  label: string;
}

export function createHistory(scene: SceneDocument): HistoryState {
  return { past: [], present: scene, future: [], label: '初始状态' };
}

export function commitHistory(state: HistoryState, next: SceneDocument, label: string, limit = 80): HistoryState {
  if (next === state.present) return state;
  return {
    past: [...state.past, state.present].slice(-limit),
    present: next,
    future: [],
    label,
  };
}

export function undoHistory(state: HistoryState): HistoryState {
  if (!state.past.length) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
    label: '撤销',
  };
}

export function redoHistory(state: HistoryState): HistoryState {
  if (!state.future.length) return state;
  const next = state.future[0];
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
    label: '重做',
  };
}
