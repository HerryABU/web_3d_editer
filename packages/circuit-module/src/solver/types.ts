export interface CircuitSeries {
  time: number[];
  voltages: Record<string, number[]>;
  currents: Record<string, number[]>;
}

export interface CircuitResult {
  analysis: 'op' | 'tran' | 'ac' | 'dc';
  dcVoltages: Record<string, number>;
  series: CircuitSeries | null;
  frequencies: number[] | null;
  magnitudes: Record<string, number[]> | null;
}
