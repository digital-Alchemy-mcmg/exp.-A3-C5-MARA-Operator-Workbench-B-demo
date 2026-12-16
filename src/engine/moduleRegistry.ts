import { CHAMBER_DEFINITIONS } from '../data/workflowStructure';
import { A3ManualSuccessResponse, a3ModuleAdapter } from '../modules/a3ModuleAdapter';
import { b1ModuleAdapter } from '../modules/b1ModuleAdapter';
import { b2ModuleAdapter } from '../modules/b2ModuleAdapter';
import { b3ModuleAdapter } from '../modules/b3ModuleAdapter';
import { b4ModuleAdapter } from '../modules/b4ModuleAdapter';
import { b5ModuleAdapter } from '../modules/b5ModuleAdapter';
import {
  ChamberDependencyItem,
  ChamberExecutionMode,
  ChamberId,
  ChamberInputField,
  ChamberInputSubmission,
  ChamberInputValidationResult,
  ChamberModuleAdapter,
  ChamberModuleRegistry,
  ChamberUpstreamReference,
  WorkflowState,
} from '../types/mara';

export const EMPTY_MODULE_REGISTRY: ChamberModuleRegistry = {};

export const DEFAULT_MODULE_REGISTRY: ChamberModuleRegistry = {
  A3: a3ModuleAdapter,
  B1: b1ModuleAdapter,
  B2: b2ModuleAdapter,
  B3: b3ModuleAdapter,
  B4: b4ModuleAdapter,
  B5: b5ModuleAdapter,
};

export function getChamberModuleAdapter(
  registry: ChamberModuleRegistry | undefined,
  chamberId: ChamberId
): ChamberModuleAdapter | null {
  return registry?.[chamberId] ?? null;
}

export function resolveExecutionMode(
  adapter: ChamberModuleAdapter | null
): ChamberExecutionMode {
  return adapter ? adapter.executionMode : 'unconnected';
}

const ORDERED_CHAMBERS: ChamberId[] = [
  'A1', 'A2', 'A3', 'A4', 'A5',
  'B1', 'B2', 'B3', 'B4', 'B5',
  'C1', 'C2', 'C3', 'C4', 'C5',
];

function getUpstreamChamberId(chamberId: ChamberId): ChamberId | null {
  const idx = ORDERED_CHAMBERS.indexOf(chamberId);
  if (idx <= 0) return null;
  return ORDERED_CHAMBERS[idx - 1];
}

function parseOptionalInt(raw: string, fallback: number): number | typeof NaN {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) ? parsed : Number.NaN;
}

export function buildChamberInputSubmission(
  state: WorkflowState,
  chamberId: ChamberId,
  options?: {
    runId?: string;
    attemptNumber?: number;
    adapter?: ChamberModuleAdapter | null;
  }
): ChamberInputSubmission {
  const def = CHAMBER_DEFINITIONS[chamberId];
  const runtime = state.chambers[chamberId];
  const adapter = options?.adapter ?? null;
  const executionMode = resolveExecutionMode(adapter);
  const runId = options?.runId ?? runtime.activeRunId ?? `${chamberId}-PREFLIGHT`;
  const attemptNumber = options?.attemptNumber ?? runtime.runCount;

  const upstreamReferences: ChamberUpstreamReference[] = [];
  const requiredFields: ChamberInputField[] = [];
  const optionalFields: ChamberInputField[] = [];
  const validationResults: ChamberInputValidationResult[] = [];

  let source: string | null = null;
  let version: string | null = null;
  let payload: unknown = null;

  if (chamberId === 'A1') {
    const c = state.scoutCriteria;
    const socPresent = c.socCode.trim().length > 0;
    const naicsPresent = c.naicsCode.trim().length > 0;
    const zipPresent = c.zipCode.trim().length > 0;
    const hasRequired = socPresent && naicsPresent && zipPresent;

    const maxMiles = parseOptionalInt(c.maxMiles, 20);
    const minRun = parseOptionalInt(c.minRun, 5);
    const maxRun = parseOptionalInt(c.maxRun, 15);
    const boundsValid =
      Number.isInteger(maxMiles) &&
      Number.isInteger(minRun) &&
      Number.isInteger(maxRun) &&
      maxMiles > 0 &&
      minRun >= 1 &&
      minRun <= maxRun &&
      maxRun <= 25;

    source = 'Operator Tab 03 search-scope intake';
    version = 'Tab03-10field';

    const searchParamsPayload = {
      soc_code: c.socCode.trim(),
      soc_alternative: c.socAlternative.trim(),
      naics_code: c.naicsCode.trim(),
      naics_alternative: c.naicsAlternative.trim(),
      zip_code: c.zipCode.trim(),
      max_miles: Number.isInteger(maxMiles) ? maxMiles : c.maxMiles.trim(),
      min_run: Number.isInteger(minRun) ? minRun : c.minRun.trim(),
      max_run: Number.isInteger(maxRun) ? maxRun : c.maxRun.trim(),
      anti_pattern: c.antiPattern.trim() ? c.antiPattern.trim() : null,
      collect_all_criteria_for_anti_pattern: c.collectAllCriteriaForAntiPattern,
    };

    payload = {
      search_params: searchParamsPayload,
      disk_id: c.diskId.trim() || 'DISK-RUN1',
      cartridge_id: c.cartridgeId.trim() || 'CART-RUN1',
      payload_id: c.payloadId.trim() || 'PAY-RUN1',
      assigned_agent_id: c.assignedAgentId.trim() ? c.assignedAgentId.trim() : null,
    };

    requiredFields.push(
      { key: 'soc_code', label: 'SOC code', required: true, present: socPresent, value: c.socCode.trim() || undefined },
      { key: 'naics_code', label: 'NAICS code', required: true, present: naicsPresent, value: c.naicsCode.trim() || undefined },
      { key: 'zip_code', label: 'ZIP code', required: true, present: zipPresent, value: c.zipCode.trim() || undefined }
    );

    optionalFields.push(
      { key: 'soc_alternative', label: 'SOC alternative', required: false, present: Boolean(c.socAlternative.trim()), value: c.socAlternative.trim() || undefined },
      { key: 'naics_alternative', label: 'NAICS alternative', required: false, present: Boolean(c.naicsAlternative.trim()), value: c.naicsAlternative.trim() || undefined },
      { key: 'max_miles', label: 'Max miles (default 20)', required: false, present: Boolean(c.maxMiles.trim()), value: maxMiles },
      { key: 'min_run', label: 'Min run (default 5)', required: false, present: Boolean(c.minRun.trim()), value: minRun },
      { key: 'max_run', label: 'Max run (default 15, cap 25)', required: false, present: Boolean(c.maxRun.trim()), value: maxRun },
      { key: 'anti_pattern', label: 'Anti-pattern', required: false, present: Boolean(c.antiPattern.trim()), value: c.antiPattern.trim() || null },
      { key: 'collect_all_criteria_for_anti_pattern', label: 'Collect all criteria for anti-pattern', required: false, present: true, value: c.collectAllCriteriaForAntiPattern },
      { key: 'disk_id', label: 'Disk ID', required: false, present: Boolean(c.diskId.trim()), value: c.diskId.trim() || 'DISK-RUN1' },
      { key: 'cartridge_id', label: 'Cartridge ID', required: false, present: Boolean(c.cartridgeId.trim()), value: c.cartridgeId.trim() || 'CART-RUN1' },
      { key: 'payload_id', label: 'Payload ID', required: false, present: Boolean(c.payloadId.trim()), value: c.payloadId.trim() || 'PAY-RUN1' },
      { key: 'assigned_agent_id', label: 'Assigned agent ID', required: false, present: Boolean(c.assignedAgentId.trim()), value: c.assignedAgentId.trim() || null }
    );

    validationResults.push(
      {
        field: 'requiredCodes',
        valid: hasRequired,
        message: hasRequired
          ? 'Required soc_code, naics_code, and zip_code are present.'
          : 'Enter soc_code, naics_code, and zip_code before starting A1.',
      },
      {
        field: 'bounds',
        valid: boundsValid,
        message: boundsValid
          ? 'Radius and run limits satisfy max_miles > 0 and 1 <= min_run <= max_run <= 25.'
          : 'Bounds violation detected (a1_scout_compile.py enforces max_miles > 0 and 1 <= min_run <= max_run <= 25).',
      },
      {
        field: 'isolation',
        valid: true,
        message: 'Tab 02 instructions, title fields (INV-A01), and candidate keys (INV-A02) are excluded from Tab 03 input.',
      }
    );
  } else if (chamberId === 'A3') {
    const d = state.manualJobIngressDraft;
    const rawPostingPresent = d.rawPosting.trim().length > 0;
    const priorPayload = (runtime.egress?.payload ?? null) as A3ManualSuccessResponse | null;
    const hasPriorForRetry = Boolean(
      priorPayload?.a3_result?.a3_receipt_ref &&
        priorPayload?.intake_ref &&
        priorPayload?.store_dir
    );

    source = 'OPERATOR_SUPPLIED_TEXT (Manual Job Ingress)';
    version = 'SCOUT_MANUAL_SUBMISSION_v1';

    payload = {
      raw_posting: d.rawPosting,
      company: d.company.trim() ? d.company.trim() : null,
      title: d.title.trim() ? d.title.trim() : null,
      location: d.location.trim() ? d.location.trim() : null,
      pay: d.pay.trim() ? d.pay.trim() : null,
      source_url: d.sourceUrl.trim() ? d.sourceUrl.trim() : null,
      run_id: d.runId.trim() ? d.runId.trim() : null,
      ...(hasPriorForRetry && priorPayload
        ? {
            store_dir: priorPayload.store_dir,
            intake_ref: priorPayload.intake_ref,
            prior_a3_ref: priorPayload.a3_result.a3_receipt_ref,
            prior_observation_uuid:
              priorPayload.sidecar?.observations?.[0]?.observation_uuid ?? null,
            prior_first_commit_utc: priorPayload.sidecar?.first_commit_utc ?? null,
            prior_receipt_id: priorPayload.a3_result.a3_receipt?.receipt_id ?? null,
          }
        : {}),
    };

    upstreamReferences.push(
      {
        chamberId: 'A1',
        label: 'A1 Search setup (Disconnected — Replaced by Manual Job Ingress)',
        artifactId: null,
        version: null,
        available: false,
      },
      {
        chamberId: 'A2',
        label: 'A2 Runner dispatch and return (Disconnected — Replaced by Manual Job Ingress)',
        artifactId: null,
        version: null,
        available: false,
      }
    );

    requiredFields.push({
      key: 'raw_posting',
      label: 'raw_posting (verbatim posting text)',
      required: true,
      present: rawPostingPresent,
      value: rawPostingPresent ? `${d.rawPosting.length} chars` : undefined,
    });

    optionalFields.push(
      { key: 'company', label: 'company', required: false, present: Boolean(d.company.trim()), value: d.company.trim() || null },
      { key: 'title', label: 'title', required: false, present: Boolean(d.title.trim()), value: d.title.trim() || null },
      { key: 'location', label: 'location', required: false, present: Boolean(d.location.trim()), value: d.location.trim() || null },
      { key: 'pay', label: 'pay', required: false, present: Boolean(d.pay.trim()), value: d.pay.trim() || null },
      { key: 'source_url', label: 'source_url', required: false, present: Boolean(d.sourceUrl.trim()), value: d.sourceUrl.trim() || null },
      { key: 'run_id', label: 'run_id', required: false, present: Boolean(d.runId.trim()), value: d.runId.trim() || null }
    );

    validationResults.push(
      {
        field: 'raw_posting',
        valid: rawPostingPresent,
        message: rawPostingPresent
          ? 'Non-empty raw_posting captured verbatim without rewriting or trimming.'
          : 'Non-empty raw_posting is required before starting A3.',
      },
      {
        field: 'bypass_non_forgery',
        valid: true,
        message: 'A1 Disk & A2 Retrieval Bypassed (null — not forged).',
      }
    );
  } else if (chamberId === 'B1') {
  const draft = state.b1DecoupleDraft;
  const hasDraft = Boolean(
    draft && draft.rawPosting.trim() && draft.runId.trim() && draft.targetId.trim(),
  );
  const validTaxonomy = (draft?.requirementsTaxonomy ?? []).filter(
    (item) =>
      item.label.trim() !== '' &&
      (item.classification === 'HARD_REQUIREMENT' ||
        item.classification === 'SOFT_REQUIREMENT'),
  );
  const hasTaxonomy = validTaxonomy.length >= 1;

  if (hasDraft && draft) {
    source = `B1 decouple draft ${draft.runId}`;
    version = draft.runId;
    payload = {
      rawPosting: draft.rawPosting,
      runId: draft.runId,
      targetId: draft.targetId,
      candidateId: draft.candidateId ?? null,
      requirementsTaxonomy: draft.requirementsTaxonomy,
      lineage: draft.lineage,
    };
    upstreamReferences.push({
      chamberId: 'A5',
      label: 'A5 Disposition or admitted supplied posting',
      artifactId: state.admittedPosting?.jobId ?? null,
      version: state.admittedPosting?.jobId ?? null,
      available:
        state.entryMode === 'supplied_job' && state.admittedPosting !== null,
    });
  }

  validationResults.push(
    {
      field: 'rawPosting',
      valid: Boolean(draft?.rawPosting.trim()),
      message: draft?.rawPosting.trim()
        ? 'Raw posting present.'
        : 'Raw posting is empty — enter and admit a posting first.',
    },
    {
      field: 'runId',
      valid: Boolean(draft?.runId.trim()),
      message: draft?.runId.trim() ? 'Run id present.' : 'Run id is empty.',
    },
    {
      field: 'targetId',
      valid: Boolean(draft?.targetId.trim()),
      message: draft?.targetId.trim() ? 'Target id present.' : 'Target id is empty.',
    },
    {
      field: 'requirementsTaxonomy',
      valid: hasTaxonomy,
      message: hasTaxonomy
        ? `${validTaxonomy.length} requirement(s) in the taxonomy.`
        : 'Add at least one requirement with a label and a HARD_REQUIREMENT or SOFT_REQUIREMENT classification.',
    },
  );
  } else if (chamberId === 'B2') {
    const b1 = state.chambers.B1;
    const b1Payload = b1.egress?.payload as {
      b1_result?: {
        run_id?: string;
        receipt?: { target_source_sha256?: string };
      };
      b1_result_sha256?: string;
    } | null | undefined;
    const storeDir = b1.activeRunId ?? b1Payload?.b1_result?.run_id ?? state.b1DecoupleDraft?.runId ?? '';
    const admittedTargetTextSha256 = b1Payload?.b1_result?.receipt?.target_source_sha256 ?? null;
    const b1ResultSha256 = b1Payload?.b1_result_sha256 ?? null;
    const b1Sealed = b1.status === 'approved';
    const hasStoreDir = storeDir.trim() !== '';
    const hasTargetSha = admittedTargetTextSha256 !== null && admittedTargetTextSha256.trim() !== '';

    if (hasStoreDir && b1Sealed) {
      source = `B1 sealed result ${storeDir}`;
      version = storeDir;
      payload = {
        storeDir,
        admittedTargetTextSha256,
        grants: ['READ:TEMPORARY_TARGET_TAGS'],
        b1ResultSha256,
        b1Sealed,
      };
      upstreamReferences.push({
        chamberId: 'B1',
        label: 'B1 Decouple sealed result',
        artifactId: b1.egress?.artifactId ?? null,
        version: b1.approvedVersion ?? null,
        available: b1.status === 'approved',
      });
    }

    validationResults.push(
      {
        field: 'b1Approved',
        valid: b1Sealed,
        message: b1Sealed
          ? 'B1 is approved and sealed.'
          : 'B1 must be approved and sealed before B2 starts.',
      },
      {
        field: 'storeDir',
        valid: hasStoreDir,
        message: hasStoreDir
          ? `B1 store directory present (${storeDir}).`
          : 'B1 store directory is missing.',
      },
      {
        field: 'admittedTargetTextSha256',
        valid: hasTargetSha,
        message: hasTargetSha
          ? 'Admitted target text SHA-256 present.'
          : 'Admitted target text SHA-256 is missing.',
      },
    );
  } else {
    const upstreamId = getUpstreamChamberId(chamberId);
    const upstream = upstreamId ? state.chambers[upstreamId] : null;
    const upstreamApproved = upstream?.status === 'approved';
    const upstreamPayload = upstream?.egress?.payload ?? null;

    if (upstreamId && upstream) {
      upstreamReferences.push({
        chamberId: upstreamId,
        label: `${upstreamId} ${CHAMBER_DEFINITIONS[upstreamId].name}`,
        artifactId: upstream.egress?.artifactId ?? null,
        version: upstream.approvedVersion,
        available: upstreamApproved,
      });
    }

    source = upstreamApproved && upstreamId
      ? state.workbook.connectionStatus === 'connected' &&
        upstream?.checkInStatus === 'checked_in'
        ? `Shared library (${upstreamId} ${upstream?.approvedVersion ?? ''})`.trim()
        : `Approved locally (${upstreamId} ${upstream?.approvedVersion ?? ''} — shared library not connected)`.trim()
      : null;
    version = upstream?.approvedVersion ?? null;
    payload = upstreamApproved ? upstreamPayload : null;

    requiredFields.push({
      key: upstreamId ?? 'upstream',
      label: def.inputLabel,
      required: true,
      present: Boolean(upstreamApproved),
      value: upstream?.egress?.artifactId ?? upstream?.approvedVersion ?? undefined,
    });

    validationResults.push({
      field: upstreamId ?? 'upstream',
      valid: Boolean(upstreamApproved),
      message: upstreamApproved
        ? `Upstream gate ${upstreamId} approved (${upstream?.approvedVersion ?? 'approved'}).`
        : `Waiting for upstream gate ${upstreamId ?? 'prior chamber'} approval.`,
    });

    if (chamberId === 'A2' && upstreamApproved && upstreamPayload && typeof upstreamPayload === 'object') {
      const diskRecord = upstreamPayload as Record<string, unknown>;
      const hasRunId = 'run_id' in diskRecord;
      if (!hasRunId) {
        validationResults.push({
          field: 'a2_handoff.run_id',
          valid: false,
          message:
            'Unresolved contract discrepancy: Certified A1 Disk omits run_id, whereas deployed workbench A2 ingress expects run_id on the disk (INTEGRATION_MANIFEST.json).',
        });
      }
    }
  }

  const baseSubmission: ChamberInputSubmission = {
    chamberId,
    flowId: def.flow,
    runId,
    attemptNumber,
    executionMode,
    source,
    version,
    payload,
    requiredFields,
    optionalFields,
    upstreamReferences,
    validationResults,
    rejectionNote: runtime.rejectionReason.trim() || null,
  };

  if (adapter?.validateInput) {
    const adapterValidations = adapter.validateInput(baseSubmission);
    return {
      ...baseSubmission,
      validationResults: [...baseSubmission.validationResults, ...adapterValidations],
    };
  }

  return baseSubmission;
}

export function buildChamberDependencies(
  state: WorkflowState,
  chamberId: ChamberId,
  adapter: ChamberModuleAdapter | null
): ChamberDependencyItem[] {
  const items: ChamberDependencyItem[] = [];

  if (chamberId === 'A1') {
    const hasRequired =
      state.scoutCriteria.socCode.trim().length > 0 &&
      state.scoutCriteria.naicsCode.trim().length > 0 &&
      state.scoutCriteria.zipCode.trim().length > 0;

    items.push({
      id: 'upstream-entry',
      kind: 'upstream_artifact',
      name: 'Operator Tab 03 search-scope parameters',
      status: hasRequired ? 'available' : 'missing',
      detail: hasRequired
        ? `soc_code=${state.scoutCriteria.socCode.trim()}, naics_code=${state.scoutCriteria.naicsCode.trim()}, zip_code=${state.scoutCriteria.zipCode.trim()}`
        : 'Requires soc_code, naics_code, and zip_code.',
    });
  } else if (chamberId === 'A3') {
    const rawPresent = state.manualJobIngressDraft.rawPosting.trim().length > 0;
    const status = state.a3ServerStatus;

    items.push(
      {
        id: 'upstream-manual-ingress',
        kind: 'upstream_artifact',
        name: 'Operator Manual Job Ingress (OPERATOR_SUPPLIED_TEXT)',
        status: rawPresent ? 'available' : 'missing',
        detail: rawPresent
          ? `Verbatim raw_posting provided (${state.manualJobIngressDraft.rawPosting.length} chars).`
          : 'Awaiting non-empty raw_posting text in Inspection.',
      },
      {
        id: 'upstream-a1-a2-bypassed',
        kind: 'upstream_artifact',
        name: 'A1 / A2 Scout upstream lineage',
        status: 'disconnected',
        detail: status
          ? `A1 = ${status.upstreamChambers.A1} · A2 = ${status.upstreamChambers.A2}`
          : 'A1/A2 = Disconnected (Manual Ingress)',
      },
      {
        id: 'downstream-a4',
        kind: 'upstream_artifact',
        name: 'A4 Integrity freeze (downstream)',
        status: 'disconnected',
        detail: status?.downstreamChamber.A4 ?? 'Not connected',
      }
    );
  } else if (chamberId === 'B1') {
    const hasAdmitted = state.entryMode === 'supplied_job' && state.admittedPosting !== null;
    const hasA5 = state.chambers.A5.status === 'approved';
    items.push({
      id: 'upstream-posting',
      kind: 'upstream_artifact',
      name: 'A5 Disposition or admitted supplied posting',
      status: hasAdmitted || hasA5 ? 'available' : 'missing',
      detail: hasAdmitted
        ? `Admitted ${state.admittedPosting!.jobId}`
        : hasA5
        ? `A5 approved (${state.chambers.A5.approvedVersion ?? 'approved'})`
        : 'No admitted posting or approved A5 target yet.',
    });
  } else {
    const upstreamId = getUpstreamChamberId(chamberId);
    if (upstreamId) {
      const upstream = state.chambers[upstreamId];
      items.push({
        id: `upstream-${upstreamId}`,
        kind: 'upstream_artifact',
        name: `${upstreamId} ${CHAMBER_DEFINITIONS[upstreamId].name}`,
        status: upstream.status === 'approved' ? 'available' : 'missing',
        detail:
          upstream.status === 'approved'
            ? `Approved (${upstream.approvedVersion ?? 'approved'})`
            : `Upstream gate currently ${upstream.status}.`,
      });
    }
  }

  items.push({
    id: `module-${chamberId}`,
    kind: 'module',
    name: adapter ? `${adapter.moduleName} (${adapter.moduleId})` : `${chamberId} computational module`,
    status: adapter ? 'available' : 'disconnected',
    detail: adapter
      ? `Version ${adapter.moduleVersion} (${adapter.executionMode === 'live_module' ? 'Live module' : 'Synthetic demonstration'})`
      : 'No computational module is connected for this chamber.',
  });

  items.push({
    id: 'service-workbook',
    kind: 'external_service',
    name: 'Cloud Workbook & Shared Library',
    status: state.workbook.connectionStatus === 'connected' ? 'available' : 'disconnected',
    detail:
      state.workbook.connectionStatus === 'connected'
        ? 'Connected'
        : 'Not connected — operating with local session state only.',
  });


  if (adapter?.requiredDependencies) {
    const a3Status = chamberId === 'A3' ? state.a3ServerStatus : null;
  const b1Status = chamberId === 'B1' ? state.b1ServerStatus : null;
  const b2Status = chamberId === 'B2' ? state.b2ServerStatus : null;
    for (const dep of adapter.requiredDependencies) {
      if (chamberId === 'A3' && a3Status) {
        if (dep.id === 'dep-a3-python-runtime') {
          const hasPy = Boolean(a3Status.pythonVersion && a3Status.pythonExecutable);
          const isCompatible =
            a3Status.runtimeCompatible ??
            Boolean(a3Status.pythonVersion?.startsWith('Python 3.12.'));
          const hasNs = a3Status.defaultScoutNamespaceUuidAvailable;
          const versionTuple =
            Array.isArray(a3Status.pythonVersionInfo) && a3Status.pythonVersionInfo.length >= 3
              ? `version_info=(${a3Status.pythonVersionInfo.join(', ')})`
              : null;
          items.push({
            id: dep.id,
            kind: dep.kind,
            name: dep.name,
            status: !hasPy
              ? 'missing'
              : !isCompatible
              ? 'incompatible'
              : hasNs
              ? 'available'
              : 'missing',
            detail: hasPy
              ? `${a3Status.pythonVersion}${versionTuple ? ` · ${versionTuple}` : ''} (${a3Status.pythonExecutable}) · ${isCompatible ? 'Compatible with' : 'INCOMPATIBLE with'} declared ${a3Status.declaredRuntime} · DEFAULT_SCOUT_NAMESPACE_UUID=${hasNs ? 'available' : 'missing'}${a3Status.runtimeError ? ` · ${a3Status.runtimeError}` : ''}`
              : a3Status.runtimeError ?? `Python 3.12.x interpreter unavailable on host (${a3Status.declaredRuntime}).`,
          });
          continue;
        }
        if (dep.id === 'dep-a3-source') {
          items.push({
            id: dep.id,
            kind: dep.kind,
            name: dep.name,
            status: a3Status.sourceIntegrity.a3ScriptMatched ? 'available' : 'missing',
            detail: a3Status.sourceIntegrity.a3ScriptSha256
              ? `${a3Status.sourceIntegrity.a3ScriptMatched ? 'Verified' : 'Mismatch'} SHA-256: ${a3Status.sourceIntegrity.a3ScriptSha256}`
              : 'Missing Mara/A/a3/a3_evidence_processor.py',
          });
          continue;
        }
        if (dep.id === 'dep-a3-common-source') {
          items.push({
            id: dep.id,
            kind: dep.kind,
            name: dep.name,
            status: a3Status.sourceIntegrity.commonScriptMatched ? 'available' : 'missing',
            detail: a3Status.sourceIntegrity.commonScriptSha256
              ? `${a3Status.sourceIntegrity.commonScriptMatched ? 'Verified' : 'Mismatch'} SHA-256: ${a3Status.sourceIntegrity.commonScriptSha256}`
              : 'Missing Mara/A/common.py',
          });
          continue;
        }
      }
    if (chamberId === 'B1' && b1Status) {
      if (dep.id === 'dep-python-runtime') {
        const hasPy = Boolean(b1Status.pythonVersion && b1Status.pythonExecutable);
        const isCompatible =
          b1Status.runtimeCompatible ??
          Boolean(b1Status.pythonVersion?.startsWith('Python 3.12.'));
        items.push({
          id: dep.id,
          kind: dep.kind,
          name: dep.name,
          status: !hasPy ? 'missing' : !isCompatible ? 'incompatible' : 'available',
          detail: hasPy
            ? `${b1Status.pythonVersion} (${b1Status.pythonExecutable}) · ${isCompatible ? 'Compatible with' : 'INCOMPATIBLE with'} declared ${b1Status.declaredRuntime}`
            : `Python 3.12.x interpreter unavailable on host (${b1Status.declaredRuntime}).`,
        });
        continue;
      }
      if (dep.id === 'dep-b1-source') {
        items.push({
          id: dep.id,
          kind: dep.kind,
          name: dep.name,
          status: b1Status.sourceIntegrity.b1ScriptMatched ? 'available' : 'missing',
          detail: b1Status.sourceIntegrity.b1ScriptMatched
            ? `b1_decouple.py sha256 matched (${b1Status.sourceIntegrity.b1ScriptSha256 ?? 'unknown'}).`
            : `b1_decouple.py sha256 mismatch (expected ${dep.requiredVersion ?? 'unknown'}).`,
        });
        continue;
      }
      if (dep.id === 'dep-common-source') {
        items.push({
          id: dep.id,
          kind: dep.kind,
          name: dep.name,
          status: b1Status.sourceIntegrity.commonScriptMatched ? 'available' : 'missing',
          detail: b1Status.sourceIntegrity.commonScriptMatched
            ? `common.py sha256 matched (${b1Status.sourceIntegrity.commonScriptSha256 ?? 'unknown'}).`
            : `common.py sha256 mismatch (expected ${dep.requiredVersion ?? 'unknown'}).`,
        });
        continue;
      }
    }
      if (chamberId === 'B2' && b2Status) {
        if (dep.id === 'dep-python-runtime') {
          const hasPy = Boolean(b2Status.pythonVersion && b2Status.pythonExecutable);
          const isCompatible =
            b2Status.runtimeCompatible ??
            Boolean(b2Status.pythonVersion?.startsWith('Python 3.12.'));
          items.push({
            id: dep.id,
            kind: dep.kind,
            name: dep.name,
            status: !hasPy ? 'missing' : !isCompatible ? 'incompatible' : 'available',
            detail: hasPy
              ? `${b2Status.pythonVersion} (${b2Status.pythonExecutable}) · ${isCompatible ? 'Compatible with' : 'INCOMPATIBLE with'} declared ${b2Status.declaredRuntime}`
              : `Python 3.12.x interpreter unavailable on host (${b2Status.declaredRuntime}).`,
          });
          continue;
        }
        if (dep.id === 'dep-b2-source') {
          items.push({
            id: dep.id,
            kind: dep.kind,
            name: dep.name,
            status: b2Status.sourceIntegrity.b2ScriptMatched ? 'available' : 'missing',
            detail: b2Status.sourceIntegrity.b2ScriptMatched
              ? `b2_target_tree.py sha256 matched (${b2Status.sourceIntegrity.b2ScriptSha256 ?? 'unknown'})`
              : `b2_target_tree.py sha256 mismatch (expected ${dep.requiredVersion ?? 'unknown'})`,
          });
          continue;
        }
        if (dep.id === 'dep-b1-source') {
          items.push({
            id: dep.id,
            kind: dep.kind,
            name: dep.name,
            status: b2Status.sourceIntegrity.b1ScriptMatched ? 'available' : 'missing',
            detail: b2Status.sourceIntegrity.b1ScriptMatched
              ? `b1_decouple.py sha256 matched (${b2Status.sourceIntegrity.b1ScriptSha256 ?? 'unknown'})`
              : `b1_decouple.py sha256 mismatch (expected ${dep.requiredVersion ?? 'unknown'})`,
          });
          continue;
        }
        if (dep.id === 'dep-common-source') {
          items.push({
            id: dep.id,
            kind: dep.kind,
            name: dep.name,
            status: b2Status.sourceIntegrity.commonScriptMatched ? 'available' : 'missing',
            detail: b2Status.sourceIntegrity.commonScriptMatched
              ? `common.py sha256 matched (${b2Status.sourceIntegrity.commonScriptSha256 ?? 'unknown'})`
              : `common.py sha256 mismatch (expected ${dep.requiredVersion ?? 'unknown'})`,
          });
          continue;
        }
      }

      items.push({
        id: dep.id,
        kind: dep.kind,
        name: dep.name,
        status: 'unverified',
        detail: dep.requiredVersion
          ? `Required version ${dep.requiredVersion} (declared by module)`
          : 'Declared by connected module.',
      });
    }
  }

  return items;
}
