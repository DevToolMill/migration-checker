export const samples = {
  duplicate: [
    "Duplicate column",
    "ALTER TABLE accounts\n  ADD COLUMN plan text;",
    "ALTER TABLE accounts\n  ADD COLUMN plan integer;",
  ],
  rename: [
    "Rename and index",
    "ALTER TABLE accounts RENAME COLUMN plan TO tier;",
    "CREATE INDEX by_plan ON accounts (plan);",
  ],
  independent: [
    "Independent changes",
    "ALTER TABLE accounts ADD COLUMN plan text;",
    "ALTER TABLE accounts ADD COLUMN region integer;",
  ],
  order: [
    "Default changes",
    "ALTER TABLE accounts ALTER plan SET DEFAULT 'free';",
    "ALTER TABLE accounts ALTER plan DROP DEFAULT;",
  ],
};
export const rules = {
  M01: [
    "Two definitions compete for the same name",
    "Choose one definition and coordinate a single creation. Even identical creates can fail twice.",
  ],
  M02: [
    "A change needs a name removed by the other branch",
    "Move dependent work before removal or update references to the new name.",
  ],
  M03: [
    "The order of changes may alter the result",
    "Agree on a final definition and test the intended order and reverse order.",
  ],
};
