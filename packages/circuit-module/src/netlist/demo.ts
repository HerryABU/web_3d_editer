export const voltageDividerNetlist = `V1 in 0 DC 5
R1 in out 1k
R2 out 0 1k
.op
.end
`;

export const rcStepNetlist = `V1 in 0 PULSE(0 5 0 1n 1n 500u 1m)
R1 in out 1k
C1 out 0 1u
.tran 10u 5m
.end
`;
