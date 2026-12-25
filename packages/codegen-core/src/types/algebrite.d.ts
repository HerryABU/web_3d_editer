declare module 'algebrite' {
  const Algebrite: {
    run(statement: string): string;
    eval(expression: unknown): unknown;
    parse(statement: string): unknown;
    derivative(expression: string, variable: string): unknown;
  };
  export default Algebrite;
}
