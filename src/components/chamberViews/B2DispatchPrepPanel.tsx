import type { B2ServerStatus, ChamberRuntime } from '../../types/mara';

interface B2DispatchPrepPanelProps {
  b1Runtime: ChamberRuntime;
  b2Runtime: ChamberRuntime;
  b2ServerStatus: B2ServerStatus | null;
}

/**
 * B2 dispatch preparation: the upstream B1 gate, the B2 bridge and source
 * integrity, and the fixed dispatch configuration. B2 reads only the sealed
 * B1 envelope from .mara_runtime/b_store/<b1-run-id>/; it never reads raw
 * posting text or candidate fields. Execution itself starts from the B2 row
 * (Start), and Approve seals the tree through the freeze route.
 */
export default function B2DispatchPrepPanel({
  b1Runtime,
  b2Runtime,
  b2ServerStatus,
}: B2DispatchPrepPanelProps) {
  const b1Sealed = b1Runtime.status === "approved";
  const b1RunId = b1Runtime.activeRunId;
  const integrity = b2ServerStatus?.sourceIntegrity;
  const bridgeReady = Boolean(
    b2ServerStatus?.ok &&
      b2ServerStatus.runtimeCompatible &&
      integrity?.commonScriptMatched &&
      integrity?.b1ScriptMatched &&
      integrity?.b2ScriptMatched,
  );
  const gateGreen = b1Sealed && bridgeReady;
  const nextRunId = `B2-RUN-${String(b2Runtime.runCount + 1).padStart(2, "0")}`;
  const downstreamB3 = b2ServerStatus?.downstreamChamber?.B3 ?? "Not connected";
  return (
    <div className="rounded-md border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="text-[14px] font-semibold text-slate-950">B2 dispatch prep</h4>
          <p className="mt-0.5 text-[13px] text-slate-700">
            B2 builds the Parachute target tree from the sealed B1 envelope.
            Candidate-blind: B2 never reads raw posting text or candidate fields.
          </p>
        </div>
        {gateGreen ? (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[12px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
            Ready to dispatch
          </span>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-[12px] font-semibold text-red-800 ring-1 ring-red-200">
            FAIL-CLOSED
          </span>
        )}
      </div>
      <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3">
        <h5 className="text-[13px] font-semibold text-slate-950">Upstream gate - B1 sealed envelope</h5>
        {b1Sealed ? (
          <p className="mt-1 text-[13px] text-emerald-800">
            B1 approved and sealed. B2 may start.
          </p>
        ) : (
          <p className="mt-1 text-[13px] text-red-800">
            B1 is {b1Runtime.status}. B2 cannot start until B1 is approved and sealed.
          </p>
        )}
        <dl className="mt-2 space-y-1 text-[13px] text-slate-700">
          <div className="flex justify-between gap-4">
            <dt className="font-medium">B1 run</dt>
            <dd className="font-mono">{b1RunId ?? "Not started"}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="font-medium">Sealed envelope</dt>
            <dd className="font-mono">{b1RunId ? `.mara_runtime/b_store/${b1RunId}/` : "Not available"}</dd>
          </div>
        </dl>
        <p className="mt-2 text-[12px] text-slate-600">
          Envelope files: b1_result.json, b1_host_state.json, b1_seal_receipt.json. No raw posting text is read.
        </p>
      </div>
      <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3">
        <h5 className="text-[13px] font-semibold text-slate-950">B2 bridge - Python 3.12 and source integrity</h5>
        {b2ServerStatus === null ? (
          <p className="mt-1 text-[13px] text-slate-700">Bridge not probed yet.</p>
        ) : (
          <dl className="mt-2 space-y-1 text-[13px] text-slate-700">
            <div className="flex justify-between gap-4">
              <dt className="font-medium">Python executable</dt>
              <dd className="font-mono">{b2ServerStatus.pythonExecutable ?? "Unavailable"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium">Python version</dt>
              <dd className="font-mono">{b2ServerStatus.pythonVersion ?? "Unavailable"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium">Declared runtime</dt>
              <dd className="font-mono">{b2ServerStatus.declaredRuntime}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium">Runtime compatible</dt>
              <dd className="font-mono">{b2ServerStatus.runtimeCompatible ? "Matches 3.12.x" : "Incompatible"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium">common.py SHA-256</dt>
              <dd className="font-mono">{integrity?.commonScriptSha256?.slice(0, 12) ?? "Unavailable"}{" "}{integrity?.commonScriptMatched ? "(matched)" : "(MISMATCH)"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium">b1_decouple.py SHA-256</dt>
              <dd className="font-mono">{integrity?.b1ScriptSha256?.slice(0, 12) ?? "Unavailable"}{" "}{integrity?.b1ScriptMatched ? "(matched)" : "(MISMATCH)"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium">b2_target_tree.py SHA-256</dt>
              <dd className="font-mono">{integrity?.b2ScriptSha256?.slice(0, 12) ?? "Unavailable"}{" "}{integrity?.b2ScriptMatched ? "(matched)" : "(MISMATCH)"}</dd>
            </div>
          </dl>
        )}
      </div>
      <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3">
        <h5 className="text-[13px] font-semibold text-slate-950">Dispatch configuration</h5>
        <dl className="mt-2 space-y-1 text-[13px] text-slate-700">
          <div className="flex justify-between gap-4">
            <dt className="font-medium">Next run id</dt>
            <dd className="font-mono">{nextRunId}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="font-medium">Grants</dt>
            <dd className="font-mono">READ:TEMPORARY_TARGET_TAGS</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="font-medium">Downstream B3</dt>
            <dd className="font-mono">{downstreamB3}</dd>
          </div>
        </dl>
        <p className="mt-2 text-[12px] text-slate-600">
          Start B2 from the B2 row above when the gate is green. Approve after a run seals the tree through the freeze route and marks it ready for B3.
        </p>
        {!gateGreen && (
          <p className="mt-2 text-[13px] font-semibold text-red-800">
            Dispatch is blocked: the gate above must be green before B2 starts.
          </p>
        )}
      </div>
    </div>
  );
}
