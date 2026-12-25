import type { SceneDocument } from '../types/index.ts';

export interface HistoryState<T = SceneDocument> {
  past: T[];
  present: T;
  future: T[];
  label: string;
}

export function createHistory<T>(present: T): HistoryState<T> {
  return { past: [], present, future: [], label: '初始状态' };
}

export function commitHistory<T>(state: HistoryState<T>, next: T, label: string, limit = 80): HistoryState<T> {
  if (next === state.present) return state;
  return {
    past: [...state.past, state.present].slice(-limit),
    present: next,
    future: [],
    label,
  };
}

export function undoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (!state.past.length) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
    label: '撤销',
  };
}

export function redoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (!state.future.length) return state;
  const next = state.future[0];
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
    label: '重做',
  };
}
