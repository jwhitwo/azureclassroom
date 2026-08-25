import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import yaml from "js-yaml";
import { validateClassroom } from "../tools/classroom.mjs";

const root = resolve(import.meta.dirname, "..");

function example() {
  return yaml.load(
    readFileSync(join(root, "examples", "classroom.yaml"), "utf8"),
    { schema: yaml.JSON_SCHEMA },
  );
}

test("example classroom is valid", () => {
  assert.doesNotThrow(() => validateClassroom(example()));
});

test("duplicate accounts are rejected across roles", () => {
  const classroom = example();
  classroom.staff.teachingAssistants.push(classroom.students[0].email);
  assert.throws(
    () => validateClassroom(classroom),
    /duplicate person account/,
  );
});

test("default location must be allowed", () => {
  const classroom = example();
  classroom.azure.allowedLocations = ["westus2"];
  assert.throws(
    () => validateClassroom(classroom),
    /azure\.location must also appear/,
  );
});

test("unknown fields are rejected", () => {
  const classroom = example();
  classroom.cost.hardLimit = true;
  assert.throws(() => validateClassroom(classroom), /hardLimit/);
});

test("generator has syntactically valid JavaScript", () => {
  const html = readFileSync(join(root, "generator", "index.html"), "utf8");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new Function(scripts[0][1]));
});

test("student budget alerts must notify the student", () => {
  const classroom = example();
  classroom.cost.alerts[0].notify = ["staff"];
  assert.throws(() => validateClassroom(classroom), /must contain/);
});

test("classroom terms are limited to one year", () => {
  const classroom = example();
  classroom.term.endsOn = "2028-01-01";
  assert.throws(() => validateClassroom(classroom), /longer than 366 days/);
});
