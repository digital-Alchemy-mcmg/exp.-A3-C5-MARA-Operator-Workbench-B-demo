import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import express from 'express';

const execFileAsync = promisify(execFile);
const PORT = 3000;
const ROOT_DIR = process.cwd();
const MARA_A_DIR = path.resolve(ROOT_DIR, 'Mara/A');
const A1_SCRIPT_PATH = path.resolve(MARA_A_DIR, 'a1/a1_scout_compile.py');
const A3_SCRIPT_PATH = path.resolve(MARA_A_DIR, 'a3/a3_evidence_processor.py');
const COMMON_SCRIPT_PATH = path.resolve(MARA_A_DIR, 'common.py');
const MANIFEST_PATH = path.resolve(ROOT_DIR, 'INTEGRATION_MANIFEST.json');
const RUNTIME_A_STORE_ROOT = path.resolve(ROOT_DIR, '.mara_runtime/a_store');

const EXPECTED_A1_SHA256 = 'e77cf5153e32c6f703b3cc162f2011fb32e0df132cbe34de1ff1723dd0313d30';
const EXPECTED_A3_SHA256 = '31f425394060cd7ed4731c56729efbbebd31a1057fe33ca8dba6ae5eb580f503';
const EXPECTED_COMMON_SHA256 = '3a48436ba0197d8a159b3d4ba9e2cc53b4d869cf527dd030c954f39a9fee1939';
const DECLARED_RUNTIME = 'Python 3.12.x standard library';

function resolveConfiguredPythonExecutable(): string | null {
  const candidates = [
    process.env.MARA_PYTHON_312_BIN,
    '/usr/local/bin/python3.12',
    '/opt/python3.12/bin/python3.12',
    '/usr/bin/python3.12',
  ].filter((p): p is string => typeof p === 'string' && p.trim().length > 0);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

interface PythonRuntimeProbe {
  configuredExecutable: string | null;
  sysExecutable: string | null;
  pythonVersion: string | null;
  versionInfo: [number, number, number] | null;
  compatible: boolean;
  error: string | null;
}

const PYTHON_RUNTIME_PROBE_SCRIPT = `
import json, sys
vi = [int(sys.version_info.major), int(sys.version_info.minor), int(sys.version_info.micro)]
print(json.dumps({
    "sysExecutable": sys.executable,
    "versionInfo": vi,
    "pythonVersion": f"Python {vi[0]}.{vi[1]}.{vi[2]}",
    "compatible": (vi[0] == 3 and vi[1] == 12),
}, ensure_ascii=False))
`;

async function probePythonRuntime(): Promise<PythonRuntimeProbe> {
  const configuredExecutable = resolveConfiguredPythonExecutable();
  if (!configuredExecutable) {
    return {
      configuredExecutable: null,
      sysExecutable: null,
      pythonVersion: null,
      versionInfo: null,
      compatible: false,
      error: 'Configured Python 3.12 interpreter was not found (/usr/local/bin/python3.12, /opt/python3.12/bin/python3.12).',
    };
  }

  try {
    const { stdout } = await execFileAsync(configuredExecutable, ['-I', '-B', '-c', PYTHON_RUNTIME_PROBE_SCRIPT]);
    const parsed = JSON.parse(stdout.trim()) as {
      sysExecutable?: string;
      versionInfo?: [number, number, number];
      pythonVersion?: string;
      compatible?: boolean;
    };
    const versionInfo =
      Array.isArray(parsed.versionInfo) && parsed.versionInfo.length >= 3
        ? ([Number(parsed.versionInfo[0]), Number(parsed.versionInfo[1]), Number(parsed.versionInfo[2])] as [
            number,
            number,
            number,
          ])
        : null;
    const compatible = Boolean(versionInfo && versionInfo[0] === 3 && versionInfo[1] === 12);
    const sysExecutable = typeof parsed.sysExecutable === 'string' ? parsed.sysExecutable : configuredExecutable;
    const pythonVersion =
      typeof parsed.pythonVersion === 'string'
        ? parsed.pythonVersion
        : versionInfo
        ? `Python ${versionInfo[0]}.${versionInfo[1]}.${versionInfo[2]}`
        : null;

    return {
      configuredExecutable,
      sysExecutable,
      pythonVersion,
      versionInfo,
      compatible,
      error: compatible
        ? null
        : `Incompatible Python runtime: expected Python 3.12.x, got ${pythonVersion ?? 'unknown'} (${sysExecutable})`,
    };
  } catch (err) {
    return {
      configuredExecutable,
      sysExecutable: null,
      pythonVersion: null,
      versionInfo: null,
      compatible: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function canonicalSort(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalSort(item));
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = canonicalSort(record[key]);
    }
    return sorted;
  }
  return value;
}

function computeDiskSha256(disk: Record<string, unknown>): string {
  const unsigned: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(disk)) {
    if (key !== 'disk_sha256') {
      unsigned[key] = val;
    }
  }
  const compact = JSON.stringify(canonicalSort(unsigned));
  return crypto.createHash('sha256').update(compact, 'utf8').digest('hex');
}

function fileSha256(filePath: string): string | null {
  if (!fs.existsSync(filePath)) return null;
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

const PYTHON_BRIDGE_SCRIPT = `
import json
import sys
from pathlib import Path

if sys.version_info[:2] != (3, 12):
    raise RuntimeError(
        f"Incompatible Python runtime: expected Python 3.12.x, got {sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro} ({sys.executable})"
    )

req = json.loads(sys.stdin.read())
mara_a_dir = req["mara_a_dir"]
if mara_a_dir not in sys.path:
    sys.path.insert(0, mara_a_dir)

from a1.a1_scout_compile import A1CompilationError, compile_certified_a1_disk

try:
    disk = compile_certified_a1_disk(
        search_params=req.get("search_params"),
        disk_id=req.get("disk_id") or "DISK-RUN1",
        cartridge_id=req.get("cartridge_id") or "CART-RUN1",
        payload_id=req.get("payload_id") or "PAY-RUN1",
        assigned_agent_id=req.get("assigned_agent_id"),
    )
    print(json.dumps({"ok": True, "disk": disk}, ensure_ascii=False))
except A1CompilationError as exc:
    print(json.dumps({"ok": False, "errorType": "A1CompilationError", "message": str(exc)}, ensure_ascii=False))
except Exception as exc:
    print(json.dumps({"ok": False, "errorType": type(exc).__name__, "message": str(exc)}, ensure_ascii=False))
`;

function runPythonA1(
  pythonExecutable: string,
  payload: {
    search_params: unknown;
    disk_id?: string;
    cartridge_id?: string;
    payload_id?: string;
    assigned_agent_id?: string | null;
  }
): Promise<{
  ok: boolean;
  disk?: Record<string, unknown>;
  errorType?: string;
  message?: string;
}> {
  return new Promise((resolve, reject) => {
    const proc = spawn(pythonExecutable, ['-I', '-B', '-c', PYTHON_BRIDGE_SCRIPT], {
      cwd: ROOT_DIR,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    proc.on('error', (err) => {
      reject(err);
    });
    proc.on('close', (code) => {
      if (!stdout.trim()) {
        reject(new Error(stderr.trim() || `Python exited with code ${code ?? 'unknown'}`));
        return;
      }
      try {
        const parsed = JSON.parse(stdout.trim()) as {
          ok: boolean;
          disk?: Record<string, unknown>;
          errorType?: string;
          message?: string;
        };
        resolve(parsed);
      } catch (err) {
        reject(new Error(`Invalid JSON from A1 Python process: ${err instanceof Error ? err.message : String(err)}`));
      }
    });

    proc.stdin.write(
      JSON.stringify({
        mara_a_dir: MARA_A_DIR,
        search_params: payload.search_params,
        disk_id: payload.disk_id,
        cartridge_id: payload.cartridge_id,
        payload_id: payload.payload_id,
        assigned_agent_id: payload.assigned_agent_id ?? null,
      })
    );
    proc.stdin.end();
  });
}

const PYTHON_A3_STATUS_SCRIPT = `
import json
import sys

vi = [int(sys.version_info.major), int(sys.version_info.minor), int(sys.version_info.micro)]
if (vi[0], vi[1]) != (3, 12):
    print(json.dumps({
        "ok": False,
        "runtimeCompatible": False,
        "runtimeError": f"Incompatible Python runtime: expected Python 3.12.x, got Python {vi[0]}.{vi[1]}.{vi[2]} ({sys.executable})",
        "sysExecutable": sys.executable,
        "pythonVersion": f"Python {vi[0]}.{vi[1]}.{vi[2]}",
        "pythonVersionInfo": vi,
        "defaultScoutNamespaceUuidAvailable": False,
        "defaultScoutNamespaceUuid": None,
        "exportsVerified": False,
    }, ensure_ascii=False))
    sys.exit(0)

req = json.loads(sys.stdin.read())
mara_a_dir = req["mara_a_dir"]
if mara_a_dir not in sys.path:
    sys.path.insert(0, mara_a_dir)

from common import DEFAULT_SCOUT_NAMESPACE_UUID
from a3.a3_evidence_processor import (
    ScoutArtifactStore,
    adapt_manual_submission_to_prepared_intake,
    process_a3,
)

print(json.dumps({
    "ok": True,
    "runtimeCompatible": True,
    "runtimeError": None,
    "sysExecutable": sys.executable,
    "defaultScoutNamespaceUuidAvailable": bool(DEFAULT_SCOUT_NAMESPACE_UUID),
    "defaultScoutNamespaceUuid": DEFAULT_SCOUT_NAMESPACE_UUID,
    "pythonVersion": f"Python {vi[0]}.{vi[1]}.{vi[2]}",
    "pythonVersionInfo": vi,
    "exportsVerified": all([
        callable(adapt_manual_submission_to_prepared_intake),
        callable(process_a3),
        ScoutArtifactStore is not None,
    ]),
}, ensure_ascii=False))
`;

const PYTHON_A3_MANUAL_BRIDGE_SCRIPT = `
import json
import sys
from pathlib import Path

vi = [int(sys.version_info.major), int(sys.version_info.minor), int(sys.version_info.micro)]
if (vi[0], vi[1]) != (3, 12):
    print(json.dumps({
        "ok": False,
        "errorType": "IncompatiblePythonRuntime",
        "message": f"Incompatible Python runtime: expected Python 3.12.x, got Python {vi[0]}.{vi[1]}.{vi[2]} ({sys.executable})",
    }, ensure_ascii=False))
    sys.exit(0)

req = json.loads(sys.stdin.read())
mara_a_dir = req["mara_a_dir"]
if mara_a_dir not in sys.path:
    sys.path.insert(0, mara_a_dir)

from common import DEFAULT_SCOUT_NAMESPACE_UUID
from a3.a3_evidence_processor import (
    A3ProcessingError,
    MissingNamespaceError,
    ScoutArtifactStore,
    UnauthorizedWriterError,
    adapt_manual_submission_to_prepared_intake,
    process_a3,
)

try:
    store_path = Path(req["store_dir"]).resolve()
    store = ScoutArtifactStore(store_path)

    prior_a3_ref = req.get("prior_a3_ref")
    if prior_a3_ref is not None:
        prior_receipt = store.get_artifact(prior_a3_ref)
        intake_ref = req.get("intake_ref") or prior_receipt["a2_intake_ref"]
    else:
        intake_ref = adapt_manual_submission_to_prepared_intake(
            store,
            raw_posting=req.get("raw_posting"),
            submission_id=req.get("submission_id"),
            run_id=req.get("run_id"),
            company=req.get("company"),
            title=req.get("title"),
            source_url=req.get("source_url"),
            location=req.get("location"),
            pay=req.get("pay"),
        )

    operation_id = req.get("operation_id")
    if not isinstance(operation_id, str) or not operation_id.strip():
        raise A3ProcessingError("operation_id is required")

    a3_result = process_a3(
        store,
        intake_ref,
        namespace_uuid=DEFAULT_SCOUT_NAMESPACE_UUID,
        operation_id=operation_id,
        prior_a3_ref=prior_a3_ref,
        producer_actor_id="operator-manual-ingress",
    )

    intake = store.get_artifact(intake_ref)
    raw_submission = store.get_artifact(intake["raw_submission_ref"])
    sidecar_lookup = store.resolve_sidecar_url(a3_result["sidecar_url"])
    sidecar = sidecar_lookup["data"]
    envelope = store.get_artifact(a3_result["envelope_ref"])

    print(json.dumps({
        "ok": True,
        "runtime": {
            "sysExecutable": sys.executable,
            "versionInfo": vi,
            "pythonVersion": f"Python {vi[0]}.{vi[1]}.{vi[2]}",
        },
        "store_dir": req["store_dir_rel"],
        "intake_ref": intake_ref,
        "intake": intake,
        "raw_submission": raw_submission,
        "a3_result": a3_result,
        "sidecar": sidecar,
        "envelope": envelope,
    }, ensure_ascii=False))
except (A3ProcessingError, UnauthorizedWriterError, MissingNamespaceError) as exc:
    print(json.dumps({
        "ok": False,
        "errorType": type(exc).__name__,
        "message": str(exc),
    }, ensure_ascii=False))
except Exception as exc:
    print(json.dumps({
        "ok": False,
        "errorType": type(exc).__name__,
        "message": str(exc),
    }, ensure_ascii=False))
`;

function resolveSafeStoreDir(requestedStoreDir?: unknown): { absPath: string; relPath: string } {
  fs.mkdirSync(RUNTIME_A_STORE_ROOT, { recursive: true });
  if (typeof requestedStoreDir === 'string' && requestedStoreDir.trim().length > 0) {
    const candidate = path.resolve(ROOT_DIR, requestedStoreDir.trim());
    if (!candidate.startsWith(RUNTIME_A_STORE_ROOT + path.sep)) {
      throw new Error('store_dir must reside inside .mara_runtime/a_store');
    }
    return {
      absPath: candidate,
      relPath: path.relative(ROOT_DIR, candidate),
    };
  }
  const slug = `manual-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const absPath = path.join(RUNTIME_A_STORE_ROOT, slug);
  return {
    absPath,
    relPath: path.relative(ROOT_DIR, absPath),
  };
}

function validateStoreRefPath(ref: unknown, storeAbsPath: string, label: string): Record<string, unknown> | null {
  if (ref === null || ref === undefined) return null;
  if (typeof ref !== 'object' || Array.isArray(ref)) {
    throw new Error(`${label} must be an artifact reference object`);
  }
  const refObj = ref as Record<string, unknown>;
  if (typeof refObj.path !== 'string' || !refObj.path.trim()) {
    throw new Error(`${label}.path must be a non-empty string`);
  }
  const resolved = path.resolve(ROOT_DIR, refObj.path);
  if (!resolved.startsWith(storeAbsPath + path.sep)) {
    throw new Error(`${label}.path must reside inside the active ScoutArtifactStore directory`);
  }
  return refObj;
}

function runPythonJson(
  pythonExecutable: string,
  script: string,
  stdinPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const proc = spawn(pythonExecutable, ['-I', '-B', '-c', script], {
      cwd: ROOT_DIR,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    proc.on('error', (err) => {
      reject(err);
    });
    proc.on('close', (code) => {
      if (!stdout.trim()) {
        reject(new Error(stderr.trim() || `Python exited with code ${code ?? 'unknown'}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout.trim()) as Record<string, unknown>);
      } catch (err) {
        reject(new Error(`Invalid JSON from A3 Python process: ${err instanceof Error ? err.message : String(err)}`));
      }
    });

    proc.stdin.write(JSON.stringify(stdinPayload));
    proc.stdin.end();
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/chambers/a1/status', async (_req, res) => {
    const runtimeProbe = await probePythonRuntime();
    const a1Sha = fileSha256(A1_SCRIPT_PATH);
    const commonSha = fileSha256(COMMON_SCRIPT_PATH);

    res.json({
      modulePresent: fs.existsSync(A1_SCRIPT_PATH) && fs.existsSync(COMMON_SCRIPT_PATH),
      manifestPresent: fs.existsSync(MANIFEST_PATH),
      pythonExecutable: runtimeProbe.sysExecutable,
      pythonVersion: runtimeProbe.pythonVersion,
      pythonVersionInfo: runtimeProbe.versionInfo,
      runtimeCompatible: runtimeProbe.compatible,
      runtimeError: runtimeProbe.error,
      declaredRuntime: DECLARED_RUNTIME,
      sourceIntegrity: {
        a1ScriptSha256: a1Sha,
        a1ScriptMatched: a1Sha === EXPECTED_A1_SHA256,
        commonScriptSha256: commonSha,
        commonScriptMatched: commonSha === EXPECTED_COMMON_SHA256,
      },
    });
  });

  app.post('/api/chambers/a1/compile', async (req, res) => {
    const a1Sha = fileSha256(A1_SCRIPT_PATH);
    const commonSha = fileSha256(COMMON_SCRIPT_PATH);
    const runtimeProbe = await probePythonRuntime();

    if (!fs.existsSync(A1_SCRIPT_PATH) || !fs.existsSync(COMMON_SCRIPT_PATH)) {
      res.status(503).json({
        ok: false,
        errorType: 'MissingModuleSource',
        message: 'Reconstructed A1 Python files were not found on disk.',
        runtime: { pythonVersion: runtimeProbe.pythonVersion, declaredRuntime: DECLARED_RUNTIME },
      });
      return;
    }

    if (a1Sha !== EXPECTED_A1_SHA256 || commonSha !== EXPECTED_COMMON_SHA256) {
      res.status(500).json({
        ok: false,
        errorType: 'SourceIntegrityMismatch',
        message: 'A1 Python source SHA-256 mismatch against INTEGRATION_MANIFEST.json.',
        runtime: { pythonVersion: runtimeProbe.pythonVersion, declaredRuntime: DECLARED_RUNTIME, a1Sha, commonSha },
      });
      return;
    }

    if (!runtimeProbe.compatible || !runtimeProbe.configuredExecutable) {
      res.status(503).json({
        ok: false,
        errorType: runtimeProbe.pythonVersion ? 'IncompatiblePythonRuntime' : 'RuntimeUnavailable',
        message: runtimeProbe.error ?? 'Python 3.12 interpreter is unavailable.',
        runtime: {
          pythonExecutable: runtimeProbe.sysExecutable,
          pythonVersion: runtimeProbe.pythonVersion,
          pythonVersionInfo: runtimeProbe.versionInfo,
          declaredRuntime: DECLARED_RUNTIME,
        },
      });
      return;
    }

    const body = (req.body ?? {}) as {
      search_params?: unknown;
      disk_id?: string;
      cartridge_id?: string;
      payload_id?: string;
      assigned_agent_id?: string | null;
    };

    try {
      const outcome = await runPythonA1(runtimeProbe.configuredExecutable, {
        search_params: body.search_params,
        disk_id: body.disk_id,
        cartridge_id: body.cartridge_id,
        payload_id: body.payload_id,
        assigned_agent_id: body.assigned_agent_id ?? null,
      });

      if (!outcome.ok || !outcome.disk) {
        res.status(400).json({
          ok: false,
          errorType: outcome.errorType ?? 'A1CompilationError',
          message: outcome.message ?? 'A1 compilation failed.',
          runtime: {
            pythonExecutable: runtimeProbe.sysExecutable,
            pythonVersion: runtimeProbe.pythonVersion,
            pythonVersionInfo: runtimeProbe.versionInfo,
            declaredRuntime: DECLARED_RUNTIME,
            a1ScriptMatched: true,
            commonScriptMatched: true,
          },
        });
        return;
      }

      const recomputedDigest = computeDiskSha256(outcome.disk);
      const digestVerified = recomputedDigest === outcome.disk.disk_sha256;

      res.json({
        ok: true,
        disk: outcome.disk,
        runtime: {
          pythonExecutable: runtimeProbe.sysExecutable,
          pythonVersion: runtimeProbe.pythonVersion,
          pythonVersionInfo: runtimeProbe.versionInfo,
          declaredRuntime: DECLARED_RUNTIME,
          a1ScriptSha256: a1Sha,
          commonScriptSha256: commonSha,
          a1ScriptMatched: true,
          commonScriptMatched: true,
          digestVerified,
        },
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        errorType: 'PythonExecutionError',
        message: err instanceof Error ? err.message : String(err),
        runtime: {
          pythonExecutable: runtimeProbe.sysExecutable,
          pythonVersion: runtimeProbe.pythonVersion,
          pythonVersionInfo: runtimeProbe.versionInfo,
          declaredRuntime: DECLARED_RUNTIME,
        },
      });
    }
  });

  app.get('/api/chambers/a3/status', async (_req, res) => {
    const runtimeProbe = await probePythonRuntime();
    const a3Sha = fileSha256(A3_SCRIPT_PATH);
    const commonSha = fileSha256(COMMON_SCRIPT_PATH);
    const modulePresent = fs.existsSync(A3_SCRIPT_PATH) && fs.existsSync(COMMON_SCRIPT_PATH);
    const a3ScriptMatched = a3Sha === EXPECTED_A3_SHA256;
    const commonScriptMatched = commonSha === EXPECTED_COMMON_SHA256;

    let defaultScoutNamespaceUuidAvailable = false;
    let defaultScoutNamespaceUuid: string | null = null;
    let exportsVerified = false;
    let pythonExecutable: string | null = runtimeProbe.sysExecutable;
    let pythonVersion: string | null = runtimeProbe.pythonVersion;
    let pythonVersionInfo: [number, number, number] | null = runtimeProbe.versionInfo;
    let runtimeCompatible = runtimeProbe.compatible;
    let runtimeError: string | null = runtimeProbe.error;

    if (modulePresent && a3ScriptMatched && commonScriptMatched && runtimeProbe.configuredExecutable) {
      try {
        const probe = await runPythonJson(runtimeProbe.configuredExecutable, PYTHON_A3_STATUS_SCRIPT, {
          mara_a_dir: MARA_A_DIR,
        });
        if (typeof probe.sysExecutable === 'string') {
          pythonExecutable = probe.sysExecutable;
        }
        if (typeof probe.pythonVersion === 'string') {
          pythonVersion = probe.pythonVersion;
        }
        if (Array.isArray(probe.pythonVersionInfo) && probe.pythonVersionInfo.length >= 3) {
          pythonVersionInfo = [
            Number(probe.pythonVersionInfo[0]),
            Number(probe.pythonVersionInfo[1]),
            Number(probe.pythonVersionInfo[2]),
          ];
        }
        runtimeCompatible = Boolean(probe.runtimeCompatible);
        runtimeError = typeof probe.runtimeError === 'string' ? probe.runtimeError : null;
        defaultScoutNamespaceUuidAvailable = Boolean(probe.defaultScoutNamespaceUuidAvailable);
        defaultScoutNamespaceUuid =
          typeof probe.defaultScoutNamespaceUuid === 'string'
            ? probe.defaultScoutNamespaceUuid
            : null;
        exportsVerified = Boolean(probe.exportsVerified);
      } catch (err) {
        defaultScoutNamespaceUuidAvailable = false;
        exportsVerified = false;
        runtimeCompatible = false;
        runtimeError = err instanceof Error ? err.message : String(err);
      }
    }

    const ok =
      modulePresent &&
      a3ScriptMatched &&
      commonScriptMatched &&
      runtimeCompatible &&
      Boolean(pythonExecutable) &&
      Boolean(pythonVersion) &&
      defaultScoutNamespaceUuidAvailable &&
      exportsVerified;

    res.json({
      ok,
      modulePresent,
      pythonExecutable,
      pythonVersion,
      pythonVersionInfo,
      runtimeCompatible,
      runtimeError,
      declaredRuntime: DECLARED_RUNTIME,
      defaultScoutNamespaceUuidAvailable,
      defaultScoutNamespaceUuid,
      sourceIntegrity: {
        a3ScriptPath: 'Mara/A/a3/a3_evidence_processor.py',
        a3ScriptSha256: a3Sha,
        a3ScriptMatched,
        commonScriptPath: 'Mara/A/common.py',
        commonScriptSha256: commonSha,
        commonScriptMatched,
      },
      upstreamChambers: {
        A1: 'Disconnected (Manual Ingress)',
        A2: 'Disconnected (Manual Ingress)',
      },
      downstreamChamber: {
        A4: 'Not connected',
      },
    });
  });

  app.post('/api/chambers/a3/manual-submit', async (req, res) => {
    const a3Sha = fileSha256(A3_SCRIPT_PATH);
    const commonSha = fileSha256(COMMON_SCRIPT_PATH);
    const runtimeProbe = await probePythonRuntime();

    if (!fs.existsSync(A3_SCRIPT_PATH) || !fs.existsSync(COMMON_SCRIPT_PATH)) {
      res.status(503).json({
        ok: false,
        errorType: 'MissingModuleSource',
        message: 'Reconstructed A3 Python files were not found on disk.',
      });
      return;
    }

    if (a3Sha !== EXPECTED_A3_SHA256 || commonSha !== EXPECTED_COMMON_SHA256) {
      res.status(500).json({
        ok: false,
        errorType: 'SourceIntegrityMismatch',
        message: 'A3 or common Python source SHA-256 mismatch.',
      });
      return;
    }

    if (!runtimeProbe.compatible || !runtimeProbe.configuredExecutable) {
      res.status(503).json({
        ok: false,
        errorType: runtimeProbe.pythonVersion ? 'IncompatiblePythonRuntime' : 'RuntimeUnavailable',
        message: runtimeProbe.error ?? 'Python 3.12 interpreter is unavailable.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      raw_posting?: unknown;
      company?: unknown;
      title?: unknown;
      location?: unknown;
      pay?: unknown;
      source_url?: unknown;
      run_id?: unknown;
      submission_id?: unknown;
      operation_id?: unknown;
      prior_a3_ref?: unknown;
      intake_ref?: unknown;
      store_dir?: unknown;
    };

    let resolvedStore: { absPath: string; relPath: string };
    let priorA3Ref: Record<string, unknown> | null = null;
    let intakeRef: Record<string, unknown> | null = null;

    try {
      resolvedStore = resolveSafeStoreDir(body.store_dir);
      priorA3Ref = validateStoreRefPath(body.prior_a3_ref, resolvedStore.absPath, 'prior_a3_ref');
      intakeRef = validateStoreRefPath(body.intake_ref, resolvedStore.absPath, 'intake_ref');
    } catch (err) {
      res.status(400).json({
        ok: false,
        errorType: 'A3ProcessingError',
        message: err instanceof Error ? err.message : String(err),
      });
      return;
    }

    const operationId =
      typeof body.operation_id === 'string' && body.operation_id.trim().length > 0
        ? body.operation_id.trim()
        : `OP-MAN-${crypto.randomUUID().slice(0, 8)}`;

    try {
      const outcome = await runPythonJson(
        runtimeProbe.configuredExecutable,
        PYTHON_A3_MANUAL_BRIDGE_SCRIPT,
        {
          mara_a_dir: MARA_A_DIR,
          store_dir: resolvedStore.absPath,
          store_dir_rel: resolvedStore.relPath,
          raw_posting: body.raw_posting ?? null,
          company: body.company ?? null,
          title: body.title ?? null,
          location: body.location ?? null,
          pay: body.pay ?? null,
          source_url: body.source_url ?? null,
          run_id: body.run_id ?? null,
          submission_id: body.submission_id ?? null,
          operation_id: operationId,
          prior_a3_ref: priorA3Ref,
          intake_ref: intakeRef,
        }
      );

      if (!outcome.ok) {
        const statusCode =
          outcome.errorType === 'IncompatiblePythonRuntime' ? 503 : 400;
        res.status(statusCode).json({
          ok: false,
          errorType: typeof outcome.errorType === 'string' ? outcome.errorType : 'A3ProcessingError',
          message: typeof outcome.message === 'string' ? outcome.message : 'A3 manual submission failed.',
        });
        return;
      }

      res.json(outcome);
    } catch (err) {
      res.status(500).json({
        ok: false,
        errorType: 'PythonExecutionError',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });
  // ---- B1: Decouple posting (Mara/B/b1) ----
  const RUNTIME_B_STORE_ROOT = path.resolve(ROOT_DIR, '.mara_runtime/b_store');
  const EXPECTED_B_COMMON_SHA256 =
    'c960a884362ee6d8412e5e4e3924d7ad51eabd47fb1542eacb0274f735a0de7f';
  const EXPECTED_B1_SHA256 =
    'dc3947504084381b079465d47b02964fd240e8859d7878ec4ab2b9ec20f3406e';
  const B1_RUNNER_PATH = path.resolve(ROOT_DIR, 'Mara/B/b1/b1_runner.py');
  const B1_SCRIPT_PATH = path.resolve(ROOT_DIR, 'Mara/B/b1/b1_decouple.py');
  const B_COMMON_SCRIPT_PATH = path.resolve(ROOT_DIR, 'Mara/B/common.py');

  function resolveSafeBStoreDir(storeDir: unknown): string {
    if (typeof storeDir !== 'string' || storeDir.trim().length === 0) {
      const stamp = new Date().toISOString().replace(/[^0-9a-zA-Z]/g, '');
      return path.resolve(RUNTIME_B_STORE_ROOT, `b1-${stamp}`);
    }
    const resolved = path.resolve(RUNTIME_B_STORE_ROOT, storeDir);
    if (resolved !== RUNTIME_B_STORE_ROOT && !resolved.startsWith(RUNTIME_B_STORE_ROOT + path.sep)) {
      throw new Error('store_dir escapes the B runtime store.');
    }
    return resolved;
  }

  async function runPythonRunnerFile(
    pythonExecutable: string,
    scriptPath: string,
    args: string[],
    stdinPayload: unknown,
  ): Promise<{ ok: boolean; parsed: unknown; stdout: string; stderr: string; code: number | null }> {
    return new Promise((resolve) => {
      const child = spawn(pythonExecutable, ['-I', '-B', scriptPath, ...args], {
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.on('error', (err: Error) => {
        resolve({ ok: false, parsed: null, stdout, stderr: err.message, code: null });
      });
      child.on('close', (code: number | null) => {
        let parsed: unknown = null;
        let parsedOk = false;
        try {
          parsed = JSON.parse(stdout);
          parsedOk = true;
        } catch {
          parsedOk = false;
        }
        resolve({ ok: parsedOk, parsed, stdout, stderr, code });
      });
      const input =
        typeof stdinPayload === 'string' ? stdinPayload : JSON.stringify(stdinPayload ?? {});
      child.stdin.end(input);
    });
  }

  function b1ModulePresent(): boolean {
    return (
      fs.existsSync(B1_RUNNER_PATH) &&
      fs.existsSync(B1_SCRIPT_PATH) &&
      fs.existsSync(B_COMMON_SCRIPT_PATH)
    );
  }

  function b1SourceIntegrity() {
    return {
      commonScriptPath: B_COMMON_SCRIPT_PATH,
      commonScriptSha256: fileSha256(B_COMMON_SCRIPT_PATH),
      commonScriptMatched: fileSha256(B_COMMON_SCRIPT_PATH) === EXPECTED_B_COMMON_SHA256,
      b1ScriptPath: B1_SCRIPT_PATH,
      b1ScriptSha256: fileSha256(B1_SCRIPT_PATH),
      b1ScriptMatched: fileSha256(B1_SCRIPT_PATH) === EXPECTED_B1_SHA256,
    };
  }

  app.get('/api/chambers/b1/status', async (req, res) => {
    if (!b1ModulePresent()) {
      res.status(503).json({
        ok: false,
        modulePresent: false,
        pythonExecutable: null,
        pythonVersion: null,
        runtimeCompatible: false,
        declaredRuntime: 'Python 3.12.x',
        sourceIntegrity: b1SourceIntegrity(),
        upstreamChambers: {
          A1: 'Disconnected (Manual Ingress)',
          A2: 'Disconnected (Manual Ingress)',
        },
        downstreamChamber: { B2: 'Not connected' },
      });
      return;
    }
    const python = resolveConfiguredPythonExecutable();
    const args = ['--action', 'status'];
    const storeDirRaw = typeof req.query.storeDir === 'string' ? req.query.storeDir : undefined;
    if (storeDirRaw) {
      try {
        args.push('--store-dir', resolveSafeBStoreDir(storeDirRaw));
      } catch (err) {
        res.status(400).json({
          ok: false,
          modulePresent: true,
          pythonExecutable: python,
          pythonVersion: null,
          runtimeCompatible: false,
          runtimeError: err instanceof Error ? err.message : 'Invalid storeDir.',
          declaredRuntime: 'Python 3.12.x',
          sourceIntegrity: b1SourceIntegrity(),
          upstreamChambers: {
            A1: 'Disconnected (Manual Ingress)',
            A2: 'Disconnected (Manual Ingress)',
          },
          downstreamChamber: { B2: 'Not connected' },
        });
        return;
      }
    }
    const outcome = await runPythonRunnerFile(python ?? '', B1_RUNNER_PATH, args, {});
    if (!outcome.ok || !outcome.parsed || typeof outcome.parsed !== 'object') {
      res.status(500).json({
        ok: false,
        modulePresent: true,
        pythonExecutable: python,
        pythonVersion: null,
        runtimeCompatible: false,
        runtimeError: outcome.stderr || 'B1 status runner returned no JSON.',
        declaredRuntime: 'Python 3.12.x',
        sourceIntegrity: b1SourceIntegrity(),
        upstreamChambers: {
          A1: 'Disconnected (Manual Ingress)',
          A2: 'Disconnected (Manual Ingress)',
        },
        downstreamChamber: { B2: 'Not connected' },
      });
      return;
    }
    const runnerStatus = outcome.parsed as {
      ok: boolean;
      runtime: {
        python_executable: string;
        python_version: string;
        declared_runtime: string;
        exact_312: boolean;
        sources: Record<string, { path: string; sha256: string; verified: boolean }>;
      };
      store_state: unknown;
    };
    const sources = runnerStatus.runtime?.sources ?? {};
    const commonSource = sources['common.py'] ?? {
      path: B_COMMON_SCRIPT_PATH,
      sha256: fileSha256(B_COMMON_SCRIPT_PATH) ?? '',
      verified: false,
    };
    const b1Source = sources['b1_decouple.py'] ?? {
      path: B1_SCRIPT_PATH,
      sha256: fileSha256(B1_SCRIPT_PATH) ?? '',
      verified: false,
    };
    res.status(200).json({
      ok: Boolean(runnerStatus.ok),
      modulePresent: true,
      pythonExecutable: runnerStatus.runtime?.python_executable ?? python,
      pythonVersion: runnerStatus.runtime?.python_version ?? null,
      runtimeCompatible: Boolean(runnerStatus.runtime?.exact_312),
      declaredRuntime: runnerStatus.runtime?.declared_runtime ?? 'Python 3.12.x',
      sourceIntegrity: {
        commonScriptPath: commonSource.path,
        commonScriptSha256: commonSource.sha256,
        commonScriptMatched: Boolean(commonSource.verified),
        b1ScriptPath: b1Source.path,
        b1ScriptSha256: b1Source.sha256,
        b1ScriptMatched: Boolean(b1Source.verified),
      },
      upstreamChambers: {
        A1: 'Disconnected (Manual Ingress)',
        A2: 'Disconnected (Manual Ingress)',
      },
      downstreamChamber: { B2: 'Not connected' },
      storeState: runnerStatus.store_state ?? null,
    });
  });

  app.post('/api/chambers/b1/execute', async (req, res) => {
    const body = (req.body ?? {}) as {
      store_dir?: unknown;
      sealed_a_envelope?: unknown;
      sidecar?: unknown;
      expected_run_id?: unknown;
      expected_target_id?: unknown;
      expected_candidate_id?: unknown;
    };
    if (!b1ModulePresent()) {
      res.status(503).json({
        ok: false,
        chamber: 'B1',
        status: 'FAIL',
        errorType: 'ModuleNotPresent',
        message: 'B1 module files are not present.',
      });
      return;
    }
    const runtime = await probePythonRuntime();
    if (!runtime.compatible) {
      res.status(503).json({
        ok: false,
        chamber: 'B1',
        status: 'FAIL',
        errorType: 'RuntimeIncompatible',
        message: runtime.error ?? 'Python 3.12 is required for B1.',
      });
      return;
    }
    if (
      fileSha256(B_COMMON_SCRIPT_PATH) !== EXPECTED_B_COMMON_SHA256 ||
      fileSha256(B1_SCRIPT_PATH) !== EXPECTED_B1_SHA256
    ) {
      res.status(500).json({
        ok: false,
        chamber: 'B1',
        status: 'FAIL',
        errorType: 'SourceIntegrityMismatch',
        message: 'B1 source hash mismatch; refusing to run.',
      });
      return;
    }
    if (
      !body.sealed_a_envelope ||
      typeof body.sealed_a_envelope !== 'object' ||
      !body.sidecar ||
      typeof body.sidecar !== 'object'
    ) {
      res.status(400).json({
        ok: false,
        chamber: 'B1',
        status: 'FAIL',
        errorType: 'B1IngressError',
        message: 'execute requires sealed_a_envelope and sidecar.',
      });
      return;
    }
    let storeDir: string;
    try {
      storeDir = resolveSafeBStoreDir(body.store_dir);
    } catch (err) {
      res.status(400).json({
        ok: false,
        chamber: 'B1',
        status: 'FAIL',
        errorType: 'B1IngressError',
        message: err instanceof Error ? err.message : 'Invalid store_dir.',
      });
      return;
    }
    fs.mkdirSync(storeDir, { recursive: true });
    const python = resolveConfiguredPythonExecutable();
    if (!python) {
      res.status(503).json({
        ok: false,
        chamber: 'B1',
        status: 'FAIL',
        errorType: 'RuntimeIncompatible',
        message: 'No Python 3.12 executable found.',
      });
      return;
    }
    const outcome = await runPythonRunnerFile(
      python,
      B1_RUNNER_PATH,
      ['--action', 'execute', '--store-dir', storeDir],
      {
        sealed_a_envelope: body.sealed_a_envelope,
        sidecar: body.sidecar,
        expected_run_id: body.expected_run_id ?? null,
        expected_target_id: body.expected_target_id ?? null,
        expected_candidate_id: body.expected_candidate_id ?? null,
      },
    );
    if (!outcome.ok || !outcome.parsed || typeof outcome.parsed !== 'object') {
      res.status(500).json({
        ok: false,
        chamber: 'B1',
        status: 'FAIL',
        errorType: 'RunnerError',
        message: outcome.stderr || 'B1 runner returned no JSON.',
      });
      return;
    }
    res.status(200).json(outcome.parsed);
  });

  app.post('/api/chambers/b1/seal', async (req, res) => {
    const body = (req.body ?? {}) as { store_dir?: unknown };
    if (!b1ModulePresent()) {
      res.status(503).json({
        ok: false,
        chamber: 'B1',
        status: 'FAIL',
        errorType: 'ModuleNotPresent',
        message: 'B1 module files are not present.',
      });
      return;
    }
    const runtime = await probePythonRuntime();
    if (!runtime.compatible) {
      res.status(503).json({
        ok: false,
        chamber: 'B1',
        status: 'FAIL',
        errorType: 'RuntimeIncompatible',
        message: runtime.error ?? 'Python 3.12 is required for B1.',
      });
      return;
    }
    if (
      fileSha256(B_COMMON_SCRIPT_PATH) !== EXPECTED_B_COMMON_SHA256 ||
      fileSha256(B1_SCRIPT_PATH) !== EXPECTED_B1_SHA256
    ) {
      res.status(500).json({
        ok: false,
        chamber: 'B1',
        status: 'FAIL',
        errorType: 'SourceIntegrityMismatch',
        message: 'B1 source hash mismatch; refusing to run.',
      });
      return;
    }
    let storeDir: string;
    try {
      storeDir = resolveSafeBStoreDir(body.store_dir);
    } catch (err) {
      res.status(400).json({
        ok: false,
        chamber: 'B1',
        status: 'FAIL',
        errorType: 'B1IngressError',
        message: err instanceof Error ? err.message : 'Invalid store_dir.',
      });
      return;
    }
    const python = resolveConfiguredPythonExecutable();
    if (!python) {
      res.status(503).json({
        ok: false,
        chamber: 'B1',
        status: 'FAIL',
        errorType: 'RuntimeIncompatible',
        message: 'No Python 3.12 executable found.',
      });
      return;
    }
    const outcome = await runPythonRunnerFile(
      python,
      B1_RUNNER_PATH,
      ['--action', 'seal', '--store-dir', storeDir],
      {},
    );
    if (!outcome.ok || !outcome.parsed || typeof outcome.parsed !== 'object') {
      res.status(500).json({
        ok: false,
        chamber: 'B1',
        status: 'FAIL',
        errorType: 'RunnerError',
        message: outcome.stderr || 'B1 runner returned no JSON.',
      });
      return;
    }
    res.status(200).json(outcome.parsed);
  });
// ---- B2: Target Tree (Mara/B/b2) ----

const EXPECTED_B2_SHA256 =
  '6369d663c6d282314f91622ad5e6e73f9ff585c46058bfc27b34fd17a856a8f6';
const B2_RUNNER_PATH = path.resolve(ROOT_DIR, 'Mara/B/b2/b2_runner.py');
const B2_SCRIPT_PATH = path.resolve(ROOT_DIR, 'Mara/B/b2/b2_target_tree.py');

function b2ModulePresent(): boolean {
  return (
    fs.existsSync(B2_RUNNER_PATH) &&
    fs.existsSync(B2_SCRIPT_PATH) &&
    fs.existsSync(B_COMMON_SCRIPT_PATH)
  );
}

function b2SourceIntegrity(): {
  commonScriptPath: string;
  commonScriptSha256: string;
  commonScriptMatched: boolean;
  b1ScriptPath: string;
  b1ScriptSha256: string;
  b1ScriptMatched: boolean;
  b2ScriptPath: string;
  b2ScriptSha256: string;
  b2ScriptMatched: boolean;
} {
  const commonSha = fileSha256(B_COMMON_SCRIPT_PATH) ?? '';
  const b1Sha = fileSha256(B1_SCRIPT_PATH) ?? '';
  const b2Sha = fileSha256(B2_SCRIPT_PATH) ?? '';
  return {
    commonScriptPath: B_COMMON_SCRIPT_PATH,
    commonScriptSha256: commonSha,
    commonScriptMatched: commonSha === EXPECTED_B_COMMON_SHA256,
    b1ScriptPath: B1_SCRIPT_PATH,
    b1ScriptSha256: b1Sha,
    b1ScriptMatched: b1Sha === EXPECTED_B1_SHA256,
    b2ScriptPath: B2_SCRIPT_PATH,
    b2ScriptSha256: b2Sha,
    b2ScriptMatched: b2Sha === EXPECTED_B2_SHA256,
  };
}

app.get('/api/chambers/b2/status', async (req, res) => {
  if (!b2ModulePresent()) {
    return res.status(503).json({
      ok: false,
      modulePresent: false,
      pythonExecutable: null,
      pythonVersion: null,
      runtimeCompatible: false,
      declaredRuntime: 'Python 3.12.x',
      sourceIntegrity: b2SourceIntegrity(),
      upstreamChambers: { B1: 'Disconnected (Manual Ingress)' },
      downstreamChamber: { B3: 'Not connected' },
      storeState: null,
      b1StoreState: null,
    });
  }

  const python = resolveConfiguredPythonExecutable();
  const args = ['--action', 'status'];
  const storeDirRaw =
    typeof req.query.storeDir === 'string' ? req.query.storeDir : undefined;
  if (storeDirRaw) {
    const resolved = resolveSafeBStoreDir(storeDirRaw);
    args.push('--store-dir', resolved);
  }

  const outcome = await runPythonRunnerFile(python ?? '', B2_RUNNER_PATH, args, {});
  if (!outcome.ok || !outcome.parsed) {
    return res.status(500).json({
      ok: false,
      modulePresent: true,
      pythonExecutable: python,
      pythonVersion: null,
      runtimeCompatible: false,
      runtimeError: outcome.stderr || 'B2 status runner returned no JSON.',
      declaredRuntime: 'Python 3.12.x',
      sourceIntegrity: b2SourceIntegrity(),
      upstreamChambers: { B1: 'Disconnected (Manual Ingress)' },
      downstreamChamber: { B3: 'Not connected' },
      storeState: null,
      b1StoreState: null,
    });
  }

  const runnerStatus = outcome.parsed as {
    ok: boolean;
    runtime: {
      python_executable: string;
      python_version: string;
      declared_runtime: string;
      exact_312: boolean;
      sources: Record<string, { path: string; sha256: string; verified: boolean }>;
    };
    upstream?: {
      b1?: string;
      b1_result?: string;
      b1_seal?: string;
    };
    downstream?: {
      b3?: string;
    };
    b1_store_state?: unknown;
    store_state?: unknown;
  };
  const sources = runnerStatus.runtime?.sources ?? {};
  const commonSource = sources['common.py'] ?? {
    path: B_COMMON_SCRIPT_PATH,
    sha256: fileSha256(B_COMMON_SCRIPT_PATH) ?? '',
    verified: false,
  };
  const b1Source = sources['b1_decouple.py'] ?? {
    path: B1_SCRIPT_PATH,
    sha256: fileSha256(B1_SCRIPT_PATH) ?? '',
    verified: false,
  };
  const b2Source = sources['b2_target_tree.py'] ?? {
    path: B2_SCRIPT_PATH,
    sha256: fileSha256(B2_SCRIPT_PATH) ?? '',
    verified: false,
  };
  res.status(200).json({
    ok: Boolean(runnerStatus.ok),
    modulePresent: true,
    pythonExecutable: runnerStatus.runtime?.python_executable ?? python,
    pythonVersion: runnerStatus.runtime?.python_version ?? null,
    runtimeCompatible: Boolean(runnerStatus.runtime?.exact_312),
    declaredRuntime: runnerStatus.runtime?.declared_runtime ?? 'Python 3.12.x',
    sourceIntegrity: {
      commonScriptPath: commonSource.path,
      commonScriptSha256: commonSource.sha256,
      commonScriptMatched: Boolean(commonSource.verified),
      b1ScriptPath: b1Source.path,
      b1ScriptSha256: b1Source.sha256,
      b1ScriptMatched: Boolean(b1Source.verified),
      b2ScriptPath: b2Source.path,
      b2ScriptSha256: b2Source.sha256,
      b2ScriptMatched: Boolean(b2Source.verified),
    },
    upstreamChambers: {
      B1:
        runnerStatus.upstream?.b1 === 'SEALED'
          ? 'SEALED'
          : 'Disconnected (Manual Ingress)',
    },
    downstreamChamber: { B3: 'Not connected' },
    storeState: runnerStatus.store_state ?? null,
    b1StoreState: runnerStatus.b1_store_state ?? null,
  });
});

app.post('/api/chambers/b2/execute', async (req, res) => {
  const body = (req.body ?? {}) as {
    store_dir?: unknown;
    admitted_target_text_sha256?: unknown;
    grants?: unknown;
  };
  if (!b2ModulePresent()) {
    res.status(503).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'ModuleNotPresent',
      message: 'B2 module is not installed on this server.',
    });
    return;
  }
  const runtime = await probePythonRuntime();
  if (!runtime.compatible) {
    res.status(503).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'RuntimeIncompatible',
      message: runtime.error ?? 'Python 3.12 is required for B2.',
    });
    return;
  }
  if (
    fileSha256(B_COMMON_SCRIPT_PATH) !== EXPECTED_B_COMMON_SHA256 ||
    fileSha256(B1_SCRIPT_PATH) !== EXPECTED_B1_SHA256 ||
    fileSha256(B2_SCRIPT_PATH) !== EXPECTED_B2_SHA256
  ) {
    res.status(500).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'SourceIntegrityMismatch',
      message: 'B2 source hash mismatch; refusing to run.',
    });
    return;
  }
  if (typeof body.store_dir !== 'string' || !body.store_dir.trim()) {
    res.status(400).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'B2IngressError',
      message: 'execute requires a store_dir (the sealed B1 run id).',
    });
    return;
  }
  let storeDir: string;
  try {
    storeDir = resolveSafeBStoreDir(body.store_dir);
  } catch (err) {
    res.status(400).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'B2IngressError',
      message: err instanceof Error ? err.message : 'Invalid store_dir.',
    });
    return;
  }
  fs.mkdirSync(storeDir, { recursive: true });
  const python = resolveConfiguredPythonExecutable();
  if (!python) {
    res.status(503).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'RuntimeIncompatible',
      message: 'No Python 3.12 executable found.',
    });
    return;
  }
  const outcome = await runPythonRunnerFile(
    python,
    B2_RUNNER_PATH,
    ['--action', 'execute', '--store-dir', storeDir],
    {
      admitted_target_text_sha256:
        typeof body.admitted_target_text_sha256 === 'string'
          ? body.admitted_target_text_sha256
          : null,
      grants: Array.isArray(body.grants) ? body.grants : undefined,
    },
  );
  if (!outcome.ok || !outcome.parsed || typeof outcome.parsed !== 'object') {
    res.status(500).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'RunnerError',
      message: outcome.stderr || 'B2 runner returned no JSON.',
    });
    return;
  }
  res.status(200).json(outcome.parsed);
});

app.post('/api/chambers/b2/freeze', async (req, res) => {
  const body = (req.body ?? {}) as {
    store_dir?: unknown;
  };
  if (!b2ModulePresent()) {
    res.status(503).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'ModuleNotPresent',
      message: 'B2 module is not installed on this server.',
    });
    return;
  }
  const runtime = await probePythonRuntime();
  if (!runtime.compatible) {
    res.status(503).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'RuntimeIncompatible',
      message: runtime.error ?? 'Python 3.12 is required for B2.',
    });
    return;
  }
  if (
    fileSha256(B_COMMON_SCRIPT_PATH) !== EXPECTED_B_COMMON_SHA256 ||
    fileSha256(B1_SCRIPT_PATH) !== EXPECTED_B1_SHA256 ||
    fileSha256(B2_SCRIPT_PATH) !== EXPECTED_B2_SHA256
  ) {
    res.status(500).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'SourceIntegrityMismatch',
      message: 'B2 source hash mismatch; refusing to run.',
    });
    return;
  }
  if (typeof body.store_dir !== 'string' || !body.store_dir.trim()) {
    res.status(400).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'B2IngressError',
      message: 'freeze requires a store_dir (the sealed B1 run id).',
    });
    return;
  }
  let storeDir: string;
  try {
    storeDir = resolveSafeBStoreDir(body.store_dir);
  } catch (err) {
    res.status(400).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'B2IngressError',
      message: err instanceof Error ? err.message : 'Invalid store_dir.',
    });
    return;
  }
  const python = resolveConfiguredPythonExecutable();
  if (!python) {
    res.status(503).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'RuntimeIncompatible',
      message: 'No Python 3.12 executable found.',
    });
    return;
  }
  const outcome = await runPythonRunnerFile(
    python,
    B2_RUNNER_PATH,
    ['--action', 'freeze', '--store-dir', storeDir],
    {},
  );
  if (!outcome.ok || !outcome.parsed || typeof outcome.parsed !== 'object') {
    res.status(500).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'RunnerError',
      message: outcome.stderr || 'B2 runner returned no JSON.',
    });
    return;
  }
  res.status(200).json(outcome.parsed);
});

const B3_SCRIPT_PATH = path.join(process.cwd(), "Mara", "B", "b3", "b3_runner.py");
const EXPECTED_B3_SHA256 = "96f61b409d23bac65476c305f4e4bf39d20a2ea637c20ee7286651e2ef029bdb";

function b3ModulePresent() {
  return fs.existsSync(B3_SCRIPT_PATH);
}

async function runB3Runner(command: string, storeDir: string, b2ResultSha256?: string) {
  if (!b3ModulePresent()) {
    return { ok: false, status: "FAIL", b4_ready: false, modulePresent: false, message: "B3 runner module is not present" };
  }
  const scriptSha = fileSha256(B3_SCRIPT_PATH);
  if (scriptSha !== EXPECTED_B3_SHA256) {
    return { ok: false, status: "FAIL", b4_ready: false, modulePresent: true, scriptSha256: scriptSha, message: "B3 runner integrity check failed" };
  }
  const runtimeProbe = await probePythonRuntime(); const python = runtimeProbe.compatible ? runtimeProbe.sysExecutable : null;
  if (!python) {
    return { ok: false, status: "FAIL", b4_ready: false, modulePresent: true, pythonExecutable: null, message: "Python executable not found" };
  }
  const args = ["--store-dir", storeDir, "--command", command];
  if (b2ResultSha256) args.push("--b2-result-sha256", b2ResultSha256);
  const outcome = await runPythonRunnerFile(python, B3_SCRIPT_PATH, args, null);
  if (outcome.parsed && typeof outcome.parsed === "object") {
    return { modulePresent: true, pythonExecutable: python, scriptSha256: scriptSha, ...outcome.parsed };
  }
  return { ok: false, status: "FAIL", b4_ready: false, modulePresent: true, pythonExecutable: python, message: outcome.stderr || "B3 runner produced no JSON output" };
}

app.get("/api/chambers/b3/status", async (req, res) => {
  try {
    const storeDir = resolveSafeBStoreDir(typeof req.query.store_dir === "string" ? req.query.store_dir : undefined);
    const result = await runB3Runner("status", storeDir);
    return res.json({ store_dir: path.basename(storeDir), ...result });
  } catch (error) {
    return res.status(400).json({ ok: false, status: "FAIL", b4_ready: false, message: error instanceof Error ? error.message : String(error) });
  }
});

app.post("/api/chambers/b3/execute", async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const storeDir = resolveSafeBStoreDir(typeof body.store_dir === "string" ? body.store_dir : undefined);
    const b2Sha = typeof body.b2_result_sha256 === "string" ? body.b2_result_sha256 : undefined;
    const result = await runB3Runner("execute", storeDir, b2Sha);
    return res.json({ store_dir: path.basename(storeDir), ...result });
  } catch (error) {
    return res.status(400).json({ ok: false, status: "FAIL", b4_ready: false, message: error instanceof Error ? error.message : String(error) });
  }
});

app.post("/api/chambers/b3/freeze", async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const storeDir = resolveSafeBStoreDir(typeof body.store_dir === "string" ? body.store_dir : undefined);
    const result = await runB3Runner("freeze", storeDir);
    return res.json({ store_dir: path.basename(storeDir), ...result });
  } catch (error) {
    return res.status(400).json({ ok: false, status: "FAIL", b4_ready: false, message: error instanceof Error ? error.message : String(error) });
  }
});

const B4_SCRIPT_PATH = path.join(process.cwd(), "Mara", "B", "b4", "b4_runner.py");
const EXPECTED_B4_SHA256 = "48ebcf2c343c582de7f63af700c82babc029a5669ec3ce1b02271d36503328e6";

function b4ModulePresent() {
  return fs.existsSync(B4_SCRIPT_PATH);
}

async function runB4Runner(command: string, storeDir: string, b3ResultSha256?: string) {
  if (!b4ModulePresent()) {
    return { ok: false, status: "FAIL", b5_ready: false, modulePresent: false, message: "B4 runner module is not present" };
  }
  const scriptSha = fileSha256(B4_SCRIPT_PATH);
  if (scriptSha !== EXPECTED_B4_SHA256) {
    return { ok: false, status: "FAIL", b5_ready: false, modulePresent: true, scriptSha256: scriptSha, message: "B4 runner integrity check failed" };
  }
  const runtimeProbe = await probePythonRuntime(); const python = runtimeProbe.compatible ? runtimeProbe.sysExecutable : null;
  if (!python) {
    return { ok: false, status: "FAIL", b5_ready: false, modulePresent: true, pythonExecutable: null, message: "Python executable not found" };
  }
  const args = ["--store-dir", storeDir, "--command", command];
  if (b3ResultSha256) args.push("--b3-result-sha256", b3ResultSha256);
  const outcome = await runPythonRunnerFile(python, B4_SCRIPT_PATH, args, null);
  if (outcome.parsed && typeof outcome.parsed === "object") {
    return { modulePresent: true, pythonExecutable: python, scriptSha256: scriptSha, ...outcome.parsed };
  }
  return { ok: false, status: "FAIL", b5_ready: false, modulePresent: true, pythonExecutable: python, message: outcome.stderr || "B4 runner produced no JSON output" };
}

app.get("/api/chambers/b4/status", async (req, res) => {
  try {
    const storeDir = resolveSafeBStoreDir(typeof req.query.store_dir === "string" ? req.query.store_dir : undefined);
    const result = await runB4Runner("status", storeDir);
    return res.json({ store_dir: path.basename(storeDir), ...result });
  } catch (error) {
    return res.status(400).json({ ok: false, status: "FAIL", b5_ready: false, message: error instanceof Error ? error.message : String(error) });
  }
});

app.post("/api/chambers/b4/execute", async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const storeDir = resolveSafeBStoreDir(typeof body.store_dir === "string" ? body.store_dir : undefined);
    const b2Sha = typeof body.b3_result_sha256 === "string" ? body.b3_result_sha256 : undefined;
    const result = await runB4Runner("execute", storeDir, b2Sha);
    return res.json({ store_dir: path.basename(storeDir), ...result });
  } catch (error) {
    return res.status(400).json({ ok: false, status: "FAIL", b5_ready: false, message: error instanceof Error ? error.message : String(error) });
  }
});

app.post("/api/chambers/b4/freeze", async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const storeDir = resolveSafeBStoreDir(typeof body.store_dir === "string" ? body.store_dir : undefined);
    const result = await runB4Runner("freeze", storeDir);
    return res.json({ store_dir: path.basename(storeDir), ...result });
  } catch (error) {
    return res.status(400).json({ ok: false, status: "FAIL", b5_ready: false, message: error instanceof Error ? error.message : String(error) });
  }
});

const B5_SCRIPT_PATH = path.join(process.cwd(), "Mara", "B", "b5", "b5_runner.py");
const EXPECTED_B5_SHA256 = "c0dc0fd46851027410db7e179061cfe69805cd0ee1d8b4a33928ac1a20dd2965";

function b5ModulePresent() {
  return fs.existsSync(B5_SCRIPT_PATH);
}

async function runB5Runner(command: string, storeDir: string, b4ResultSha256?: string) {
  if (!b5ModulePresent()) {
    return { ok: false, status: "FAIL", c_ready: false, modulePresent: false, message: "B5 runner module is not present" };
  }
  const scriptSha = fileSha256(B5_SCRIPT_PATH);
  if (scriptSha !== EXPECTED_B5_SHA256) {
    return { ok: false, status: "FAIL", c_ready: false, modulePresent: true, scriptSha256: scriptSha, message: "B5 runner integrity check failed" };
  }
  const runtimeProbe = await probePythonRuntime(); const python = runtimeProbe.compatible ? runtimeProbe.sysExecutable : null;
  if (!python) {
    return { ok: false, status: "FAIL", c_ready: false, modulePresent: true, pythonExecutable: null, message: "Python executable not found" };
  }
  const args = ["--store-dir", storeDir, "--command", command];
  if (b4ResultSha256) args.push("--b4-result-sha256", b4ResultSha256);
  const outcome = await runPythonRunnerFile(python, B5_SCRIPT_PATH, args, null);
  if (outcome.parsed && typeof outcome.parsed === "object") {
    return { modulePresent: true, pythonExecutable: python, scriptSha256: scriptSha, ...outcome.parsed };
  }
  return { ok: false, status: "FAIL", c_ready: false, modulePresent: true, pythonExecutable: python, message: outcome.stderr || "B5 runner produced no JSON output" };
}

app.get("/api/chambers/b5/status", async (req, res) => {
  try {
    const storeDir = resolveSafeBStoreDir(typeof req.query.store_dir === "string" ? req.query.store_dir : undefined);
    const result = await runB5Runner("status", storeDir);
    return res.json({ store_dir: path.basename(storeDir), ...result });
  } catch (error) {
    return res.status(400).json({ ok: false, status: "FAIL", c_ready: false, message: error instanceof Error ? error.message : String(error) });
  }
});

app.post("/api/chambers/b5/execute", async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const storeDir = resolveSafeBStoreDir(typeof body.store_dir === "string" ? body.store_dir : undefined);
    const b2Sha = typeof body.b4_result_sha256 === "string" ? body.b4_result_sha256 : undefined;
    const result = await runB5Runner("execute", storeDir, b2Sha);
    return res.json({ store_dir: path.basename(storeDir), ...result });
  } catch (error) {
    return res.status(400).json({ ok: false, status: "FAIL", c_ready: false, message: error instanceof Error ? error.message : String(error) });
  }
});

app.post("/api/chambers/b5/freeze", async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const storeDir = resolveSafeBStoreDir(typeof body.store_dir === "string" ? body.store_dir : undefined);
    const result = await runB5Runner("freeze", storeDir);
    return res.json({ store_dir: path.basename(storeDir), ...result });
  } catch (error) {
    return res.status(400).json({ ok: false, status: "FAIL", c_ready: false, message: error instanceof Error ? error.message : String(error) });
  }
});

app.post('/api/chambers/b2/dispatch', async (req, res) => {
  const body = (req.body ?? {}) as {
    store_dir?: unknown;
    branch_assignments?: unknown;
    person_json_addresses?: unknown;
    corpus_url?: unknown;
  };
  if (!b2ModulePresent()) {
    res.status(503).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'ModuleNotPresent',
      message: 'B2 module is not installed on this server.',
    });
    return;
  }
  const runtime = await probePythonRuntime();
  if (!runtime.compatible) {
    res.status(503).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'RuntimeIncompatible',
      message: runtime.error ?? 'Python 3.12 is required for B2.',
    });
    return;
  }
  if (
    fileSha256(B_COMMON_SCRIPT_PATH) !== EXPECTED_B_COMMON_SHA256 ||
    fileSha256(B1_SCRIPT_PATH) !== EXPECTED_B1_SHA256 ||
    fileSha256(B2_SCRIPT_PATH) !== EXPECTED_B2_SHA256
  ) {
    res.status(500).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'SourceIntegrityMismatch',
      message: 'B2 source hash mismatch; refusing to run.',
    });
    return;
  }
  if (typeof body.store_dir !== 'string' || !body.store_dir.trim()) {
    res.status(400).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'B2IngressError',
      message: 'dispatch requires a store_dir (the sealed B1 run id).',
    });
    return;
  }
  let storeDir: string;
  try {
    storeDir = resolveSafeBStoreDir(body.store_dir);
  } catch (err) {
    res.status(400).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'B2IngressError',
      message: err instanceof Error ? err.message : 'Invalid store_dir.',
    });
    return;
  }
  const python = resolveConfiguredPythonExecutable();
  if (!python) {
    res.status(503).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'RuntimeIncompatible',
      message: 'No Python 3.12 executable found.',
    });
    return;
  }
  const outcome = await runPythonRunnerFile(
    python,
    B2_RUNNER_PATH,
    ['--action', 'dispatch', '--store-dir', storeDir],
    {
      branch_assignments:
        body.branch_assignments && typeof body.branch_assignments === 'object'
          ? body.branch_assignments
          : {},
      person_json_addresses: Array.isArray(body.person_json_addresses)
        ? body.person_json_addresses
        : [],
      corpus_url: typeof body.corpus_url === 'string' ? body.corpus_url : '',
    },
  );
  if (!outcome.ok || !outcome.parsed || typeof outcome.parsed !== 'object') {
    res.status(500).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'RunnerError',
      message: outcome.stderr || 'B2 runner returned no JSON.',
    });
    return;
  }
  res.status(200).json(outcome.parsed);
});

app.post('/api/chambers/b2/resolve', async (req, res) => {
  const body = (req.body ?? {}) as {
    store_dir?: unknown;
    address?: unknown;
  };
  if (!b2ModulePresent()) {
    res.status(503).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'ModuleNotPresent',
      message: 'B2 module is not installed on this server.',
    });
    return;
  }
  const runtime = await probePythonRuntime();
  if (!runtime.compatible) {
    res.status(503).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'RuntimeIncompatible',
      message: runtime.error ?? 'Python 3.12 is required for B2.',
    });
    return;
  }
  if (
    fileSha256(B_COMMON_SCRIPT_PATH) !== EXPECTED_B_COMMON_SHA256 ||
    fileSha256(B1_SCRIPT_PATH) !== EXPECTED_B1_SHA256 ||
    fileSha256(B2_SCRIPT_PATH) !== EXPECTED_B2_SHA256
  ) {
    res.status(500).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'SourceIntegrityMismatch',
      message: 'B2 source hash mismatch; refusing to run.',
    });
    return;
  }
  if (typeof body.store_dir !== 'string' || !body.store_dir.trim()) {
    res.status(400).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'B2IngressError',
      message: 'resolve requires a store_dir (the sealed B1 run id).',
    });
    return;
  }
  let storeDir: string;
  try {
    storeDir = resolveSafeBStoreDir(body.store_dir);
  } catch (err) {
    res.status(400).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'B2IngressError',
      message: err instanceof Error ? err.message : 'Invalid store_dir.',
    });
    return;
  }
  const python = resolveConfiguredPythonExecutable();
  if (!python) {
    res.status(503).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'RuntimeIncompatible',
      message: 'No Python 3.12 executable found.',
    });
    return;
  }
  const outcome = await runPythonRunnerFile(
    python,
    B2_RUNNER_PATH,
    ['--action', 'resolve', '--store-dir', storeDir],
    {
      address: typeof body.address === 'string' ? body.address : '',
    },
  );
  if (!outcome.ok || !outcome.parsed || typeof outcome.parsed !== 'object') {
    res.status(500).json({
      ok: false,
      chamber: 'B2',
      status: 'FAIL',
      errorType: 'RunnerError',
      message: outcome.stderr || 'B2 runner returned no JSON.',
    });
    return;
  }
  res.status(200).json(outcome.parsed);
});

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MARA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
