import { useCallback, useEffect, useState } from "react";

interface B4Binding {
  node_id: string;
  label: string;
  verdict: string;
  evidence_id: string | null;
  locator: string | null;
  strength: string | null;
  reason: string;
}

interface B4Response {
  ok?: boolean;
  status?: string;
  b5_ready?: boolean;
  message?: string;
  verdicts?: B4Binding[];
  summary?: { totalNodes?: number; verified?: number; downgraded?: number; rejected?: number; checkedZero?: number; bindingCoverage?: number };
}

export default function B4VerifyBindingsPanel() {
  const [storeDir, setStoreDir] = useState("B1-RUN-01");
  const [result, setResult] = useState<B4Response | null>(null);
  const [busy, setBusy] = useState(false);

  const call = useCallback(async (path: string, method: string) => {
    setBusy(true);
    try {
      const url = method === "GET" ? path + "?store_dir=" + encodeURIComponent(storeDir) : path;
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "GET" ? undefined : JSON.stringify({ store_dir: storeDir }),
      });
      setResult((await response.json()) as B4Response);
    } catch (error) {
      setResult({ ok: false, status: "FAIL", message: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  }, [storeDir]);

  useEffect(() => { void call("/api/chambers/b4/status", "GET"); }, [call]);

  return (
    <section className="mt-6 rounded-md border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-900">B4 — Verify bindings</h3>
      <p className="mt-1 text-[13px] text-slate-600">Independently verifies B3 sealed bindings: locator resolves, quote matches corpus, strength confirmed or downgraded, checked-zero stays checked-zero. Synthetic placeholder corpus; not live Voyant.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input aria-label="B4 store directory" className="rounded border border-slate-300 px-2 py-1 text-[13px]" value={storeDir} onChange={(event) => setStoreDir(event.target.value)} />
        <button type="button" disabled={busy} onClick={() => void call("/api/chambers/b4/status", "GET")} className="rounded border border-slate-300 px-3 py-1 text-[13px]">Status</button>
        <button type="button" disabled={busy} onClick={() => void call("/api/chambers/b4/execute", "POST")} className="rounded bg-slate-900 px-3 py-1 text-[13px] text-white">Run B4</button>
        <button type="button" disabled={busy} onClick={() => void call("/api/chambers/b4/freeze", "POST")} className="rounded bg-emerald-700 px-3 py-1 text-[13px] text-white">Approve / freeze</button>
      </div>
      {result ? (
        <div className="mt-3 text-[13px] text-slate-700">
          <p>Status: {result.status ?? "unknown"}{result.b5_ready ? " — b5_ready" : ""}</p>
          {result.summary ? <p>Verified {result.summary.verified ?? 0}/{result.summary.totalNodes ?? 0} · downgraded {result.summary.downgraded ?? 0} · rejected {result.summary.rejected ?? 0} · checked-zero {result.summary.checkedZero ?? 0} · coverage {result.summary.bindingCoverage ?? 0}</p> : null}
          {result.message ? <p className="text-red-700">{result.message}</p> : null}
          <ul className="mt-2 space-y-1">
            {(result.verdicts ?? []).map((binding) => (
              <li key={binding.node_id}>{binding.label} — {binding.verdict}{binding.locator ? " · " + binding.locator : ""}{binding.strength ? " · " + binding.strength : ""}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mt-3 text-[13px] text-slate-500">B5 is not connected in this build; B4 approval seals the verified bindings and marks b5_ready.</p>
    </section>
  );
}
