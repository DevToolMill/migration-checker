export type Input = { name: string; sql: string };
export type SourceRef = {
  side: "A" | "B";
  relativeFile: string;
  statement: number;
  line: number;
  column: number;
  startByte: number;
  endByte: number;
};
export type Target = {
  objectKind: "relation" | "column" | "constraint";
  schema: string;
  table: string;
  column?: string;
};
export type Operation = {
  target: Target;
  source: SourceRef;
  kind: "read" | "write" | "create" | "remove";
  position: number;
  conditional: boolean;
  type: string;
  signature: string;
  rename?: string;
};
export type Finding = {
  rule: "M01" | "M02" | "M03";
  severity: "conflict" | "review";
  confidence: "medium" | "high";
  target: Target;
  a: SourceRef;
  b: SourceRef;
  changeA: string;
  changeB: string;
  typeA: string;
  typeB: string;
  reason: string;
  fix: string;
  limits: string;
};
export type Coverage = {
  statements: number;
  operations: number;
  skipped: { source: SourceRef; reason: string }[];
};
export type Report = {
  version: 1;
  engineVersion: string;
  dialect: string;
  status: "partial" | "overlap" | "clear";
  counts: { conflicts: number; review: number };
  warnings: string[];
  coverage: { A: Coverage; B: Coverage };
  findings: Finding[];
};
