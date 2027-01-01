// Display names and the import vocabulary are shared by the browser and core.
export const facts = {
  benefit: [
    "Benefit",
    "Amount per applicant, original currency and cost sharing. Add approximate EUR for non-euro amounts with rate source and date.",
  ],
  eligibility: ["Eligibility", "Who can apply, where, and with which partners or qualifications?"],
  expected_project: [
    "Expected project",
    "What work, for whom, and what deliverables by when? Add an Application materials line with the submission route, evidence, files, limits and form link.",
  ],
  ai_policy: ["AI policy", "Permitted uses, restrictions, disclosures and a link to the rule"],
  previous_winners: ["Previous winners", "Year, recipient, comparable project and official results URL"],
  scope: ["Scope", "What must be proposed, built or submitted?"],
  event_decision: [
    "Event/decision",
    "Interviews, and when decisions are announced. Dates someone must attend go in location",
  ],
  mechanism: ["Mechanism", "Grant, fellowship, equity, credit, fees or obligations"],
  location: [
    "Location & dates",
    "Start with the event, residency or delivery dates when a person or the work must be there, or say they are unpublished. Then the place, online or on-site mode and required attendance.",
  ],
  focus: ["Focus", "Relevant topic, person or team project"],
  source: ["Source", "Discovery channel, verification date, source links and limits"],
} as const
export type Fact = keyof typeof facts
export const factKeys = Object.keys(facts) as Fact[]
export const policyLabels = {
  allowed: "Allowed",
  restricted: "Restricted or disclosure required",
  prohibited: "Prohibited",
  not_stated: "Not stated in reviewed rules",
  unclear: "Unclear",
}
export type Policy = keyof typeof policyLabels
export const applicantKinds = {
  member: "Team member",
  team: "Team",
  consortium: "Consortium",
  organisation: "Organisation",
}
export type Applicant = { kind: keyof typeof applicantKinds; name: string; profile_id?: string }
export type Profile = Applicant & {
  id: string
  revision: number
  links?: { kind: string; url: string }[]
  affiliation?: string
  expertise?: string
  notes?: string
  groups: string[]
  rubrics: string[]
}
export const priorities = ["Urgent", "High", "Medium", "Low"] as const
export const applicantLabel = (a: Applicant) => applicantKinds[a.kind] + " · " + a.name
export const priorityLabel = (n: number | null) => (n == null ? "Unset" : priorities[n])
export const stages = [
  "draft",
  "in_review",
  "ready",
  "submitted",
  "waitlisted",
  "accepted",
  "rejected",
  "withdrawn",
] as const
export const cadences = [
  "every-run",
  "daily",
  "weekly",
  "monthly",
  "quarterly",
  "seasonal",
  "event-driven",
] as const
export const pendingStage = (s: string) => s === "submitted" || s === "waitlisted"

// One status per call. A person's own status stands, unless it is still an early one ("new", "conditional",
// "applying") and the call has proposals: then the furthest proposal speaks for the call. Rejected or withdrawn only
// when every proposal ended so. Computed for display and filters; never written over the person's status.
const early = ["new", "conditional", "applying"]
export function callStatus(
  own: string,
  proposalStages: string[],
): { status: string; source: "person" | "proposals" } {
  const decided = (x: string) => ["accepted", "rejected", "withdrawn"].includes(x)
  // A call marked submitted follows its proposals once every one is decided (won, rejected or withdrawn).
  const settled = own === "submitted" && proposalStages.length > 0 && proposalStages.every(decided)
  if (!proposalStages.length || (!early.includes(own) && !settled)) return { status: own, source: "person" }
  const any = (...s: string[]) => proposalStages.some((x) => s.includes(x))
  const status = any("accepted")
    ? "accepted"
    : any("submitted", "waitlisted")
      ? "submitted"
      : any("draft", "in_review", "ready")
        ? "applying"
        : any("rejected")
          ? "rejected"
          : "withdrawn"
  return { status, source: "proposals" }
}
