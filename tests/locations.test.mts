import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { employeeSchema, readEmployeePayload } from "../lib/employee-input.ts";
import {
  actorMembershipScope,
  assignedLocationIds,
  assignedToLocation,
  locationNamesLabel,
  membershipAtLocationWhere,
  membershipLocationWhere,
  mergeScopedLocationIds,
  overlapsLocations,
  primaryLocationId,
  resolveLocationIds,
} from "../lib/membership-locations.ts";

const kitchen = { locationId: "kitchen", locations: [] as { locationId: string }[] };
const both = {
  locationId: "kitchen",
  locations: [{ locationId: "kitchen" }, { locationId: "pogon" }],
};

test("join table rows win and an empty join table falls back to the primary locationId", () => {
  assert.deepEqual(assignedLocationIds(kitchen), ["kitchen"]);
  assert.deepEqual(assignedLocationIds(both), ["kitchen", "pogon"]);
  assert.deepEqual(assignedLocationIds({ locationId: null, locations: [] }), []);
  assert.equal(assignedToLocation(kitchen, "kitchen"), true);
  assert.equal(assignedToLocation(kitchen, "pogon"), false);
  assert.equal(assignedToLocation(both, "pogon"), true);
  assert.equal(overlapsLocations(both, ["pogon"]), true);
  assert.equal(overlapsLocations(kitchen, ["pogon"]), false);
});

test("locationIds stay backwards compatible with a single locationId", () => {
  assert.deepEqual(resolveLocationIds({ locationId: "kitchen" }), ["kitchen"]);
  assert.deepEqual(resolveLocationIds({ locationIds: ["pogon", "kitchen", "pogon"], locationId: "ignored" }), ["pogon", "kitchen"]);
  assert.equal(primaryLocationId(["kitchen", "pogon"]), "kitchen");
  assert.equal(locationNamesLabel([{ id: "kitchen", name: "Zap Kitchen and Bar" }, { id: "pogon", name: "Pogon" }]), "Zap Kitchen and Bar, Pogon");
});

test("employee schema accepts one or more locations and still accepts locationId alone", () => {
  const base = {
    fullName: "Ana Horvat",
    email: "",
    phone: "",
    jobTitle: "Konobar",
    role: "EMPLOYEE",
    contractType: "",
    startedOn: "",
    endedOn: "",
    salary: "",
    pin: "1234",
    status: "ACTIVE",
  };
  assert.equal(employeeSchema.safeParse({ ...base, locationId: "kitchen" }).success, true);
  assert.equal(employeeSchema.safeParse({ ...base, locationIds: ["kitchen", "pogon"] }).success, true);
  assert.equal(employeeSchema.safeParse({ ...base, locationId: "", locationIds: [] }).success, false);
  const payload = readEmployeePayload({ ...base, locationIds: ["kitchen", "pogon"] });
  assert.equal(payload.success, true);
  if (payload.success) assert.deepEqual(payload.data.locationIds, ["kitchen", "pogon"]);
});

test("membership location filters include join-table rows and the primary location fallback", () => {
  assert.deepEqual(membershipAtLocationWhere("pogon"), {
    OR: [
      { locations: { some: { locationId: { in: ["pogon"] } } } },
      { AND: [{ locations: { none: {} } }, { locationId: { in: ["pogon"] } }] },
    ],
  });
  assert.deepEqual(membershipLocationWhere(["kitchen", "pogon"]).OR?.[0], {
    locations: { some: { locationId: { in: ["kitchen", "pogon"] } } },
  });
  assert.deepEqual(actorMembershipScope({ managesAllLocations: true, locationIds: ["kitchen"] }), {});
  assert.deepEqual(actorMembershipScope({ managesAllLocations: false, locationIds: [] }), { id: "___none___" });
});

test("manual multi-location SQL matches the migration checksum and backfills safely", () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261219130000_employee_multi_locations/migration.sql", import.meta.url));
  const manual = readFileSync(new URL("../prisma/manual/20261219130000_employee_multi_locations.sql", import.meta.url), "utf8");
  const checksum = createHash("sha256").update(migration).digest("hex");
  assert.match(manual, new RegExp(checksum));
  assert.match(manual, /CREATE TABLE IF NOT EXISTS "MembershipLocation"/);
  assert.match(manual, /ON CONFLICT \("membershipId", "locationId"\) DO NOTHING/);
  assert.match(manual, /ALTER TABLE "MembershipLocation" ENABLE ROW LEVEL SECURITY;/);
  assert.doesNotMatch(manual, /CREATE POLICY/i);
  assert.doesNotMatch(manual, /FORCE ROW LEVEL SECURITY/i);
  assert.doesNotMatch(manual, /INSERT INTO "User"/i);
  assert.doesNotMatch(manual, /INSERT INTO "Location"/i);
});

test("managers keep locations outside their scope when saving an employee", () => {
  assert.deepEqual(
    mergeScopedLocationIds(["kitchen"], ["kitchen", "pogon"], { managesAllLocations: false, locationIds: ["kitchen"] }),
    ["kitchen", "pogon"],
  );
  assert.deepEqual(
    mergeScopedLocationIds(["kitchen", "pogon"], ["kitchen"], { managesAllLocations: true, locationIds: [] }),
    ["kitchen", "pogon"],
  );
});
