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
const RUNTIME_B_STORE_ROOT = path.resolve(ROOT_DIR, '.mara_runtime/b_store');
const EXPECTED_A1_SHA256 =
  'e77cf5153e32c6f703b3cc162f2011fb32e0df132cbe34de1ff1723dd0313d30';
const EXPECTED_A3_SHA256 =
  '31f425394060cd7ed4731c56729efbbebd31a1057fe33ca8dba6ae5eb580f503';
const EXPECTED_COMMON_SHA256 =
  '3a48436ba0197d8a159b3d4ba9e2cc53b4d869cf527dd030c954f39a9fee1939';
const EXPECTED_B_COMMON_SHA256 =
  'c960a884362ee6d8412e5e4e3924d7ad51eabd47fb1542eacb0274f735a0de7f';
const EXPECTED_B1_SHA256 =
  'dc3947504084381b079465d47b02964fd240e8859d7878ec4ab2b9ec20f3406e';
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
  executable: string | null;
  version: string | null;
  versionInfo: number[] | null;
  compatible: boolean;
  error?: string;
}

function probePythonRuntime(): PythonRuntimeProbe {
  const executable = resolveConfiguredPythonExecutable();
  if (!executable) {
    return {
      executable: null,
      version: null,
      versionInfo: null,
      compatible: false,
      error: 'No Python 3.12 executable found. Checked MARA_PYTHON_312_BIN, /usr/local/bin/python3.12, /opt/python3.12/bin/python3.12, /usr/bin/python3.12.',
    };
  }
  try {
    const { spawnSync } = require('node:child_process') as typeof import('node:child_process');
    const probe = spawnSync(
      executable,
      [
        '-I',
        '-B',
        '-c',
        'import json, sys; print(json.dumps({"executable": sys.executable, "version": sys.version.split()[0], "version_info": list(sys.version_info[:3])}))',
      ],
      { encoding: 'utf8' },
    );
    if (probe.status !== 0) {
      return {
        executable,
        version: null,
        versionInfo: null,
        compatible: false,
        error: `Python probe failed: ${(probe.stderr ?? '').toString().trim()}`,
      };
    }
    const parsed = JSON.parse(probe.stdout) as {
      executable: string;
      version: string;
      version_info: number[];
    };
    const [major, minor] = parsed.version_info;
    const compatible = major === 3 && minor === 12;
    return {
      executable: parsed.executable,
      version: parsed.version,
      versionInfo: parsed.version_info,
      compatible,
      error: compatible
        ? undefined
        : `Python ${parsed.version} is not 3.12.x. B1/B2 require Python 3.12 exactly.`,
    };
  } catch (err) {
    return {
      executable,
      version: null,
      versionInfo: null,
      compatible: false,
      error: err instanceof Error ? err.message : 'Python probe failed.',
    };
  }
}

function canonicalSort(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalSort(item));
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return Object.fromEntries(entries.map(([k, v]) => [k, canonicalSort(v)]));
  }
  return value;
}

function computeDiskSha256(disk: Record<string, unknown>): string {
  const canonical = JSON.stringify(canonicalSort(disk));
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function fileSha256(filePath: string): string | null {
  try {
    const bytes = fs.readFileSync(filePath);
    return crypto.createHash('sha256').update(bytes).digest('hex');
  } catch {
    return null;
  }
}

function runPythonA1(payload: Record<string, unknown>): Promise<{
  ok: boolean;
  parsed: unknown;
  stdout: string;
  stderr: string;
}> {
  return new Promise((resolve) => {
    const python = resolveConfiguredPythonExecutable();
    if (!python) {
      resolve({
        ok: false,
        parsed: null,
        stdout: '',
        stderr: 'No Python 3.12 executable found.',
      });
      return;
    }
    const child = spawn(python, ['-I', '-B', A1_SCRIPT_PATH], {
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
      resolve({ ok: false, parsed: null, stdout, stderr: err.message });
    });
    child.on('close', () => {
      let parsed: unknown = null;
      let parsedOk = false;
      try {
        parsed = JSON.parse(stdout);
        parsedOk = true;
      } catch {
        parsedOk = false;
      }
      resolve({ ok: parsedOk, parsed, stdout, stderr });
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

function validateStoreRefPath(ref: string): void {
  if (path.isAbsolute(ref)) {
    throw new Error('store_dir must be a relative reference inside the runtime store.');
  }
  const normalized = path.normalize(ref);
  if (normalized === '..' || normalized.startsWith(`..${path.sep}`)) {
    throw new Error('store_dir escapes the runtime store.');
  }
}

function resolveSafeStoreDir(storeDir: unknown): string {
  if (typeof storeDir !== 'string' || storeDir.trim().length === 0) {
    const stamp = new Date().toISOString().replace(/[^0-9a-zA-Z]/g, '');
    return path.resolve(RUNTIME_A_STORE_ROOT, `a3-${stamp}`);
  }
  validateStoreRefPath(storeDir);
  const resolved = path.resolve(RUNTIME_A_STORE_ROOT, storeDir);
  if (resolved !== RUNTIME_A_STORE_ROOT && !resolved.startsWith(RUNTIME_A_STORE_ROOT + path.sep)) {
    throw new Error('store_dir escapes the runtime store.');
  }
  return resolved;
}

function resolveSafeBStoreDir(storeDir: unknown): string {
  if (typeof storeDir !== 'string' || storeDir.trim().length === 0) {
    const stamp = new Date().toISOString().replace(/[^0-9a-zA-Z]/g, '');
    return path.resolve(RUNTIME_B_STORE_ROOT, `b1-${stamp}`);
  }
  validateStoreRefPath(storeDir);
  const resolved = path.resolve(RUNTIME_B_STORE_ROOT, storeDir);
  if (resolved !== RUNTIME_B_STORE_ROOT && !resolved.startsWith(RUNTIME_B_STORE_ROOT + path.sep)) {
    throw new Error('store_dir escapes the B runtime store.');
  }
  return resolved;
}

async function runPythonJson(
  pythonExecutable: string,
  script: string,
  stdinPayload: unknown,
): Promise<{ ok: boolean; parsed: unknown; stdout: string; stderr: string; code: number | null }> {
  return new Promise((resolve) => {
    const child = spawn(pythonExecutable, ['-I', '-B', '-c', script], {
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

function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use((req, res, next) => {
    res.setHeader('X-MARA-Server', 'operator-workbench');
    next();
  });

  // ---- A1: Search-Scope Compiler ----
  app.get('/api/chambers/a1/status', (_req, res) => {
    const runtime = probePythonRuntime();
    const manifestOk = fs.existsSync(MANIFEST_PATH);
    res.status(200).json({
      ok: true,
      modulePresent: fs.existsSync(A1_SCRIPT_PATH),
      pythonExecutable: runtime.executable,
      pythonVersion: runtime.version,
      pythonVersionInfo: runtime.versionInfo,
      runtimeCompatible: runtime.compatible,
      runtimeError: runtime.error ?? null,
      declaredRuntime: DECLARED_RUNTIME,
      sourceIntegrity: {
        a1ScriptPath: A1_SCRIPT_PATH,
        a1ScriptSha256: fileSha256(A1_SCRIPT_PATH),
        a1ScriptMatched: fileSha256(A1_SCRIPT_PATH) === EXPECTED_A1_SHA256,
        commonScriptPath: COMMON_SCRIPT_PATH,
        commonScriptSha256: fileSha256(COMMON_SCRIPT_PATH),
        commonScriptMatched: fileSha256(COMMON_SCRIPT_PATH) === EXPECTED_COMMON_SHA256,
      },
      integrationManifestPresent: manifestOk,
    });
  });

  app.post('/api/chambers/a1/compile', async (req, res) => {
    const body = req.body ?? {};
    if (!fs.existsSync(A1_SCRIPT_PATH)) {
      res.status(404).json({
        ok: false,
        errorType: 'ModuleNotPresent',
        message: 'Mara/A/a1/a1_scout_compile.py is missing.',
      });
      return;
    }
    if (!fs.existsSync(COMMON_SCRIPT_PATH)) {
      res.status(404).json({
        ok: false,
        errorType: 'ModuleNotPresent',
        message: 'Mara/A/common.py is missing.',
      });
      return;
    }
    const runtime = probePythonRuntime();
    if (!runtime.compatible) {
      res.status(503).json({
        ok: false,
        errorType: 'RuntimeIncompatible',
        message: runtime.error ?? 'Python 3.12 is required.',
      });
      return;
    }
    if (
      fileSha256(A1_SCRIPT_PATH) !== EXPECTED_A1_SHA256 ||
      fileSha256(COMMON_SCRIPT_PATH) !== EXPECTED_COMMON_SHA256
    ) {
      res.status(500).json({
        ok: false,
        errorType: 'SourceIntegrityMismatch',
        message: 'A1 source hash mismatch; refusing to run.',
      });
      return;
    }
    const payload = {
      search_params: body.search_params ?? {},
      disk_id: body.disk_id ?? null,
      cartridge_id: body.cartridge_id ?? null,
      payload_id: body.payload_id ?? null,
      assigned_agent_id: body.assigned_agent_id ?? null,
    };
    const result = await runPythonA1(payload);
    if (!result.ok || !result.parsed || typeof result.parsed !== 'object') {
      res.status(500).json({
        ok: false,
        errorType: 'A1CompileFailed',
        message: result.stderr || 'A1 compile returned no JSON.',
      });
      return;
    }
    const parsed = result.parsed as { ok?: boolean; disk?: Record<string, unknown> };
    if (!parsed.ok || !parsed.disk) {
      res.status(200).json({
        ok: false,
        errorType: 'A1CompileFailed',
        message: 'A1 compile failed.',
        details: parsed,
      });
      return;
    }
    const disk = parsed.disk;
    const digestVerified = computeDiskSha256(disk) === disk.digest_sha256;
    res.status(200).json({
      ok: true,
      disk,
      runtime: {
        pythonExecutable: runtime.executable,
        pythonVersion: runtime.version,
        declaredRuntime: DECLARED_RUNTIME,
        a1ScriptSha256: fileSha256(A1_SCRIPT_PATH),
        commonScriptSha256: fileSha256(COMMON_SCRIPT_PATH),
        a1ScriptMatched: fileSha256(A1_SCRIPT_PATH) === EXPECTED_A1_SHA256,
        commonScriptMatched: fileSha256(COMMON_SCRIPT_PATH) === EXPECTED_COMMON_SHA256,
        digestVerified,
      },
    });
  });

  // ---- A3: Manual Job Ingress (evidence processor) ----
  app.get('/api/chambers/a3/status', (_req, res) => {
    const runtime = probePythonRuntime();
    const modulePresent = fs.existsSync(A3_SCRIPT_PATH) && fs.existsSync(COMMON_SCRIPT_PATH);
    res.status(200).json({
      ok: true,
      modulePresent,
      pythonExecutable: runtime.executable,
      pythonVersion: runtime.version,
      pythonVersionInfo: runtime.versionInfo,
      runtimeCompatible: runtime.compatible,
      runtimeError: runtime.error ?? null,
      declaredRuntime: DECLARED_RUNTIME,
      defaultScoutNamespaceUuidAvailable: false,
      defaultScoutNamespaceUuid: null,
      sourceIntegrity: {
        a3ScriptPath: A3_SCRIPT_PATH,
        a3ScriptSha256: fileSha256(A3_SCRIPT_PATH),
        a3ScriptMatched: fileSha256(A3_SCRIPT_PATH) === EXPECTED_A3_SHA256,
        commonScriptPath: COMMON_SCRIPT_PATH,
        commonScriptSha256: fileSha256(COMMON_SCRIPT_PATH),
        commonScriptMatched: fileSha256(COMMON_SCRIPT_PATH) === EXPECTED_COMMON_SHA256,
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
    const body = (req.body ?? {}) as {
      raw_posting?: unknown;
      company?: unknown;
      title?: unknown;
      location?: unknown;
      pay?: unknown;
      source_url?: unknown;
      run_id?: unknown;
      store_dir?: unknown;
    };
    if (typeof body.raw_posting !== 'string' || body.raw_posting.length === 0) {
      res.status(400).json({
        ok: false,
        errorType: 'A3InputError',
        message: 'raw_posting must be a non-empty string.',
      });
      return;
    }
    if (!fs.existsSync(A3_SCRIPT_PATH) || !fs.existsSync(COMMON_SCRIPT_PATH)) {
      res.status(503).json({
        ok: false,
        errorType: 'ModuleNotPresent',
        message: 'A3 module files are not present.',
      });
      return;
    }
    const runtime = probePythonRuntime();
    if (!runtime.compatible) {
      res.status(503).json({
        ok: false,
        errorType: 'RuntimeIncompatible',
        message: runtime.error ?? 'Python 3.12 is required.',
      });
      return;
    }
    if (
      fileSha256(A3_SCRIPT_PATH) !== EXPECTED_A3_SHA256 ||
      fileSha256(COMMON_SCRIPT_PATH) !== EXPECTED_COMMON_SHA256
    ) {
      res.status(500).json({
        ok: false,
        errorType: 'SourceIntegrityMismatch',
        message: 'A3 source hash mismatch.',
      });
      return;
    }
    let storeDir: string;
    try {
      storeDir = resolveSafeStoreDir(body.store_dir);
    } catch (err) {
      res.status(400).json({
        ok: false,
        errorType: 'A3InputError',
        message: err instanceof Error ? err.message : 'Invalid store_dir.',
      });
      return;
    }
    fs.mkdirSync(storeDir, { recursive: true });
    const python = resolveConfiguredPythonExecutable();
    if (!python) {
      res.status(503).json({
        ok: false,
        errorType: 'RuntimeIncompatible',
        message: 'No Python 3.12 executable found.',
      });
      return;
    }
    const bridge = `
import json, sys
sys.path.insert(0, 'Mara/A')
sys.path.insert(0, 'Mara/A/a3')
from a3_evidence_processor import manual_ingest_job, A3_EVIDENCE_SCHEMA_VERSION
from common import utc_now_iso

def main():
    payload = json.load(sys.stdin)
    result = manual_ingest_job(
        raw_posting=payload.get('raw_posting', ''),
        company=payload.get('company'),
        title=payload.get('title'),
        location=payload.get('location'),
        pay=payload.get('pay'),
        source_url=payload.get('source_url'),
        run_id=payload.get('run_id'),
        store_dir=payload.get('store_dir'),
    )
    print(json.dumps({'ok': True, 'schema_version': A3_EVIDENCE_SCHEMA_VERSION, 'generated_at': utc_now_iso(), **result}, default=str))

main()
`;
    const outcome = await runPythonJson(python, bridge, {
      raw_posting: body.raw_posting,
      company: typeof body.company === 'string' ? body.company : null,
      title: typeof body.title === 'string' ? body.title : null,
      location: typeof body.location === 'string' ? body.location : null,
      pay: typeof body.pay === 'string' ? body.pay : null,
      source_url: typeof body.source_url === 'string' ? body.source_url : null,
      run_id: typeof body.run_id === 'string' ? body.run_id : null,
      store_dir: storeDir,
    });
    if (!outcome.ok || !outcome.parsed || typeof outcome.parsed !== 'object') {
      res.status(500).json({
        ok: false,
        errorType: 'A3SubmitFailed',
        message: outcome.stderr || 'A3 submit returned no JSON.',
      });
      return;
    }
    res.status(200).json(outcome.parsed);
  });

  // ---- B1: Decouple posting (Mara/B/b1) ----
  const B1_RUNNER_PATH = path.resolve(ROOT_DIR, 'Mara/B/b1/b1_runner.py');
  const B1_SCRIPT_PATH = path.resolve(ROOT_DIR, 'Mara/B/b1/b1_decouple.py');
  const B_COMMON_SCRIPT_PATH = path.resolve(ROOT_DIR, 'Mara/B/common.py');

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
    const runtime = probePythonRuntime();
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
    const runtime = probePythonRuntime();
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

  // SPA fallback (Vite build output)
  app.get('*', (_req, res) => {
    res.sendFile(path.resolve(ROOT_DIR, 'dist/index.html'));
  });

  app.listen(PORT, () => {
    console.log(`MARA Operator Workbench server listening on http://localhost:${PORT}`);
  });
}

startServer();
