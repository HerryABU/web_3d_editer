export interface HtmlTag {
  name: string;
  attrs: Record<string, string>;
  children: HtmlTag[];
  text: string;
  selfClosing: boolean;
  start: number;
  end: number;
}

export interface HtmlDocument {
  root: HtmlTag;
  tags: HtmlTag[];
  scripts: HtmlTag[];
  styles: HtmlTag[];
  links: HtmlTag[];
  steps: HtmlTag[];
  diagnostics: string[];
}

export interface CssDeclaration {
  property: string;
  value: string;
}

export interface CssRule {
  selector: string;
  declarations: CssDeclaration[];
  atRule?: string;
  urls: string[];
}

export interface CssDocument {
  rules: CssRule[];
  imports: string[];
  urls: string[];
  diagnostics: string[];
}

export interface JsDocument {
  imports: string[];
  exports: string[];
  symbols: string[];
  diagnostics: string[];
}

export interface SourceBundleSummary {
  html: HtmlDocument;
  css: CssDocument;
  js: JsDocument;
  scriptSources: string[];
  styleSources: string[];
}
