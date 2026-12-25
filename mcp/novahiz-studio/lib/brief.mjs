// Adaptive production-complete video brief for Novahiz Studio.
//
// The interview starts with the full set of production questions, then adds
// pointed follow-ups triggered by the answers (vague adjectives, references,
// live shooting, 3D, UI capture, multiple deliverables, rights, approvals).
// Every question states WHY it is asked so the agent can explain it to the
// client instead of firing a form blindly.
//
// The deliverable is a one-page creative brief that the client signs off
// before any composition work starts.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadProject } from "./store.mjs";

const VAGUE = /\b(pop|moderne|pro|professionnel|clean|joli|sympa|super|cool|impactant|premium|original|tendance|feel|feeling)\b/i;

export const QUESTIONS = [
  // 1. Outcome and "why now"
  { id: "outcome", block: "Objectif", prompt: "Qu'est-ce qui doit etre different apres que quelqu'un aura regarde cette video ? Decrivez un changement concret, pas une sensation.", why: "Une video sans effet attendu ne peut pas etre jugeee que goutee.", type: "text", required: true },
  { id: "why_now", block: "Objectif", prompt: "Pourquoi cette video maintenant ? Quel evenement, lancement ou declencheur l'a rendue necessaire ?", why: "Le declencheur fixe le vrai calendrier et les enjeux.", type: "text", required: true },
  { id: "single_objective", block: "Objectif", prompt: "Si cette video ne devait deplacer qu'un seul indicateur ou declencher qu'une seule action, lequel ?", why: "Cinq objectifs en produisent zero ; la priorite decide chaque coupe.", type: "text", required: true },
  { id: "success_metric", block: "Objectif", prompt: "Comment saurez-vous que la video a marche ? (demandes de devis, inscriptions, baisse des tickets support, taux de fin de lecture…)", why: "La mesure devient l'etoile polaire des decisions creatives.", type: "text", required: true },
  { id: "do_nothing", block: "Objectif", prompt: "Que se passe-t-il si vous ne faites rien ?", why: "Teste si le projet a de vrais enjeux et determine le plafond de budget reel.", type: "text", required: false },

  // 2. Audience and message
  { id: "audience", block: "Public", prompt: "Decrivez UNE personne precisse a qui cette video s'adresse (poste, situation, contexte), pas « nos clients ».", why: "Un lecteur unique rend le ton, le rythme et le niveau de detail deterministes.", type: "text", required: true },
  { id: "belief_shift", block: "Public", prompt: "Que croit cette personne aujourd'hui, et que doit-elle croire apres la video ? Quelle objection doit etre levee ?", why: "Le message est un deplacement de croyance, pas une liste de fonctionnalites.", type: "text", required: true },
  { id: "one_sentence", block: "Public", prompt: "Si le spectateur n'oublie qu'une seule phrase, laquelle ? (ecritez-la mot pour mot)", why: "Cette phrase sert de test a chaque plan et a chaque ligne de script.", type: "text", required: true },
  { id: "must_not_believe", block: "Public", prompt: "Y a-t-il une chose que le spectateur ne doit surtout pas en deduire ?", why: "Evite les malentendus coutieux et les affirmations a corriger en post-production.", type: "text", required: false },

  // 3. Format and distribution
  { id: "placement", block: "Diffusion", prompt: "Ou la video sera-t-elle montree ? (site, feed social, pub, salle, reunion commerciale, formation interne)", why: "Le support decide le cadre, le tempo et la presence du son.", type: "text", required: true },
  { id: "viewing_context", block: "Diffusion", prompt: "Dans quelles conditions sera-t-elle regardee : sur telephone, avec le son coupe, en plein ecran, en salle ?", why: "Un lecteur muet sur mobile exige sous-titres et message visuel, pas une voix seule.", type: "single", options: ["mobile muet", "mobile avec son", "ordinateur / site", "ecran de salle", "mixte"], required: true },
  { id: "runtime", block: "Diffusion", prompt: "Quelle duree exacte ou fourchette ? Existe-t-il un plafond dur ?", why: "Un pre-roll de 30 s et un hero de 2 min sont deux montages differents.", type: "text", required: true },
  { id: "versions", block: "Diffusion", prompt: "Faut-il un master seul ou des declinaisons (vertical 9:16, carre 1:1, 15 s, 6 s, miniature) ?", why: "Chaque version est du temps de production reel et doit etre arbitree avant le debut.", type: "text", required: true },
  { id: "shelf_life", block: "Diffusion", prompt: "Combien de temps cette video restera-t-elle en ligne ? Contient-elle des prix, dates ou versions produit qui perimeront ?", why: "Une video durable doit eviter les elements datés et verifier les licences sur la duree.", type: "text", required: false },

  // 4. Direction and references
  { id: "tone", block: "Direction", prompt: "Trois mots pour le ton, et un exemple de ton a ne PAS avoir.", why: "Le contre-exemple define la taste plus vite que les adjectifs.", type: "text", required: true },
  { id: "references", block: "Direction", prompt: "Donnez 2 ou 3 videos de reference (liens ou fichiers) et dites ce que vous retenez de chacune.", why: "Une reference resout en secondes ce qu'une heure d'adjectifs ne peut pas expresser.", type: "text", required: false },
  { id: "anti_reference", block: "Direction", prompt: "Quelle video ou quel style ne voulez-vous ABSOLUMENT pas reproduire, et pourquoi ?", why: "Les interdits evitent une direction entiere avant meme la premiere version.", type: "text", required: false },
  { id: "voice_and_text", block: "Direction", prompt: "Voix off, personnes a l'ecran, texte anime, sous-titres, musique ? Quoi obligatoirement, quoi interdit ?", why: "Chaque choix change le tournage, le mixage et l'accessibilite.", type: "text", required: true },
  { id: "call_to_action", block: "Direction", prompt: "Quelle action unique demandez-vous a la fin, et vers quel lien ou support ?", why: "Une seule action, avec une destination qui existera le jour de la mise en ligne.", type: "text", required: true },

  // 5. Assets, rights, constraints
  { id: "must_haves", block: "Contraintes", prompt: "Elements obligatoires : logo, produit, citation, mention legale, personne, couleur, phrase exacte ?", why: "La liste des must-have evite les aller-retour en fin de montage.", type: "text", required: true },
  { id: "must_avoids", block: "Contraintes", prompt: "Elements interdits : propos, plans, musique, concurrence, donnees confidentielles ?", why: "Les interdits sont moins negociables que les gouts et doivent etre connus avant ecriture.", type: "text", required: false },
  { id: "assets_available", block: "Contraintes", prompt: "Que fournissez-vous deja ? (photos, video, logo, polices, captations, documentation)", why: "Le materiel existant decide du moteur : code, tournage ou reference remixee.", type: "text", required: true },
  { id: "rights", block: "Contraintes", prompt: "Disposez-vous des droits sur les images, musiques, voix et personnes filmees ? Y a-t-il un sous-traitant ou un label a respecter ?", why: "Novahiz refuse les sources non libres et trace les licences ; mieux vaut le savoir avant.", type: "text", required: true },

  // 6. Production logistics
  { id: "production_mode", block: "Production", prompt: "Quel mode de production envisagez-vous : film entierement code, tournage reel, video de reference a remixer, ou mixte ?", why: "Ce choix avale le moteur Studio et les outils a charger.", type: "single", options: ["film code", "tournage reel", "reference a remixer", "mixte", "je ne sais pas encore"], required: true },
  { id: "shooting", block: "Production", prompt: "Si tournage : lieux, intervenants, acces, autorisations et materiel disponible ?", why: "Un lieu inaccessible ou une personne indisponible change le plan avant ecriture.", type: "text", required: false, follows: { production_mode: ["tournage reel", "mixte"] } },
  { id: "three_version", block: "Production", prompt: "La video contient-elle de la 3D / WebGL / Three.js ? Si oui, quelle version de three est installee dans le projet ?", why: "La doctrine novahiz-threejs et sa couche de version verifiee deviennent obligatoires.", type: "text", required: false },

  // 7. Approvals, budget, schedule
  { id: "approver", block: "Validation", prompt: "Qui donne le feu vert final, et qui peut encore mettre son veto en derniere minute ? Nommez UNE personne.", why: "L'approbateur cache est la premiere cause de refonte tardive.", type: "text", required: true },
  { id: "revisions", block: "Validation", prompt: "Combien de rounds de revisions sont inclus, et sous combien de jours ouvrés par round ?", why: "Des revisions illimitees ne sont pas de la generosite, c'est un risque non chiffre.", type: "text", required: true },
  { id: "deadline", block: "Validation", prompt: "Quelle est la date finale des fichiers, et qu'est-ce qui la rend non negociable ?", why: "Une date liee a un evenement se planifie ; une date molle se negocie.", type: "text", required: true },
  { id: "budget", block: "Validation", prompt: "Quelle fourchette de budget est prevue ? Si elle est fixe, qu'est-ce qui peut bouger : duree, versions, tournage, delai ?", why: "Un budget fixe avec tout le reste fixe n'est pas faisable sans arbitrage explicite.", type: "text", required: true }
];

export const FOLLOW_UPS = [
  {
    id: "vague_to_reference",
    when: (answers, question) =>
      ["tone", "outcome", "one_sentence", "anti_reference"].includes(question) &&
      VAGUE.test(String(answers[question] ?? "")),
    prompt: "Votre reponse contient un adjectif general (« pop », « moderne », « premium »…). Donnez UNE video de reference ou un contre-exemple concret : qu'est-ce qui, precisement, doit ressembler a cela ?",
    why: "Un adjectif non converti en reference laisse le systeme deviner le style.",
    type: "text"
  },
  {
    id: "multiple_objectives",
    when: (answers, question) =>
      question === "single_objective" &&
      /(et |puis |aussi |ainsi que|\+|, )/i.test(String(answers[question] ?? "")),
    prompt: "Vous avez liste plusieurs objectifs. Lequel gardez-vous si la video ne pouvait en servir qu'un seul ? Les autres deviendront des benefices secondaires.",
    why: "Forcer un arbitrage unique evite un montage qui dilue le message.",
    type: "text"
  },
  {
    id: "reference_workflow",
    when: (answers, question) =>
      question === "references" && String(answers[question] ?? "").trim().length > 0,
    prompt: "Une reference est fournie : souhaitez-vous que Novahiz la decompose plan par plan (VIDEO.md) pour en reprendre le rythme, le cadrage et la structure avec votre propre contenu ?",
    why: "Active le moteur d'analyse de reference et la verification des droits d'usage.",
    type: "single",
    options: ["oui, analyser la reference", "non, m'inspirer librement"]
  },
  {
    id: "reference_source",
    when: (answers) =>
      String(answers.reference_workflow ?? "").startsWith("oui"),
    prompt: "Quelle est la source de la reference : fichier local ou lien public ? Confirmez que vous avez le droit de l'analyser (aucun plan ni audio ne sera recopie).",
    why: "yt-dlp n'est appele que sur une source dont l'usage est confirme, et rien n'est recopie tel quel.",
    type: "text"
  },
  {
    id: "versions_detail",
    when: (answers, question) =>
      question === "versions" && /(oui|plusieurs|declinaison|vertical|carre|15 s|9:16)/i.test(String(answers[question] ?? "")),
    prompt: "Pour chaque declinaison, donnez le ratio, la duree et le support exact (ex. 9:16 / 15 s / TikTok ; 1:1 / 6 s / banniere).",
    why: "Chaque declinaison est un livrable distinct avec ses propres attributs de composition.",
    type: "text"
  },
  {
    id: "fixed_budget_tradeoff",
    when: (answers, question) =>
      question === "budget" && /(fixe|strict|plafond|ne bouge pas|exact)/i.test(String(answers[question] ?? "")),
    prompt: "Le budget est fixe : quel element est le plus flexible pour tenir le resultat (duree, nombre de versions, tournage, delai) ?",
    why: "Un budget rigide sans flexibilite produit un arbitrage cache ou un echec.",
    type: "text"
  },
  {
    id: "ui_capture",
    when: (answers, question) =>
      question === "assets_available" && /(site|application|interface|page web|dashboard|app)/i.test(String(answers[question] ?? "")),
    prompt: "L'interface ou le site a capter est-il accessible localement ? Faut-il le verifier dans Edge/WebKit avant tournage ?",
    why: "Active la doctrine de verification navigateur alignee sur notre politique Edge/WebKit.",
    type: "single",
    options: ["oui, localement accessible", "non, capture deja fournie", "a confirmer"]
  },
  {
    id: "three_version_followup",
    when: (answers, question) =>
      question === "three_version" && /(oui|webgl|three|3d code)/i.test(String(answers[question] ?? "")),
    prompt: "Quelle version de three est installee dans le projet (package.json / lockfile) ? La couche verifiee de novahiz-threejs devra correspondre avant d'ecrire la scene.",
    why: "Les API 3D cassent entre versions ; le systeme doit verifier le paquet reel avant de generer du code.",
    type: "text"
  }
];

function briefPath(projectRoot, projectId) {
  const { dir } = loadProject(projectRoot, projectId);
  return join(dir, "brief.json");
}

export function readBrief(projectRoot, projectId) {
  const path = briefPath(projectRoot, projectId);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function writeBrief(projectRoot, projectId, data) {
  writeFileSync(briefPath(projectRoot, projectId), JSON.stringify(data, null, 2) + "\n", "utf8");
  return data;
}

/** Start (or read) the production-complete interview for a studio project. */
export function startBrief(projectRoot, projectId) {
  const existing = readBrief(projectRoot, projectId);
  if (existing) return { ...existing, ...briefStatus(existing), state: "resumed" };
  const brief = {
    projectId,
    level: "production-complete",
    startedAt: new Date().toISOString(),
    answers: {},
    followUps: [],
    answeredCount: 0,
    totalRequired: QUESTIONS.filter((q) => q.required).length
  };
  return { ...writeBrief(projectRoot, projectId, brief), ...briefStatus(brief), state: "started" };
}

function isApplicable(question, answers) {
  if (!question.follows) return true;
  return Object.entries(question.follows).every(([id, allowed]) => allowed.includes(String(answers[id] ?? "")));
}

/** Record one answer and compute the pointed follow-ups it triggers. */
export function answerBrief(projectRoot, projectId, questionId, answer) {
  const brief = readBrief(projectRoot, projectId) ?? startBrief(projectRoot, projectId);
  const known = QUESTIONS.find((q) => q.id === questionId);
  const followUp = FOLLOW_UPS.find((f) => f.id === questionId);
  const spec = known ?? followUp;
  if (!spec) throw new Error(`UNKNOWN_QUESTION: ${questionId}`);

  const text = typeof answer === "string" ? answer.trim() : String(answer ?? "").trim();
  if (spec.type === "single" && spec.options && !spec.options.includes(text)) {
    throw new Error(`INVALID_OPTION: ${questionId} expects one of ${spec.options.join(", ")}`);
  }
  if (known && known.required && text.length === 0) throw new Error(`EMPTY_ANSWER: ${questionId}`);

  brief.answers[questionId] = text;
  brief.answeredCount = Object.keys(brief.answers).length;

  // Follow-ups are evaluated on every answer, deduplicated by id, and never
  // re-added once answered (the client can still change the parent answer).
  const triggered = new Set(brief.followUps.map((f) => f.id));
  for (const candidate of FOLLOW_UPS) {
    if (triggered.has(candidate.id)) continue;
    if (brief.answers[candidate.id] !== undefined) continue;
    if (candidate.when(brief.answers, questionId)) {
      brief.followUps.push({ ...candidate, triggeredBy: questionId });
      triggered.add(candidate.id);
    }
  }
  writeBrief(projectRoot, projectId, brief);
  return { ...brief, ...briefStatus(brief) };
}

export function briefStatus(brief) {
  const answered = new Set(Object.keys(brief.answers));
  const missingRequired = QUESTIONS.filter((q) => q.required && isApplicable(q, brief.answers) && !answered.has(q.id)).map((q) => q.id);
  const pendingFollowUps = brief.followUps.filter((f) => !answered.has(f.id)).map((f) => f.id);
  return {
    ready: missingRequired.length === 0 && pendingFollowUps.length === 0,
    missingRequired,
    pendingFollowUps,
    nextQuestion: missingRequired[0] ?? pendingFollowUps[0] ?? null
  };
}

/** Produce the one-page creative brief for sign-off once the interview is ready. */
export function renderBriefMarkdown(brief) {
  const a = brief.answers;
  const line = (label, value) => `- **${label}** : ${value && value.trim().length > 0 ? value.trim() : "(non renseigne)"}`;
  const blocks = [
    `# Brief creatif — ${brief.projectId}`,
    "",
    `Niveau : ${brief.level} · Genere le ${new Date().toISOString()}`,
    "",
    "## Objectif",
    line("Enjeu / changement attendu", a.outcome),
    line("Pourquoi maintenant", a.why_now),
    line("Objectif unique", a.single_objective),
    line("Mesure de succes", a.success_metric),
    line("Si rien n'est fait", a.do_nothing),
    "",
    "## Public et message",
    line("Spectateur unique", a.audience),
    line("Deplacement de croyance", a.belief_shift),
    line("Phrase unique a retenir", a.one_sentence),
    line("A ne pas laisser croire", a.must_not_believe),
    "",
    "## Diffusion",
    line("Emplacement", a.placement),
    line("Contexte de visionnage", a.viewing_context),
    line("Duree", a.runtime),
    line("Versions et declinaisons", a.versions),
    line("Details des versions", a.versions_detail),
    line("Duree de vie", a.shelf_life),
    "",
    "## Direction",
    line("Ton", a.tone),
    line("References", a.references),
    line("A ne pas reproduire", a.anti_reference),
    line("Voix / texte / musique", a.voice_and_text),
    line("Appel a l'action", a.call_to_action),
    "",
    "## Contraintes et production",
    line("Obligatoires", a.must_haves),
    line("Interdits", a.must_avoids),
    line("Materiel fourni", a.assets_available),
    line("Droits", a.rights),
    line("Mode de production", a.production_mode),
    line("Tournage", a.shooting),
    line("3D / Three.js", a.three_version),
    "",
    "## Validation",
    line("Approbateur final", a.approver),
    line("Rounds de revision", a.revisions),
    line("Date finale et moteur", a.deadline),
    line("Budget", a.budget),
    line("Arbitrage budget fixe", a.fixed_budget_tradeoff),
    line("Analyse de reference", a.reference_workflow),
    line("Source de la reference", a.reference_source),
    line("Capture d'interface", a.ui_capture),
    "",
    "## Relances declenchees",
    ...brief.followUps.map((f) => line(f.id, a[f.id] ?? "(en attente)")),
    "",
    "---",
    "Signature client : ________________________  Date : ____________"
  ];
  return blocks.join("\n") + "\n";
}
