import { useCallback, useEffect, useState } from "react";

interface B3Binding {
  node_id: string;
  label: string;
  disposition: string;
  evidence_id: string | null;
  locator: string | null;
  strength: string | null;
  reason: string;
}

interface B3Response {
  ok?: boolean;
  status?: string;
  b4_ready?: boolean;
  message?: string;
  bindings?: B3Binding[];
  summary?: { totalNodes?: number; bound?: number; checkedZero?: number; unbound?: number; bindingCoverage?: number };
}

export default function B3BindEvidencePanel() {
  const [storeDir, setStoreDir] = useState("B1-RUN-01");
  const [result, setResult] = useState<B3Response | null>(null);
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
      setResult((await response.json()) as B3Response);
    } catch (error) {
      setResult({ ok: false, status: "FAIL", message: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  }, [storeDir]);

  useEffect(() => { void call("/api/chambers/b3/status", "GET"); }, [call]);

  return (
    <section className="mt-6 rounded-md border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-900">B3 — Bind evidence</h3>
      <p className="mt-1 text-[13px] text-slate-600">Binds candidate corpus passages to the sealed B2 requirement tree. Unsupported nodes are marked checked-zero. Synthetic placeholder corpus; not live Voyant.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input aria-label="B3 store directory" className="rounded border border-slate-300 px-2 py-1 text-[13px]" value={storeDir} onChange={(event) => setStoreDir(event.target.value)} />
        <button type="button" disabled={busy} onClick={() => void call("/api/chambers/b3/status", "GET")} className="rounded border border-slate-300 px-3 py-1 text-[13px]">Status</button>
        <button type="button" disabled={busy} onClick={() => void call("/api/chambers/b3/execute", "POST")} className="rounded bg-slate-900 px-3 py-1 text-[13px] text-white">Run B3</button>
        <button type="button" disabled={busy} onClick={() => void call("/api/chambers/b3/freeze", "POST")} className="rounded bg-emerald-700 px-3 py-1 text-[13px] text-white">Approve / freeze</button>
      </div>
      {result ? (
        <div className="mt-3 text-[13px] text-slate-700">
          <p>Status: {result.status ?? "unknown"}{result.b4_ready ? " — b4_ready" : ""}</p>
          {result.summary ? <p>Bound {result.summary.bound ?? 0}/{result.summary.totalNodes ?? 0} · checked-zero {result.summary.checkedZero ?? 0} · unbound {result.summary.unbound ?? 0} · coverage {result.summary.bindingCoverage ?? 0}</p> : null}
          {result.message ? <p className="text-red-700">{result.message}</p> : null}
          <ul className="mt-2 space-y-1">
            {(result.bindings ?? []).map((binding) => (
              <li key={binding.node_id}>{binding.label} — {binding.disposition}{binding.locator ? " · " + binding.locator : ""}{binding.strength ? " · " + binding.strength : ""}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mt-3 text-[13px] text-slate-500">B4 is not connected in this build; B3 approval seals the proposed bindings and marks b4_ready.</p>
    </section>
  );
}
