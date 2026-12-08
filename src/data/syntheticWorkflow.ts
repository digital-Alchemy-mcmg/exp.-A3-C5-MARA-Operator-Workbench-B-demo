export const DEMO_VOYANT_URL = 'https://voyant.local/corpus/northbridge-2026';

export interface PostingSegment {
  id: string;
  section: string;
  text: string;
  clauseId?: string;
}

export const SYNTHETIC_POSTING = {
  jobId: 'JOB-2026-418',
  title: 'Principal Systems Architect — Telemetry & Governance',
  organization: 'Northbridge Civic Grid',
  location: 'Seattle, WA (Hybrid)',
  compensation: '$195,000 – $225,000',
  admittedAt: '2026-12-05 08:40 UTC',
  segments: [
    {
      id: 'seg-1',
      section: 'Role Mandate',
      text: 'Lead architecture for a multi-region operational telemetry pipeline ingesting 420M+ daily sensor events with strict sub-second auditability across regional substations.',
      clauseId: 'CL-01',
    },
    {
      id: 'seg-2',
      section: 'Role Mandate',
      text: 'Own deterministic state-machine governance and immutable check-in workflows that separate unverified local drafts from operator-approved production records.',
      clauseId: 'CL-02',
    },
    {
      id: 'seg-3',
      section: 'Technical Requirements',
      text: '8+ years designing distributed event-streaming and data-lineage systems in TypeScript, Go, or Python with verifiable schema contracts.',
      clauseId: 'CL-03',
    },
    {
      id: 'seg-4',
      section: 'Technical Requirements',
      text: 'Proven track record executing zero-downtime cloud migrations across multi-account PostgreSQL and object-storage backends while cutting p99 query latency by at least 30%.',
      clauseId: 'CL-04',
    },
    {
      id: 'seg-5',
      section: 'Technical Requirements',
      text: 'Experience instrumenting passage-level provenance verification so automated claims never ship without verifiable source locators.',
      clauseId: 'CL-05',
    },
    {
      id: 'seg-6',
      section: 'Compliance & Leadership',
      text: 'Serve as technical lead during FedRAMP Moderate authorization audits and maintain continuous ATO evidence packages.',
      clauseId: 'CL-06',
    },
    {
      id: 'seg-7',
      section: 'Compliance & Leadership',
      text: 'Mentor staff and senior engineers through structured architecture reviews, written RFCs, and incident postmortems.',
      clauseId: 'CL-07',
    },
    {
      id: 'seg-8',
      section: 'Preferred Qualifications',
      text: 'Familiarity with civic utility telemetry protocols (DNP3 / IEC 61850) or regulated public-sector reporting schemas.',
      clauseId: 'CL-08',
    },
  ] as PostingSegment[],
};

export const SCOUT_SYNTHETIC_DATA = {
  A1: {
    mandateId: 'SCOUT-MND-092',
    targetTitles: ['Principal Systems Architect', 'Staff Telemetry Architect', 'Lead Governance Platform Engineer'],
    locations: ['Seattle, WA', 'Remote (US West)'],
    sourceBoards: ['CivicTech Board', 'PublicGrid Careers', 'Direct Utility Portals'],
    exclusions: ['Defense clearance required', 'Unpaid advisory', 'Staffing agency reposts'],
    maxAgeDays: 14,
  },
  A2: {
    dispatchId: 'RUN-A2-7741',
    dispatchedAt: '2026-12-05 08:12 UTC',
    returnedAt: '2026-12-05 08:14 UTC',
    rawCaptures: 14,
    deduplicatedOut: 5,
    retainedForTriage: 9,
    captures: [
      { id: 'CAP-01', board: 'PublicGrid Careers', title: 'Principal Systems Architect — Telemetry & Governance', org: 'Northbridge Civic Grid', bytes: '18.4 KB' },
      { id: 'CAP-02', board: 'CivicTech Board', title: 'Staff Platform Architect, Observability', org: 'Cascade Transit Authority', bytes: '14.1 KB' },
      { id: 'CAP-03', board: 'Direct Utility Portals', title: 'Lead Data Provenance Engineer', org: 'Puget Basin Water', bytes: '11.8 KB' },
    ],
  },
  A3: {
    processedCount: 9,
    shortlisted: [
      {
        jobId: 'JOB-2026-418',
        title: 'Principal Systems Architect — Telemetry & Governance',
        org: 'Northbridge Civic Grid',
        fitSignal: 'High overlap (7/8 competency clusters)',
        extractedClauses: 8,
        selected: true,
      },
      {
        jobId: 'JOB-2026-409',
        title: 'Staff Platform Architect, Observability',
        org: 'Cascade Transit Authority',
        fitSignal: 'Moderate overlap (5/8 competency clusters)',
        extractedClauses: 6,
        selected: false,
      },
      {
        jobId: 'JOB-2026-394',
        title: 'Lead Data Provenance Engineer',
        org: 'Puget Basin Water',
        fitSignal: 'Moderate overlap (4/8 competency clusters)',
        extractedClauses: 5,
        selected: false,
      },
    ],
  },
  A4: {
    snapshotId: 'SNAP-2026-418',
    sha256: '9f41e8c2d07b4a1e83f6c9a2104b77d9e5f1a32c8b09d4471a6e3f22b81c0419',
    frozenAt: '2026-12-05 08:28 UTC',
    sourceUrl: 'https://careers.northbridgegrid.local/roles/JOB-2026-418',
    integrityChecks: [
      { check: 'Canonical text normalization', result: 'Verified — 8 clauses intact' },
      { check: 'Origin URL parity', result: 'Verified — 0 diff bytes against CAP-01' },
      { check: 'Timestamp anchor lock', result: 'Locked to 2026-12-05 08:28 UTC' },
    ],
  },
  A5: {
    disposition: 'Admit to MARA B1',
    admittedJobId: 'JOB-2026-418',
    targetTitle: 'Principal Systems Architect — Telemetry & Governance',
    rationale: 'Strong alignment on multi-region telemetry pipelines, deterministic governance workflows, and provenance verification. Snapshot integrity locked with zero source drift.',
    handoffTarget: 'B1 Decouple posting',
  },
};

export interface DecoupledClause {
  id: string;
  category: string;
  requirementText: string;
  mandatory: boolean;
  sourceSegmentId: string;
}

export const B1_DECOUPLED_CLAUSES: DecoupledClause[] = [
  {
    id: 'CL-01',
    category: 'Scale & Ingestion',
    requirementText: 'Architect multi-region operational telemetry pipelines handling 420M+ daily sensor events with sub-second auditability.',
    mandatory: true,
    sourceSegmentId: 'seg-1',
  },
  {
    id: 'CL-02',
    category: 'Governance & Workflow',
    requirementText: 'Own deterministic state-machine governance and immutable check-in workflows isolating local drafts from approved records.',
    mandatory: true,
    sourceSegmentId: 'seg-2',
  },
  {
    id: 'CL-03',
    category: 'Core Engineering',
    requirementText: '8+ years building distributed event-streaming and data-lineage systems in TypeScript, Go, or Python with schema contracts.',
    mandatory: true,
    sourceSegmentId: 'seg-3',
  },
  {
    id: 'CL-04',
    category: 'Cloud Migration & Latency',
    requirementText: 'Execute zero-downtime cloud migrations across multi-account PostgreSQL and object storage, cutting p99 latency >= 30%.',
    mandatory: true,
    sourceSegmentId: 'seg-4',
  },
  {
    id: 'CL-05',
    category: 'Provenance Verification',
    requirementText: 'Instrument passage-level provenance verification preventing unsupported claims from shipping without source locators.',
    mandatory: true,
    sourceSegmentId: 'seg-5',
  },
  {
    id: 'CL-06',
    category: 'Regulatory Compliance',
    requirementText: 'Serve as technical lead for FedRAMP Moderate authorization audits and continuous ATO evidence packages.',
    mandatory: true,
    sourceSegmentId: 'seg-6',
  },
  {
    id: 'CL-07',
    category: 'Technical Leadership',
    requirementText: 'Mentor staff/senior engineers via architecture reviews, written RFCs, and structured incident postmortems.',
    mandatory: true,
    sourceSegmentId: 'seg-7',
  },
  {
    id: 'CL-08',
    category: 'Domain Protocols',
    requirementText: 'Working familiarity with civic utility telemetry protocols (DNP3 / IEC 61850) or regulated public-sector reporting.',
    mandatory: false,
    sourceSegmentId: 'seg-8',
  },
];

export interface TargetTreeBranch {
  id: string;
  title: string;
  weight: string;
  nodes: Array<{
    id: string;
    label: string;
    priority: 'Core' | 'Preferred';
    sourceSegmentId: string;
    exactWording: string;
  }>;
}

export const B2_TARGET_TREE: TargetTreeBranch[] = [
  {
    id: 'BR-1',
    title: 'R1 · Telemetry & Pipeline Architecture',
    weight: 'Primary',
    nodes: [
      {
        id: 'R1.1',
        label: 'Multi-region high-volume telemetry ingestion (420M+ events/day)',
        priority: 'Core',
        sourceSegmentId: 'seg-1',
        exactWording: 'multi-region operational telemetry pipeline ingesting 420M+ daily sensor events with strict sub-second auditability',
      },
      {
        id: 'R1.2',
        label: '8+ years distributed streaming & schema-contract lineage',
        priority: 'Core',
        sourceSegmentId: 'seg-3',
        exactWording: '8+ years designing distributed event-streaming and data-lineage systems in TypeScript, Go, or Python with verifiable schema contracts',
      },
      {
        id: 'R1.3',
        label: 'Zero-downtime PostgreSQL/storage migration with >= 30% p99 cut',
        priority: 'Core',
        sourceSegmentId: 'seg-4',
        exactWording: 'zero-downtime cloud migrations across multi-account PostgreSQL and object-storage backends while cutting p99 query latency by at least 30%',
      },
    ],
  },
  {
    id: 'BR-2',
    title: 'R2 · Governance, Check-In & Provenance',
    weight: 'Primary',
    nodes: [
      {
        id: 'R2.1',
        label: 'Deterministic state-machine governance & immutable check-ins',
        priority: 'Core',
        sourceSegmentId: 'seg-2',
        exactWording: 'deterministic state-machine governance and immutable check-in workflows that separate unverified local drafts from operator-approved production records',
      },
      {
        id: 'R2.2',
        label: 'Passage-level provenance verification for every published claim',
        priority: 'Core',
        sourceSegmentId: 'seg-5',
        exactWording: 'passage-level provenance verification so automated claims never ship without verifiable source locators',
      },
    ],
  },
  {
    id: 'BR-3',
    title: 'R3 · Technical Leadership & Domain',
    weight: 'Secondary',
    nodes: [
      {
        id: 'R3.1',
        label: 'Staff mentorship via RFCs, architecture reviews, postmortems',
        priority: 'Core',
        sourceSegmentId: 'seg-7',
        exactWording: 'Mentor staff and senior engineers through structured architecture reviews, written RFCs, and incident postmortems',
      },
      {
        id: 'R3.2',
        label: 'Utility telemetry protocols (DNP3 / IEC 61850) or public reporting',
        priority: 'Preferred',
        sourceSegmentId: 'seg-8',
        exactWording: 'civic utility telemetry protocols (DNP3 / IEC 61850) or regulated public-sector reporting schemas',
      },
    ],
  },
  {
    id: 'BR-4',
    title: 'R4 · Federal Compliance & ATO',
    weight: 'Gate-critical',
    nodes: [
      {
        id: 'R4.1',
        label: 'FedRAMP Moderate authorization audit technical leadership',
        priority: 'Core',
        sourceSegmentId: 'seg-6',
        exactWording: 'Serve as technical lead during FedRAMP Moderate authorization audits and maintain continuous ATO evidence packages',
      },
    ],
  },
];

export interface EvidenceBinding {
  id: string;
  targetNodeId: string;
  targetLabel: string;
  sourceDoc: string;
  locator: string;
  exactPassage: string;
  proposedBinding: string;
  bindingType: 'Bound' | 'Checked-zero';
}

export const B3_PROPOSED_BINDINGS: EvidenceBinding[] = [
  {
    id: 'BND-01',
    targetNodeId: 'R1.1',
    targetLabel: 'Multi-region high-volume telemetry ingestion (420M+ events/day)',
    sourceDoc: 'doc-telemetry-ledger-2025.md',
    locator: '§1.2, lines 18–26',
    exactPassage:
      'Designed and operated the Meridian three-region Kafka/Go ingestion fabric processing 510M sensor frames daily, preserving deterministic sequence offsets and 380ms p95 audit query availability.',
    proposedBinding:
      'Exceeds the 420M+ daily multi-region event target with 510M/day production throughput and sub-second (380ms p95) audit availability.',
    bindingType: 'Bound',
  },
  {
    id: 'BND-02',
    targetNodeId: 'R1.2',
    targetLabel: '8+ years distributed streaming & schema-contract lineage',
    sourceDoc: 'doc-career-chronology.md',
    locator: '§2.1, lines 8–19',
    exactPassage:
      'Nine years (2017–2026) architecting event-driven telemetry and lineage platforms in Go, TypeScript, and Python with versioned Protobuf and JSON Schema registries enforcing backward compatibility.',
    proposedBinding:
      'Establishes 9 years of distributed streaming and schema-contract lineage across Go, TypeScript, and Python.',
    bindingType: 'Bound',
  },
  {
    id: 'BND-03',
    targetNodeId: 'R2.1',
    targetLabel: 'Deterministic state-machine governance & immutable check-ins',
    sourceDoc: 'doc-governance-rfc-014.md',
    locator: '§3.1, lines 41–50',
    exactPassage:
      'Authored the two-tier Approval Ledger separating unreviewed local worker payloads from immutable cloud check-in revisions gated by explicit operator sign-off.',
    proposedBinding:
      'Directly demonstrates ownership of deterministic approval state machines isolating local drafts from approved production state.',
    bindingType: 'Bound',
  },
  {
    id: 'BND-04',
    targetNodeId: 'R1.3',
    targetLabel: 'Zero-downtime PostgreSQL/storage migration with >= 30% p99 cut',
    sourceDoc: 'doc-platform-migration-2025.md',
    locator: '§2.1, lines 14–19',
    exactPassage:
      'Executed zero-downtime dual-write cutover across 14 AWS PostgreSQL accounts and S3 cold-tier archives, reducing p99 analytical query latency by 41% (from 920ms to 540ms).',
    proposedBinding:
      'Meets zero-downtime multi-account PostgreSQL/object migration and exceeds the 30% p99 latency reduction threshold (41% achieved).',
    bindingType: 'Bound',
  },
  {
    id: 'BND-05',
    targetNodeId: 'R2.2',
    targetLabel: 'Passage-level provenance verification for every published claim',
    sourceDoc: 'doc-citation-verifier-2024.md',
    locator: '§2.4, lines 55–63',
    exactPassage:
      'Built an independent locator verification pass that re-hashes cited paragraph offsets against the source corpus and blocks release whenever a quote drifts from its anchored line range.',
    proposedBinding:
      'Demonstrates hands-on implementation of passage-level provenance verification gates preventing unanchored claims.',
    bindingType: 'Bound',
  },
  {
    id: 'BND-06',
    targetNodeId: 'R3.1',
    targetLabel: 'Staff mentorship via RFCs, architecture reviews, postmortems',
    sourceDoc: 'doc-eng-leadership-review.md',
    locator: '§1.4, lines 29–37',
    exactPassage:
      'Chaired weekly architecture RFC reviews across 6 staff and senior engineers and instituted blameless SEV-1/SEV-2 postmortem templates adopted across 4 product groups.',
    proposedBinding:
      'Documents sustained mentorship of senior/staff engineers through RFCs, architecture reviews, and postmortem governance.',
    bindingType: 'Bound',
  },
  {
    id: 'BND-07',
    targetNodeId: 'R3.2',
    targetLabel: 'Utility telemetry protocols (DNP3 / IEC 61850) or public reporting',
    sourceDoc: 'doc-civic-reporting-2023.md',
    locator: '§4.1, lines 10–16',
    exactPassage:
      'Integrated municipal water-grid SCADA feeds via regulated state compliance reporting schemas (EPA SDWIS export pipelines) with full audit trails.',
    proposedBinding:
      'Satisfies preferred qualification via regulated public-sector utility reporting schemas (no direct DNP3/IEC 61850 claim made).',
    bindingType: 'Bound',
  },
  {
    id: 'BND-08',
    targetNodeId: 'R4.1',
    targetLabel: 'FedRAMP Moderate authorization audit technical leadership',
    sourceDoc: 'Voyant corpus (full scan: 18 documents)',
    locator: 'Checked-zero',
    exactPassage:
      'No corpus document establishes technical leadership of a FedRAMP Moderate authorization audit or continuous ATO package. (Closest adjacent item: SOC 2 Type II readiness in doc-security-2024.md §2, which does not satisfy FedRAMP Moderate.)',
    proposedBinding:
      'CHECKED-ZERO — Unsupported requirement. Do not assert FedRAMP Moderate lead experience; disclose gap honestly if queried.',
    bindingType: 'Checked-zero',
  },
];

export interface VerificationFinding {
  bindingId: string;
  targetNodeId: string;
  locatorChecked: string;
  verdict: 'Verified' | 'Defect — Bad Locator' | 'Checked-zero Honored';
  independentNote: string;
  corpusActualQuote?: string;
}

export const B4_INITIAL_FINDINGS: VerificationFinding[] = [
  {
    bindingId: 'BND-01',
    targetNodeId: 'R1.1',
    locatorChecked: 'doc-telemetry-ledger-2025.md §1.2, lines 18–26',
    verdict: 'Verified',
    independentNote: 'Exact byte-range and line numbers match Voyant corpus hash.',
  },
  {
    bindingId: 'BND-02',
    targetNodeId: 'R1.2',
    locatorChecked: 'doc-career-chronology.md §2.1, lines 8–19',
    verdict: 'Verified',
    independentNote: 'Employment span (2017–2026) and language stack confirmed verbatim.',
  },
  {
    bindingId: 'BND-03',
    targetNodeId: 'R2.1',
    locatorChecked: 'doc-governance-rfc-014.md §3.1, lines 41–50',
    verdict: 'Verified',
    independentNote: 'RFC-014 section §3.1 matches quoted Approval Ledger design.',
  },
  {
    bindingId: 'BND-04',
    targetNodeId: 'R1.3',
    locatorChecked: 'doc-platform-migration-2025.md §2.1, lines 14–19',
    verdict: 'Defect — Bad Locator',
    independentNote:
      'HOLD: Locator §2.1 (lines 14–19) points to an unrelated VPC peering table. Quoted migration & 41% latency reduction actually resides at §3.4, lines 62–68, and §2.1 lacks any PostgreSQL metric.',
    corpusActualQuote:
      'Actual §2.1, lines 14–19 text: "Table 2.1 lists regional Transit Gateway CIDR allocations for us-west-2 and us-east-1."',
  },
  {
    bindingId: 'BND-05',
    targetNodeId: 'R2.2',
    locatorChecked: 'doc-citation-verifier-2024.md §2.4, lines 55–63',
    verdict: 'Verified',
    independentNote: 'Passage locator and verification behavior confirmed in source.',
  },
  {
    bindingId: 'BND-06',
    targetNodeId: 'R3.1',
    locatorChecked: 'doc-eng-leadership-review.md §1.4, lines 29–37',
    verdict: 'Verified',
    independentNote: 'Mentorship count and RFC cadence match §1.4 verbatim.',
  },
  {
    bindingId: 'BND-07',
    targetNodeId: 'R3.2',
    locatorChecked: 'doc-civic-reporting-2023.md §4.1, lines 10–16',
    verdict: 'Verified',
    independentNote: 'Scope properly bounded to regulated public-sector reporting schemas.',
  },
  {
    bindingId: 'BND-08',
    targetNodeId: 'R4.1',
    locatorChecked: 'Checked-zero',
    verdict: 'Checked-zero Honored',
    independentNote: 'Confirmed absence of FedRAMP Moderate claims; SOC 2 Type II kept distinct.',
  },
];

export const B4_CORRECTED_FINDINGS: VerificationFinding[] = B4_INITIAL_FINDINGS.map((f) =>
  f.bindingId === 'BND-04'
    ? {
        bindingId: 'BND-04',
        targetNodeId: 'R1.3',
        locatorChecked: 'doc-platform-migration-2025.md §3.4, lines 62–68 (Corrected input)',
        verdict: 'Verified',
        independentNote:
          'Verified after corrected locator re-index: §3.4 lines 62–68 matches the 14-account PostgreSQL/S3 migration and 41% p99 latency reduction verbatim.',
      }
    : f
);

export interface PrismArgument {
  rank: number;
  id: string;
  title: string;
  strengthLabel: string;
  argumentText: string;
  citedBindings: Array<{ bindingId: string; locator: string; snippet: string }>;
  caveat?: string;
}

export const B5_PRISM_ARGUMENTS: PrismArgument[] = [
  {
    rank: 1,
    id: 'PRISM-01',
    title: 'Production-Proven High-Volume Telemetry Architecture',
    strengthLabel: 'Primary anchor',
    argumentText:
      'Candidate directly exceeds Northbridge’s 420M+ daily sensor ingestion target, having architected and operated a three-region Kafka/Go pipeline sustaining 510M daily events with 380ms p95 auditability over a nine-year distributed systems career.',
    citedBindings: [
      { bindingId: 'BND-01', locator: 'doc-telemetry-ledger-2025.md §1.2', snippet: '510M sensor frames daily, 380ms p95 audit query availability' },
      { bindingId: 'BND-02', locator: 'doc-career-chronology.md §2.1', snippet: 'Nine years (2017–2026) in Go, TypeScript, and Python with Protobuf/JSON Schema registries' },
    ],
  },
  {
    rank: 2,
    id: 'PRISM-02',
    title: 'Deterministic Two-Tier State Governance & Provenance Gates',
    strengthLabel: 'Core differentiator',
    argumentText:
      'Candidate has already built the exact governance pattern specified in the mandate: a two-tier Approval Ledger separating unverified local payloads from operator-approved immutable check-ins, reinforced by an automated passage-locator verifier.',
    citedBindings: [
      { bindingId: 'BND-03', locator: 'doc-governance-rfc-014.md §3.1', snippet: 'Two-tier Approval Ledger separating unreviewed local worker payloads from immutable cloud check-in revisions' },
      { bindingId: 'BND-05', locator: 'doc-citation-verifier-2024.md §2.4', snippet: 'Independent locator verification pass re-hashing cited paragraph offsets against source corpus' },
    ],
  },
  {
    rank: 3,
    id: 'PRISM-03',
    title: 'Zero-Downtime Multi-Account Database & Storage Modernization',
    strengthLabel: 'Verified quantitative impact',
    argumentText:
      'Across 14 AWS PostgreSQL accounts and cold object-storage tiers, candidate delivered a zero-downtime dual-write cutover that cut p99 analytical latency by 41% (920ms to 540ms), comfortably clearing the 30% requirement.',
    citedBindings: [
      { bindingId: 'BND-04', locator: 'doc-platform-migration-2025.md §3.4 (re-verified)', snippet: '14 AWS PostgreSQL accounts, zero-downtime cutover, 41% p99 latency reduction' },
    ],
  },
  {
    rank: 4,
    id: 'PRISM-04',
    title: 'Staff Engineering Mentorship & Regulated Civic Data Exposure',
    strengthLabel: 'Supporting depth',
    argumentText:
      'Candidate brings formal architectural governance habits—chairing weekly RFC reviews for 6 staff/senior engineers and standardizing incident postmortems—paired with regulated municipal utility reporting experience.',
    citedBindings: [
      { bindingId: 'BND-06', locator: 'doc-eng-leadership-review.md §1.4', snippet: 'Weekly RFC reviews across 6 staff/senior engineers; postmortem templates across 4 groups' },
      { bindingId: 'BND-07', locator: 'doc-civic-reporting-2023.md §4.1', snippet: 'Municipal water-grid SCADA feeds via regulated EPA SDWIS compliance pipelines' },
    ],
  },
  {
    rank: 5,
    id: 'PRISM-05',
    title: 'Transparent Boundary on FedRAMP Moderate Audit Leadership',
    strengthLabel: 'Checked-zero boundary',
    argumentText:
      'No verified evidence supports FedRAMP Moderate authorization audit leadership. Candidate holds adjacent SOC 2 Type II readiness experience, and the dossier explicitly withholds any FedRAMP Moderate claim rather than overstating compliance scope.',
    citedBindings: [
      { bindingId: 'BND-08', locator: 'Checked-zero (18 corpus docs)', snippet: 'No FedRAMP Moderate audit lead record; SOC 2 Type II kept strictly separate' },
    ],
    caveat: 'Explicit checked-zero disclosure: exclude FedRAMP Moderate lead claims from C1–C5 résumé output.',
  },
];

export const FACTORY_SYNTHETIC_DATA = {
  C1: {
    resolvedClaims: [
      { id: 'CLM-01', role: 'Principal Telemetry Architect, Meridian Grid', span: '2022–2026', fact: 'Architected 3-region Kafka/Go pipeline at 510M events/day and 380ms p95 auditability', source: 'PRISM-01 / BND-01' },
      { id: 'CLM-02', role: 'Principal Telemetry Architect, Meridian Grid', span: '2022–2026', fact: 'Led zero-downtime dual-write migration across 14 PostgreSQL accounts & S3, cutting p99 latency 41% (920ms -> 540ms)', source: 'PRISM-03 / BND-04' },
      { id: 'CLM-03', role: 'Principal Telemetry Architect, Meridian Grid', span: '2022–2026', fact: 'Designed two-tier Approval Ledger & passage-locator provenance verifier blocking unanchored claims', source: 'PRISM-02 / BND-03, BND-05' },
      { id: 'CLM-04', role: 'Staff Systems Engineer, Cascadia Civic Data', span: '2019–2022', fact: 'Integrated municipal water-grid SCADA feeds into regulated public-sector reporting schemas', source: 'PRISM-04 / BND-07' },
      { id: 'CLM-05', role: 'Senior Backend Engineer, Harborline Systems', span: '2017–2019', fact: 'Built Go/TypeScript/Python streaming pipelines with versioned Protobuf & JSON Schema registries', source: 'PRISM-01 / BND-02' },
    ],
    excludedClaims: [
      { target: 'R4.1 FedRAMP Moderate audit lead', reason: 'Checked-zero at B3/B4 — omitted by policy to preserve 100% corpus fidelity.' },
    ],
  },
  C2: {
    register: 'Executive technical — direct, active-voice, metric-anchored, zero unverified adjectives',
    draftedBullets: [
      {
        claimId: 'CLM-01',
        expression: 'Architected a three-region Kafka and Go telemetry ingestion fabric sustaining 510M+ daily sensor events with 380ms p95 audit query availability.',
      },
      {
        claimId: 'CLM-03',
        expression: 'Designed an immutable two-tier Approval Ledger and automated passage-locator verifier that isolates unreviewed local drafts from operator-approved production records.',
      },
      {
        claimId: 'CLM-02',
        expression: 'Executed a zero-downtime dual-write migration across 14 AWS PostgreSQL accounts and S3 archives, reducing p99 analytical latency by 41% (920ms to 540ms).',
      },
      {
        claimId: 'CLM-04',
        expression: 'Integrated municipal water-grid SCADA streams into audited public-sector compliance reporting pipelines with deterministic lineage tracking.',
      },
      {
        claimId: 'CLM-05',
        expression: 'Standardized versioned Protobuf and JSON Schema contracts across nine years of distributed Go, TypeScript, and Python streaming platforms.',
      },
    ],
  },
  C3: {
    artifactId: 'RES-2026-418-rc1',
    mintedAt: '2026-12-05 09:04 UTC',
    sections: [
      { section: 'Header & Positioning', items: 1, status: 'Minted' },
      { section: 'Executive Summary', items: 1, status: 'Minted' },
      { section: 'Experience (3 Roles, 8 Bullets)', items: 8, status: 'Minted — 100% PRISM-traced' },
      { section: 'Core Architecture & Stack', items: 4, status: 'Minted' },
      { section: 'Education & Governance', items: 2, status: 'Minted' },
    ],
    lineageCount: '8 / 8 bullets bound to verified B4 locators',
  },
  C4: {
    candidateId: 'RES-2026-418',
    checks: [
      { name: 'Zero unsupported claims', status: 'Pass', detail: 'FedRAMP Moderate checked-zero exclusion enforced; 0 fabricated metrics.' },
      { name: 'Locator lineage completeness', status: 'Pass', detail: 'Every bullet maps cleanly to BND-01..BND-07.' },
      { name: 'Page budget & ATS layout', status: 'Pass', detail: 'Single-column semantic structure, 1.8 pages rendered.' },
      { name: 'Chronology & date consistency', status: 'Pass', detail: '2017–2026 spans contiguous with zero overlaps.' },
    ],
  },
  C5: {
    releaseId: 'RES-2026-418-FINAL',
    candidate: {
      name: 'Elena Vance',
      headline: 'Principal Systems Architect — Distributed Telemetry, Provenance & Governance',
      contact: 'Seattle, WA · elena.vance@local-demo.invalid · github.com/evance-arch',
      summary:
        'Systems architect with 9 years building multi-region operational telemetry pipelines, deterministic approval state machines, and zero-downtime cloud data platforms in Go, TypeScript, and Python. Track record of sustaining 510M+ daily sensor events with sub-second auditability and verifiable passage-level provenance.',
      experience: [
        {
          role: 'Principal Telemetry Architect',
          org: 'Meridian Grid Systems',
          dates: '2022 – 2026',
          bullets: [
            'Architected a three-region Kafka and Go telemetry ingestion fabric processing 510M daily sensor events with 380ms p95 audit query availability.',
            'Designed a deterministic two-tier Approval Ledger separating unreviewed local worker payloads from operator-approved immutable check-in revisions.',
            'Implemented an automated passage-locator verification engine that re-hashes cited corpus spans and blocks release on locator drift.',
            'Executed a zero-downtime dual-write cutover across 14 AWS PostgreSQL accounts and S3 archives, cutting p99 analytical latency by 41% (920ms to 540ms).',
          ],
        },
        {
          role: 'Staff Systems Engineer',
          org: 'Cascadia Civic Data',
          dates: '2019 – 2022',
          bullets: [
            'Integrated municipal water-grid SCADA feeds into regulated public-sector compliance reporting pipelines (EPA SDWIS) with full lineage audit trails.',
            'Chaired weekly architecture RFC reviews for 6 staff and senior engineers and standardized blameless SEV-1/SEV-2 postmortems across 4 teams.',
          ],
        },
        {
          role: 'Senior Backend Engineer',
          org: 'Harborline Systems',
          dates: '2017 – 2019',
          bullets: [
            'Built distributed event-streaming pipelines in Go, TypeScript, and Python backed by versioned Protobuf and JSON Schema registries.',
            'Automated contract compatibility gates in CI, eliminating breaking downstream schema regressions across 18 microservices.',
          ],
        },
      ],
      skills: [
        'Languages: Go, TypeScript, Python, SQL',
        'Streaming & Storage: Kafka, Multi-Account PostgreSQL, S3 Object Tiering, Protobuf / JSON Schema',
        'Governance & Reliability: Deterministic State Machines, Passage Provenance, RFC / Postmortem Leadership',
      ],
      education: 'B.S. Computer Engineering, University of Washington',
    },
  },
};
