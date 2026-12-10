import assert from "node:assert/strict";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

import { evaluateGate } from "../src/gate.ts";
import { loadSpec } from "../src/spec.ts";
import {
  fingerprintOf,
  lookupCommit,
  mandatorySkills,
  readCommit,
  validateSelection,
  writeCommit
} from "../src/skill-commit.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const spec = loadSpec(repoRoot);

function tempHome(): string {
  return mkdtempSync(join(tmpdir(), "novahiz-skill-commit-"));
}

test("fingerprintOf est déterministe et discriminante", () => {
  assert.equal(fingerprintOf("texte réécrit"), fingerprintOf("texte réécrit"));
  assert.notEqual(fingerprintOf("texte réécrit"), fingerprintOf("autre texte"));
  assert.match(fingerprintOf("x"), /^[0-9a-f]{20}$/);
});

test("mandatorySkills vient des règles, pas des roadmaps", () => {
  const mandatory = mandatorySkills(spec);
  assert.ok(mandatory.has("novahiz-supabase"));
  assert.ok(mandatory.has("novahiz-skill-craft"));
});

test("validateSelection refuse l'écart d'une skill obligatoire", () => {
  const mandatory = mandatorySkills(spec);
  const target = [...mandatory][0];
  const result = validateSelection(
    { selected: ["novahiz-supabase"], dropped: [{ skill: target, reason: "pas utile" }] },
    spec
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.errors.some((error) => error.includes(target)));
});

test("validateSelection exige une raison non vide", () => {
  const result = validateSelection({ selected: ["novahiz-supabase"], dropped: [{ skill: "novahiz-plan", reason: "  " }] }, spec);
  assert.equal(result.ok, false);
});

test("commit : lecture scoped par session et empreinte, TTL respecté", () => {
  const home = tempHome();
  try {
    const now = Date.now();
    const entry = writeCommit(
      home,
      {
        session: "session-a",
        fingerprint: "fp-1",
        selected: ["novahiz-supabase"],
        dropped: [],
        categories: ["general"]
      },
      now
    );
    assert.equal(readCommit(home, "session-a", "fp-1", now + 1000)?.expiresAt, entry.expiresAt);
    assert.equal(readCommit(home, "session-b", "fp-1", now + 1000), null);
    assert.equal(readCommit(home, "session-a", "fp-2", now + 1000), null);
    // P4 : la duree de vie couvre une longue tache, la borne reste ferme.
    assert.ok(readCommit(home, "session-a", "fp-1", now + 2 * 60 * 60 * 1000));
    assert.equal(readCommit(home, "session-a", "fp-1", now + 13 * 60 * 60 * 1000), null);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("P4 : un commit expire ou hors categorie est nomme, pas ignore en silence", () => {
  const home = tempHome();
  try {
    const now = Date.now();
    writeCommit(home, {
      session: "session-p4",
      fingerprint: "fp-p4",
      selected: ["novahiz-supabase"],
      dropped: [],
      categories: ["design-ui"]
    });
    const expiredLookup = lookupCommit(home, "session-p4", "fp-p4", now + 13 * 60 * 60 * 1000);
    assert.equal(expiredLookup.state, "expired");
    assert.match(String(expiredLookup.detail), /expired/i);

    const otherCategories = lookupCommit(home, "session-p4", "fp-p4", now + 1000, undefined, {
      categories: ["security"]
    });
    assert.equal(otherCategories.state, "categories-changed");
    assert.match(String(otherCategories.detail), /design-ui/);

    const sameCategories = lookupCommit(home, "session-p4", "fp-p4", now + 1000, undefined, {
      categories: ["design-ui"]
    });
    assert.equal(sameCategories.state, "valid");

    assert.equal(lookupCommit(home, "autre-session", "fp-p4", now + 1000).state, "missing");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("le gate applique la sélection : advisory écartée, règle conservée", () => {
  const mandatory = mandatorySkills(spec);
  const general = spec.categories.find((category) => category.id === "general");
  assert.ok(general);
  const advisory = (general.roadmap?.steps ?? [])
    .flatMap((step) => step.requireSkills ?? [])
    .find((skill) => !mandatory.has(skill));
  assert.ok(advisory, "la catégorie general doit contenir au moins une skill advisory");

  const base = {
    tool: "edit" as const,
    filePath: join(repoRoot, "src", "probe.ts"),
    content: "x".repeat(400),
    tier: "full" as const,
    categories: ["general"],
    loadedSkills: [],
    installedSkills: new Set<string>(),
    installedIndexAvailable: true,
    spec
  };
  const withoutCommit = evaluateGate(base);
  assert.ok(withoutCommit.requiredSkills.includes(advisory));

  const withCommit = evaluateGate({
    ...base,
    skillCommit: {
      session: "session-a",
      fingerprint: "fp-1",
      selected: [...mandatory],
      dropped: [{ skill: advisory, reason: "étape advisory sans rapport avec ce correctif" }],
      categories: ["general"],
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString()
    }
  });
  assert.ok(!withCommit.requiredSkills.includes(advisory));
  assert.ok(withCommit.reasons.some((reason) => reason.includes("skill selection applied")));
});

test("une skill advisory omise exige une raison dans dropped", () => {
  const mandatory = mandatorySkills(spec);
  const general = spec.categories.find((category) => category.id === "general");
  assert.ok(general);
  const advisory = [...new Set((general.roadmap?.steps ?? [])
    .flatMap((step) => step.requireSkills ?? [])
    .filter((skill) => !mandatory.has(skill)))];
  assert.ok(advisory.length > 0);

  const withoutReason = validateSelection(
    { selected: [...mandatory], categories: ["general"], dropped: [] },
    spec
  );
  assert.equal(withoutReason.ok, false);
  if (!withoutReason.ok) {
    assert.ok(withoutReason.errors.some((error) => advisory.some((skill) => error.includes(skill))));
  }

  const withReason = validateSelection(
    {
      selected: [...mandatory],
      categories: ["general"],
      dropped: advisory.map((skill) => ({ skill, reason: "étape sans rapport avec ce correctif" }))
    },
    spec
  );
  assert.equal(withReason.ok, true, JSON.stringify(withReason));
});

test("P3 : une raison n'est exigee que pour les skills reellement proposees", () => {
  const mandatory = mandatorySkills(spec);
  const general = spec.categories.find((category) => category.id === "general");
  assert.ok(general);
  const advisory = [...new Set((general.roadmap?.steps ?? [])
    .flatMap((step) => step.requireSkills ?? [])
    .filter((skill) => !mandatory.has(skill)))];
  assert.ok(advisory.length > 0, "la categorie general doit proposer au moins une skill advisory");

  // Un sous-ensemble vide est propose : aucune raison n'est exigee.
  const narrowed = validateSelection(
    { selected: [...mandatory], categories: ["general"], dropped: [] },
    spec,
    undefined,
    { proposed: [] }
  );
  assert.equal(narrowed.ok, true, JSON.stringify(narrowed));

  // Une skill proposee et non selectionnee reste bloquante.
  const stillRequired = validateSelection(
    { selected: [...mandatory], categories: ["general"], dropped: [] },
    spec,
    undefined,
    { proposed: advisory }
  );
  assert.equal(stillRequired.ok, false);
  if (!stillRequired.ok) {
    assert.ok(stillRequired.errors.some((error) => error.includes(advisory[0])));
  }

  // Un identifiant hors du set advisory de la categorie est refuse : le
  // resolveur ne peut pas servir a blanchir une skill inventee.
  const invented = validateSelection(
    { selected: [...mandatory], categories: ["general"], dropped: [] },
    spec,
    undefined,
    { proposed: ["novahiz-inventee"] }
  );
  assert.equal(invented.ok, false);
  if (!invented.ok) assert.ok(invented.errors.some((error) => error.includes("novahiz-inventee")));

  // Sans `proposed`, la regle historique reste stricte (compatibilite).
  const legacy = validateSelection({ selected: [...mandatory], categories: ["general"], dropped: [] }, spec);
  assert.equal(legacy.ok, false);
});

test("P3 : un commit ecrit avec proposed reste lisible et valide", () => {
  const home = tempHome();
  try {
    const mandatory = mandatorySkills(spec);
    const general = spec.categories.find((category) => category.id === "general");
    assert.ok(general);
    const advisory = (general.roadmap?.steps ?? [])
      .flatMap((step) => step.requireSkills ?? [])
      .find((skill) => !mandatory.has(skill));
    assert.ok(advisory);
    const fingerprint = fingerprintOf("correctif cible P3");
    const entry = writeCommit(home, {
      session: "session-p3",
      fingerprint,
      selected: [...mandatory],
      dropped: [],
      categories: ["general"],
      proposed: [advisory]
    });
    assert.deepEqual(entry.proposed, [advisory]);
    // readCommit revalide avec le proposed de l'entree : la skill proposee est
    // omise sans raison, l'entree doit donc etre rejetee (fail-closed).
    assert.equal(readCommit(home, "session-p3", fingerprint, Date.now(), spec), null);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("un commit future-daté est ignoré", () => {
  const home = mkdtempSync(join(tmpdir(), "novahiz-skill-commit-future-"));
  try {
    const now = Date.now();
    writeCommit(
      home,
      {
        session: "default",
        fingerprint: "fp-future",
        selected: ["novahiz-supabase"],
        dropped: [],
        categories: []
      },
      now + 60 * 60 * 1000
    );
    assert.equal(readCommit(home, "default", "fp-future", now), null);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("sans commit valide, le gate reste fail-closed", () => {
  const result = evaluateGate({
    tool: "edit",
    filePath: join(repoRoot, "src", "probe.ts"),
    content: "x".repeat(400),
    tier: "full",
    categories: ["general"],
    loadedSkills: [],
    installedSkills: new Set<string>(),
    installedIndexAvailable: true,
    skillCommit: null,
    spec
  });
  assert.equal(result.allow, false);
  assert.ok(result.requiredSkills.length > 0);
  assert.ok(!result.reasons.some((reason) => reason.includes("skill selection applied")));
});
