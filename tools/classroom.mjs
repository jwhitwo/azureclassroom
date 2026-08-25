#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import process from "node:process";
import readline from "node:readline/promises";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import yaml from "js-yaml";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const schema = JSON.parse(
  readFileSync(join(root, "schema", "classroom.schema.json"), "utf8"),
);
const ajv = new Ajv({ allErrors: true, strict: true });
addFormats(ajv);
const validateSchema = ajv.compile(schema);

function displayPath(instancePath) {
  return instancePath
    ? instancePath.replaceAll("/", ".").replace(/^\./, "")
    : "classroom";
}

export function loadClassroom(file) {
  let document;
  try {
    document = yaml.load(readFileSync(file, "utf8"), {
      filename: file,
      schema: yaml.JSON_SCHEMA,
    });
  } catch (error) {
    throw new Error(`Unable to read ${file}: ${error.message}`);
  }

  validateClassroom(document);
  return document;
}

export function validateClassroom(document) {
  const errors = [];
  if (!validateSchema(document)) {
    errors.push(
      ...validateSchema.errors.map(
        (error) =>
          `${displayPath(error.instancePath)} ${error.message}${
            error.params?.additionalProperty
              ? ` (${error.params.additionalProperty})`
              : ""
          }`,
      ),
    );
  }

  if (!document || typeof document !== "object") {
    throw new Error(`Classroom validation failed:\n- ${errors.join("\n- ")}`);
  }

  if (
    document.azure?.location &&
    !document.azure.allowedLocations?.includes(document.azure.location)
  ) {
    errors.push("azure.location must also appear in azure.allowedLocations");
  }

  if (
    document.term?.startsOn &&
    document.term?.endsOn &&
    document.term.startsOn >= document.term.endsOn
  ) {
    errors.push("term.endsOn must be later than term.startsOn");
  }
  if (document.term?.startsOn && document.term?.endsOn) {
    const duration =
      (Date.parse(document.term.endsOn) - Date.parse(document.term.startsOn)) /
      86_400_000;
    if (duration > 366) {
      errors.push("a classroom term cannot be longer than 366 days");
    }
  }

  addDuplicateErrors(
    errors,
    document.students?.map((student) => student.id),
    "student id",
  );
  addDuplicateErrors(
    errors,
    document.students?.map((student) => student.email.toLowerCase()),
    "student email",
  );
  addDuplicateErrors(
    errors,
    document.cost?.alerts?.map((alert) => alert.percent),
    "budget alert percent",
  );

  const people = [
    ...(document.staff?.faculty ?? []),
    ...(document.staff?.teachingAssistants ?? []),
    ...(document.students?.map((student) => student.email) ?? []),
  ].map((email) => email.toLowerCase());
  addDuplicateErrors(errors, people, "person account");

  if (errors.length) {
    throw new Error(`Classroom validation failed:\n- ${errors.join("\n- ")}`);
  }
}

function addDuplicateErrors(errors, values, label) {
  if (!values) return;
  const seen = new Set();
  const duplicates = new Set();
  for (const value of values) {
    if (seen.has(value)) duplicates.add(value);
    seen.add(value);
  }
  if (duplicates.size) {
    errors.push(`duplicate ${label}: ${[...duplicates].join(", ")}`);
  }
}

function runAz(arguments_, options = {}) {
  try {
    return execFileSync("az", arguments_, {
      cwd: root,
      encoding: "utf8",
      stdio: options.inherit ? "inherit" : ["ignore", "pipe", "pipe"],
    })?.trim();
  } catch (error) {
    const detail = error.stderr?.trim() || error.message;
    throw new Error(`Azure CLI failed: ${detail}`);
  }
}

function verifyAzureAccess(config) {
  try {
    runAz(["version", "--output", "none"]);
  } catch {
    throw new Error(
      "Azure CLI is required. Install it from https://aka.ms/installazurecliwindows",
    );
  }

  try {
    return runAz([
      "account",
      "show",
      "--subscription",
      config.azure.subscriptionId,
      "--query",
      "name",
      "--output",
      "tsv",
    ]);
  } catch {
    throw new Error(
      `Sign in with 'az login' and confirm that you can access subscription ${config.azure.subscriptionId}.`,
    );
  }
}

function resolveUser(email) {
  try {
    return runAz([
      "ad",
      "user",
      "show",
      "--id",
      email,
      "--query",
      "id",
      "--output",
      "tsv",
    ]);
  } catch {
    const escapedEmail = email.replaceAll("'", "''");
    const filter = [
      `userPrincipalName eq '${escapedEmail}'`,
      `mail eq '${escapedEmail}'`,
      `otherMails/any(address:address eq '${escapedEmail}')`,
    ].join(" or ");
    const url =
      "https://graph.microsoft.com/v1.0/users" +
      "?$count=true&$select=id,userPrincipalName,mail,otherMails" +
      `&$filter=${encodeURIComponent(filter)}`;

    let matches;
    try {
      const response = JSON.parse(
        runAz([
          "rest",
          "--method",
          "get",
          "--url",
          url,
          "--headers",
          "ConsistencyLevel=eventual",
          "--output",
          "json",
        ]),
      );
      matches = response.value ?? [];
    } catch (error) {
      throw new Error(
        `Unable to search Microsoft Entra ID for '${email}': ${error.message}`,
      );
    }

    if (matches.length === 1) return matches[0].id;
    if (matches.length > 1) {
      throw new Error(
        `Account '${email}' matched more than one Microsoft Entra user. Use the exact user principal name instead.`,
      );
    }
    throw new Error(
      `Microsoft Entra user '${email}' was not found by principal name or email. Check the address and ensure the account exists in this tenant.`,
    );
  }
}

function firstOfMonth(date) {
  return `${date.slice(0, 7)}-01T00:00:00Z`;
}

function lastOfMonth(date) {
  const [year, month] = date.split("-").map(Number);
  const day = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${date.slice(0, 7)}-${String(day).padStart(2, "0")}T23:59:59Z`;
}

function createParameters(config) {
  const facultyPrincipalIds = config.staff.faculty.map((email) =>
    resolveUser(email),
  );
  const teachingAssistantPrincipalIds = config.staff.teachingAssistants.map(
    (email) => resolveUser(email),
  );
  const students = config.students.map((student) => ({
    ...student,
    budget: student.budget ?? config.cost.perStudentBudget,
    principalId: resolveUser(student.email),
  }));

  return {
    $schema:
      "https://schema.management.azure.com/schemas/2019-04-01/deploymentParameters.json#",
    contentVersion: "1.0.0.0",
    parameters: {
      classroomName: { value: config.metadata.name },
      displayName: { value: config.metadata.displayName },
      location: { value: config.azure.location },
      allowedLocations: { value: config.azure.allowedLocations },
      allowedResourceTypes: { value: config.resources.allowedTypes },
      students: { value: students },
      facultyPrincipalIds: { value: facultyPrincipalIds },
      teachingAssistantPrincipalIds: {
        value: teachingAssistantPrincipalIds,
      },
      staffEmails: {
        value: [
          ...config.staff.faculty,
          ...config.staff.teachingAssistants,
        ],
      },
      budgetAlerts: {
        value: config.cost.alerts.map((alert) => ({
          percent: alert.percent,
          notifyStaff: alert.notify.includes("staff"),
        })),
      },
      classroomBudgetAmount: {
        value: students.reduce((total, student) => total + student.budget, 0),
      },
      budgetStartDate: { value: firstOfMonth(config.term.startsOn) },
      budgetEndDate: { value: lastOfMonth(config.term.endsOn) },
    },
  };
}

function withParameters(config, action) {
  const directory = mkdtempSync(join(tmpdir(), "azure-classroom-"));
  const parameterFile = join(directory, "parameters.json");
  try {
    writeFileSync(
      parameterFile,
      `${JSON.stringify(createParameters(config), null, 2)}\n`,
    );
    return action(parameterFile);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function showStackResourceGroupDeletes(config, stackName) {
  let stack;
  try {
    stack = JSON.parse(
      runAz([
        "stack",
        "sub",
        "show",
        "--name",
        stackName,
        "--subscription",
        config.azure.subscriptionId,
        "--output",
        "json",
      ]),
    );
  } catch (error) {
    if (/ResourceNotFound|could not be found|was not found/i.test(error.message)) {
      return;
    }
    throw error;
  }

  const expected = new Set([
    `rg-${config.metadata.name}-staff`.toLowerCase(),
    ...config.students.map(
      (student) => `rg-${config.metadata.name}-${student.id}`.toLowerCase(),
    ),
  ]);
  const managedGroups = (stack.properties?.resources ?? [])
    .map((resource) =>
      resource.id.match(/\/resourceGroups\/([^/]+)$/i)?.[1]?.toLowerCase(),
    )
    .filter(Boolean);
  const removed = managedGroups.filter(
    (group) =>
      group.startsWith(`rg-${config.metadata.name}-`) && !expected.has(group),
  );

  if (removed.length) {
    console.warn(
      "\nWARNING: Deployment-stack update will delete these resource groups and everything in them:",
    );
    for (const group of removed) console.warn(`  - ${group}`);
    console.warn("");
  }
}

async function confirmDestroy(classroomName) {
  if (!process.stdin.isTTY) {
    throw new Error("Use --yes to confirm destruction in a non-interactive shell.");
  }
  const prompt = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const answer = await prompt.question(
    `Type '${classroomName}' to remove the classroom and all managed resources: `,
  );
  prompt.close();
  if (answer !== classroomName) {
    throw new Error("Destruction cancelled; the classroom name did not match.");
  }
}

async function main() {
  const [, , command = "validate", file = "classroom.yaml", ...flags] =
    process.argv;
  const allowedCommands = new Set(["validate", "preview", "deploy", "destroy"]);
  if (!allowedCommands.has(command)) {
    throw new Error(
      `Unknown command '${command}'. Use validate, preview, deploy, or destroy.`,
    );
  }

  const classroomFile = resolve(process.cwd(), file);
  const config = loadClassroom(classroomFile);
  console.log(`Valid classroom: ${config.metadata.displayName}`);

  if (command === "validate") return;

  const subscriptionName = verifyAzureAccess(config);
  console.log(`Azure subscription: ${subscriptionName}`);
  const stackName = `classroom-${config.metadata.name}`;

  if (command === "destroy") {
    if (!flags.includes("--yes")) {
      await confirmDestroy(config.metadata.name);
    }
    runAz(
      [
        "stack",
        "sub",
        "delete",
        "--name",
        stackName,
        "--subscription",
        config.azure.subscriptionId,
        "--action-on-unmanage",
        "deleteAll",
        "--yes",
      ],
      { inherit: true },
    );
    console.log(`Removed Azure Classroom stack: ${stackName}`);
    return;
  }

  withParameters(config, (parameterFile) => {
    const common = [
      "--subscription",
      config.azure.subscriptionId,
      "--location",
      config.azure.location,
      "--template-file",
      join(root, "infra", "main.bicep"),
      "--parameters",
      `@${parameterFile}`,
    ];

    if (command === "preview") {
      showStackResourceGroupDeletes(config, stackName);
      runAz(
        [
          "deployment",
          "sub",
          "what-if",
          "--name",
          stackName,
          ...common,
        ],
        { inherit: true },
      );
      return;
    }

    runAz(
      [
        "stack",
        "sub",
        "create",
        "--name",
        stackName,
        "--action-on-unmanage",
        "deleteAll",
        "--deny-settings-mode",
        "none",
        "--description",
        `Azure Classroom resources for ${config.metadata.displayName}`,
        ...common,
        "--yes",
      ],
      { inherit: true },
    );
    console.log(`Deployed Azure Classroom stack: ${stackName}`);
  });
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  main().catch((error) => {
    console.error(`\nError: ${error.message}`);
    process.exitCode = 1;
  });
}
