export class ImportRegistry {
  private statements = new Set<string>();

  add(statement: string): void {
    this.statements.add(statement.trim());
  }

  addAll(statements: string[]): void {
    for (const s of statements) this.add(s);
  }

  list(): string[] {
    return [...this.statements].sort();
  }
}
