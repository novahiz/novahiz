import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { detectDestructive, isConfirmedDestructive } from "../src/destructive.ts";

describe("destructive: détection des commandes qui détruisent des données", () => {
  test("DELETE SQL confirmé en production", () => {
    const command = 'npx supabase db query --remote --yes "delete from public.reservations where id=\'x\'"';
    const signal = detectDestructive(command);
    assert.equal(signal.destructive, true);
    assert.equal(signal.kind, "sql");
    assert.equal(signal.confirmed, true);
    assert.equal(isConfirmedDestructive(command), true);
  });

  test("TRUNCATE et DROP sont détectés", () => {
    for (const command of [
      "psql -c 'truncate table public.users' --yes",
      'npx supabase db query --remote --yes "drop table public.test"',
      'npx supabase db query --remote --yes "alter table public.x drop column y"'
    ]) {
      assert.equal(detectDestructive(command).destructive, true, command);
    }
  });

  test("DELETE Admin API via curl", () => {
    const command = "curl -X DELETE https://project.supabase.co/auth/v1/admin/users/123 -H 'apikey: x'";
    assert.equal(detectDestructive(command).kind, "http");
  });

  test("une lecture n'est jamais destructive", () => {
    for (const command of [
      'npx supabase db query --remote --read-only "select * from public.users"',
      "git status",
      "Get-ChildItem -Recurse",
      "node scripts/diagnostiquer-signup.mjs"
    ]) {
      assert.equal(detectDestructive(command).destructive, false, command);
    }
  });

  test("un select qui contient le mot delete n'est pas détecté", () => {
    const command = 'npx supabase db query --remote --read-only "select deleted_at from public.users"';
    assert.equal(detectDestructive(command).destructive, false);
  });

  test("sans flag de confirmation, la commande reste gatee mais pas marquee confirmee", () => {
    const command = 'npx supabase db query --remote "delete from public.reservations"';
    const signal = detectDestructive(command);
    assert.equal(signal.destructive, true);
    assert.equal(signal.confirmed, false);
    assert.equal(isConfirmedDestructive(command), false);
  });
});
