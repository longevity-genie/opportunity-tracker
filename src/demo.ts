import type { Tracker } from "./coordinator"
import { addDays, type Mutation } from "./model"
const examples = [
  ["Open Science Infrastructure Fund", "software", "Global", "€50,000", 2, "applying", "2"],
  ["New Perspectives in Health", "research", "Brussels, Belgium", "€120,000", 4, "conditional", "1"],
  ["Creative Data Residency", "art", "Helsinki, Finland", "€8,500", 6, "new", "0"],
  ["Climate & Health Challenge", "grants", "Remote", "$75,000", 9, "new", "3"],
  ["Frontiers in Bioengineering", "events", "Berlin, Germany", "Travel grant", 12, "applying", "1"],
  ["Inclusive Design Awards", "design", "London, UK", "£10,000", 16, "new", "0"],
  ["Computing for Discovery", "compute", "Global", "$25,000 credits", 19, "conditional", "0"],
  ["Translational Research Fellowship", "research", "Paris, France", "€90,000", 24, "new", "0"],
  ["Future Labs Accelerator", "equity", "Amsterdam, NL", "€150,000", 27, "submitted", "1"],
  ["Shared Instrumentation Program", "support", "Global", "Equipment", 32, "new", "0"],
  ["European Research Networks", "consortia", "Europe", "€2 million", 48, "submitted", "0"],
  ["Civic Technology Prize", "software", "Remote", "$20,000", 64, "passed", "0"],
] as const
export function seed(core: Tracker) {
  if (core.get("SELECT id FROM opportunity LIMIT 1")) return
  core.atomic(() => {
    for (const [i, [title, rubric, location, benefit, n, status, comments]] of examples.entries()) {
      const id = "demo-" + i,
        link = "https://example.org/calls/" + i
      const c = core.config.rubrics.find((x) => x.id === rubric)!
      core.manual(
        {
          id,
          title,
          link,
          state: "confirmed",
          rubrics: [rubric],
          fields: {
            benefit,
            location,
            deadline_date: addDays(core.today(), n),
            focus: c.criteria,
            eligibility: "Review the host institution and geographic requirements with the project lead.",
            ...(status === "submitted"
              ? { decision_from: addDays(core.today(), n + 20), decision_basis: "organiser" as const }
              : {}),
          },
        },
        "demo",
      )
      if (status !== "new")
        core.change("local", {
          type: "track",
          id,
          status,
          revision: 0,
          next_action:
            status === "applying" ? "Confirm the project budget and request a letter of support." : null,
        } as Mutation)
      if ([0, 2, 6].includes(i)) core.change("local", { type: "bookmark", id, saved: true })
      for (let j = 0; j < Number(comments); j++)
        core.change(["Mira", "Jon", "Bea"][j], {
          type: "comment",
          id,
          body: [
            "I added this to the agenda for our next project meeting.",
            "I can review the budget before we submit.",
            "Let’s confirm the lead institution this week.",
          ][j],
        })
    }
    core.question(
      "Which institution should lead the application?",
      "eligibility",
      "demo",
      "The call requires one lead institution.",
      "demo-1",
    )
    core.question("Is the project budget ready for review?", "other", "demo", undefined, "demo-0")
  })
}

const examplesOfRequirements = [
  [
    "Open-source maintainers with a public project and at least two contributors.",
    "Deploy a reproducible data service with a six-month maintenance plan.",
    "restricted",
    "Disclose generated code and document its review.",
    "2025 · Atlas Collective, open annotation tools.",
  ],
  [
    "A university or nonprofit must host the lead investigator.",
    "Pilot a prevention study across two clinics with a twelve-month evaluation.",
    "not_stated",
    "The sample call does not address AI use. Confirm with the organiser.",
    "2025 · Harbor Lab, community screening project.",
  ],
  [
    "Artists and designers able to spend six weeks in Helsinki.",
    "Make a public installation using environmental sensor data.",
    "allowed",
    "Generated visuals are welcome with documented process and credits.",
    "2025 · North Light Studio, a sound map of the harbour.",
  ],
  [
    "Incorporated startups with a working prototype.",
    "Test a heat-risk forecasting prototype with a public health partner.",
    "restricted",
    "Document model limitations and training data rights.",
    "2025 · Shade Network, neighbourhood heat alerts.",
  ],
  [
    "Presenting student or early-career researcher with an accepted abstract.",
    "Submit a poster and a travel budget for the annual meeting.",
    "restricted",
    "Writing assistance must be disclosed. AI cannot be an author.",
    "2025 · Field Lab, flexible biosensors.",
  ],
  [
    "Independent designers and teams with an original, completed design.",
    "Show a functioning accessibility prototype with user feedback.",
    "prohibited",
    "No generated images or AI-generated design work.",
    "2025 · Clear Type, tactile wayfinding.",
  ],
  [
    "Academic and nonprofit labs requesting their first allocation.",
    "Provide a compute estimate, public dataset and reproducible benchmark.",
    "allowed",
    "Model training is eligible on approved datasets.",
    "2025 · Open Atlas, microscopy benchmark.",
  ],
  [
    "Postdoctoral researchers with a signed host letter.",
    "Propose a two-year study and a plan for clinical validation.",
    "not_stated",
    "The sample guidelines do not mention AI. Ask the programme office.",
    "2025 · Bridge Institute, tissue imaging pilot.",
  ],
  [
    "Incorporated seed-stage ventures with a full-time founder.",
    "Pitch a market-ready product and first-year customer plan.",
    "allowed",
    "Model-based products are eligible with a risk assessment.",
    "2025 · Urban Signal, air quality monitoring.",
  ],
  [
    "University facilities open to at least three research groups.",
    "Document instrument demand and a shared access schedule.",
    "not_stated",
    "The sample procurement brief is silent on AI.",
    "2025 · Coastal Institute, shared spectroscopy core.",
  ],
  [
    "Three independent institutions in different eligible countries.",
    "Set up a cross-border network with joint training and a data-sharing plan.",
    "restricted",
    "Describe AI use and the human supervision plan.",
    "2025 · Open Rivers Network, joint water surveys.",
  ],
  [
    "Nonprofit teams with a publicly licensed civic tool.",
    "Submit a working municipal app and two deployment examples.",
    "prohibited",
    "Generated submissions are excluded.",
    "2025 · City Access, accessible transit routing.",
  ],
] as const

export function enrichDemo(core: Tracker) {
  if (core.get("SELECT * FROM import_record WHERE fingerprint='demo-requirements'")) return
  core.atomic(() => {
    const profile = (
      name: string,
      kind: "member" | "team" | "consortium",
      rubrics: string[],
      expertise: string,
    ) => {
      const key = core.change("demo", {
        type: "profile",
        name,
        kind,
        rubrics,
        expertise,
        groups: [],
        revision: 0,
      })!
      return { name, kind, profile_id: key }
    }
    const art = profile("Livia", "member", ["art", "design"], "Art and computational design")
    const science = profile(
      "Anton",
      "member",
      ["research", "consortia"],
      "Academic research and bioinformatics",
    )
    const team = profile("Open Tools Lab", "team", ["software", "compute"], "Example software team")
    const consortium = profile(
      "Research Network",
      "consortium",
      ["consortia"],
      "Example multi-country network",
    )
    const previous = core.board("local")
    for (const [
      i,
      [eligibility, expected_project, ai_policy_status, ai_policy, previous_winners],
    ] of examplesOfRequirements.entries()) {
      const r = previous.find((x) => x.id === "demo-" + i)
      if (!r) continue
      const applicants = [
        [team],
        [science],
        [art],
        [],
        [science],
        [art],
        [team],
        [science],
        [team],
        [],
        [consortium],
        [team],
      ][i]
      core.manual(
        {
          id: r.id,
          title: r.title,
          link: r.link,
          state: "confirmed",
          rubrics: r.rubrics,
          fields: {
            eligibility,
            expected_project,
            ai_policy_status,
            ai_policy,
            previous_winners,
            source: "Fictional example for this local demo.",
            scope: expected_project,
            event_decision: "Shortlist expected six weeks after closing.",
            mechanism: [
              "Grant",
              "Research award",
              "Residency",
              "Challenge prize",
              "Travel award",
              "Design prize",
              "Service credit",
              "Fellowship",
              "Accelerator",
              "In-kind support",
              "Consortium grant",
              "Software prize",
            ][i],
          },
        },
        "demo",
      )
      if (r.revision <= 1)
        core.change("local", {
          type: "track",
          id: r.id,
          status: r.status,
          applicants,
          revision: r.revision,
          priority: [1, 0, 2, 1, 1, 2, 2, 3, 1, 3, 1, 3][i],
        })
    }
    for (const [i, title] of ["Open annotation toolkit", "Reproducible analysis service"].entries())
      core.change("demo", {
        type: "proposal",
        id: "demo-0",
        revision: 0,
        title,
        status: i ? "in_review" : "draft",
        applicants: i ? [team] : [science],
        drafts: [],
      })
    core.run("INSERT INTO import_record VALUES('demo-requirements',?)", core.now())
  })
}
