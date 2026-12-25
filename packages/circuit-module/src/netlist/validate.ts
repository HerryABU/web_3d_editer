export function validateNetlist(netlist: string): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const lines = netlist.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('*'));
  if (!lines.length) errors.push('empty netlist');
  if (!lines.some((l) => l.startsWith('.op') || l.startsWith('.tran') || l.startsWith('.ac') || l.startsWith('.dc'))) {
    errors.push('missing analysis directive (.op / .tran / .ac / .dc)');
  }
  if (!lines.some((l) => /^[VI]/i.test(l))) errors.push('missing voltage/current source');
  return { ok: errors.length === 0, errors };
}
