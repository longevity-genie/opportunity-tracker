// Display names and the import vocabulary are shared by the browser and core.
export const facts = {
  eligibility: ["Eligibility", "Who can apply, where, and with which partners or qualifications?"],
  expected_project: [
    "Expected project",
    "What should the team deliver? Include maturity, scale, duration and budget.",
  ],
  ai_policy: ["AI policy", "Permitted uses, restrictions, disclosures and a link to the rule"],
  previous_winners: ["Previous winners", "Year, recipient, comparable project and official results URL"],
  scope: ["Scope", "What must be proposed, built or submitted?"],
  event_decision: ["Event/decision", "Interviews, event dates and when decisions are announced"],
  mechanism: ["Mechanism", "Grant, fellowship, equity, credit, fees or obligations"],
  benefit: ["Benefit", "Amount per applicant, currency and cost sharing"],
  location: ["Location", "Location, mode and required attendance"],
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
