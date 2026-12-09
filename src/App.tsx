import { useEffect, useRef, useState } from 'react';
import { FlowAccordion } from './components/FlowAccordion';
import { TopBar } from './components/TopBar';
import { WorkbookStrip } from './components/WorkbookStrip';
import {
  DEFAULT_MODULE_REGISTRY,
  buildChamberInputSubmission,
  getChamberModuleAdapter,
} from './engine/moduleRegistry';
import {
  admitSuppliedPosting,
  applyVoyantProbeResult,
  approveChamber,
  beginChamberRun,
  beginVoyantPing,
  completeChamberRun,
  createInitialState,
  failChamberCheckIn,
  failChamberRun,
  getActiveChamberId,
  isValidVoyantUrl,
  markChamberHung,
  openDisapproveBox,
  recordChamberExecutionEvent,
  restartLeg,
  retryChamberWithReason,
  selectChamber,
  selectFlow,
  setA3ServerStatus,
  setB1ServerStatus,
  setB2ServerStatus,
  setInspectionTab,
  setVoyantUrl,
  submitDisapproveReason,
  updateB1DecoupleDraft,
  updateChamberProgress,
  updateDisapproveDraft,
  updateManualJobIngressDraft,
  updatePostingDraft,
  updateScoutCriteria,
} from './engine/workflowEngine';
import {
  A3ServerStatus,
  B1DecoupleDraft,
  B1ServerStatus,
  B2ServerStatus,
  ChamberExecutionCallbacks,
  ChamberExecutionHandle,
  ChamberId,
  ChamberModuleRegistry,
  EntryMode,
  FlowId,
  InspectionTab,
  ManualJobIngressDraft,
  PostingIntakeDraft,
  ScoutSearchCriteria,
  WorkflowState,
} from './types/mara';

interface AppProps {
  moduleRegistry?: ChamberModuleRegistry;
}

export default function App({ moduleRegistry = DEFAULT_MODULE_REGISTRY }: AppProps) {
  const [state, setState] = useState<WorkflowState>(() => createInitialState('scout'));
  const handlesRef = useRef<Partial<Record<ChamberId, ChamberExecutionHandle>>>({});
  const stateRef = useRef(state);
  stateRef.current = state;

  const abortAllRuns = () => {
    for (const id of Object.keys(handlesRef.current) as ChamberId[]) {
      try {
        handlesRef.current[id]?.abort?.();
      } catch {
        // Ignore cleanup errors from disconnected handles
      }
      delete handlesRef.current[id];
    }
  };

  const probeA3Status = () => {
    fetch('/api/chambers/a3/status')
      .then((res) => (res.ok ? (res.json() as Promise<A3ServerStatus>) : null))
      .then((data) => {
        if (data) {
          setState((prev) => setA3ServerStatus(prev, data));
        } else {
          setState((prev) =>
            setA3ServerStatus(prev, {
              ok: false,
              modulePresent: false,
              pythonExecutable: null,
              pythonVersion: null,
              declaredRuntime: 'Python 3.12.x standard library',
              defaultScoutNamespaceUuidAvailable: false,
              defaultScoutNamespaceUuid: null,
              sourceIntegrity: {
                a3ScriptSha256: null,
                a3ScriptMatched: false,
                commonScriptSha256: null,
                commonScriptMatched: false,
              },
              upstreamChambers: {
                A1: 'Disconnected (Manual Ingress)',
                A2: 'Disconnected (Manual Ingress)',
              },
              downstreamChamber: {
                A4: 'Not connected',
              },
            })
          );
        }
      })
      .catch(() => {
        setState((prev) =>
          setA3ServerStatus(prev, {
            ok: false,
            modulePresent: false,
            pythonExecutable: null,
            pythonVersion: null,
            declaredRuntime: 'Python 3.12.x standard library',
            defaultScoutNamespaceUuidAvailable: false,
            defaultScoutNamespaceUuid: null,
            sourceIntegrity: {
              a3ScriptSha256: null,
              a3ScriptMatched: false,
              commonScriptSha256: null,
              commonScriptMatched: false,
            },
            upstreamChambers: {
              A1: 'Disconnected (Manual Ingress)',
              A2: 'Disconnected (Manual Ingress)',
            },
            downstreamChamber: {
              A4: 'Not connected',
            },
          })
        );
      });
  };
const probeB1Status = () => {
  fetch('/api/chambers/b1/status')
    .then((res) => res.json())
    .then((data) => {
      if (!data || typeof data !== 'object') {
        return;
      }
      const d = data as Partial<B1ServerStatus> & { ok?: boolean };
      setState((prev) =>
        setB1ServerStatus(prev, {
          ok: d.ok ?? false,
          modulePresent: d.modulePresent ?? false,
          pythonExecutable: d.pythonExecutable ?? null,
          pythonVersion: d.pythonVersion ?? null,
          runtimeCompatible: d.runtimeCompatible ?? false,
          declaredRuntime: d.declaredRuntime ?? 'Python 3.12.x',
          sourceIntegrity: {
            commonScriptPath: d.sourceIntegrity?.commonScriptPath,
            commonScriptSha256: d.sourceIntegrity?.commonScriptSha256 ?? null,
            commonScriptMatched: d.sourceIntegrity?.commonScriptMatched ?? false,
            b1ScriptPath: d.sourceIntegrity?.b1ScriptPath,
            b1ScriptSha256: d.sourceIntegrity?.b1ScriptSha256 ?? null,
            b1ScriptMatched: d.sourceIntegrity?.b1ScriptMatched ?? false,
          },
          upstreamChambers: {
            A1: d.upstreamChambers?.A1 ?? 'Disconnected (Manual Ingress)',
            A2: d.upstreamChambers?.A2 ?? 'Disconnected (Manual Ingress)',
          },
          downstreamChamber: {
            B2: d.downstreamChamber?.B2 ?? 'Not connected',
          },
          storeState: d.storeState,
        }),
      );
    })
    .catch(() => {
      setState((prev) =>
        setB1ServerStatus(prev, {
          ok: false,
          modulePresent: false,
          pythonExecutable: null,
          pythonVersion: null,
          runtimeCompatible: false,
          declaredRuntime: 'Python 3.12.x',
          sourceIntegrity: {
            commonScriptSha256: null,
            commonScriptMatched: false,
            b1ScriptSha256: null,
            b1ScriptMatched: false,
          },
          upstreamChambers: {
            A1: 'Disconnected (Manual Ingress)',
            A2: 'Disconnected (Manual Ingress)',
          },
          downstreamChamber: {
            B2: 'Not connected',
          },
        }),
      );
    });
};
  const probeB2Status = () => {
    fetch('/api/chambers/b2/status')
      .then((res) => res.json())
      .then((data) => {
        if (!data || typeof data !== 'object') {
          return;
        }
        const d = data as Partial<B2ServerStatus> & { ok?: boolean };
        setState((prev) =>
          setB2ServerStatus(prev, {
            ok: d.ok ?? false,
            modulePresent: d.modulePresent ?? false,
            pythonExecutable: d.pythonExecutable ?? null,
            pythonVersion: d.pythonVersion ?? null,
            runtimeCompatible: d.runtimeCompatible ?? false,
            declaredRuntime: d.declaredRuntime ?? 'Python 3.12.x',
            sourceIntegrity: {
              commonScriptPath: d.sourceIntegrity?.commonScriptPath,
              commonScriptSha256: d.sourceIntegrity?.commonScriptSha256 ?? null,
              commonScriptMatched: d.sourceIntegrity?.commonScriptMatched ?? false,
              b1ScriptPath: d.sourceIntegrity?.b1ScriptPath,
              b1ScriptSha256: d.sourceIntegrity?.b1ScriptSha256 ?? null,
              b1ScriptMatched: d.sourceIntegrity?.b1ScriptMatched ?? false,
              b2ScriptPath: d.sourceIntegrity?.b2ScriptPath,
              b2ScriptSha256: d.sourceIntegrity?.b2ScriptSha256 ?? null,
              b2ScriptMatched: d.sourceIntegrity?.b2ScriptMatched ?? false,
            },
            upstreamChambers: {
              B1: d.upstreamChambers?.B1 ?? 'Disconnected (Manual Ingress)',
            },
            downstreamChamber: {
              B3: d.downstreamChamber?.B3 ?? 'Not connected',
            },
            storeState: d.storeState,
            b1StoreState: d.b1StoreState,
          }),
        );
      })
      .catch(() => {
        setState((prev) =>
          setB2ServerStatus(prev, {
            ok: false,
            modulePresent: false,
            pythonExecutable: null,
            pythonVersion: null,
            runtimeCompatible: false,
            declaredRuntime: 'Python 3.12.x',
            sourceIntegrity: {
              commonScriptSha256: null,
              commonScriptMatched: false,
              b1ScriptSha256: null,
              b1ScriptMatched: false,
              b2ScriptSha256: null,
              b2ScriptMatched: false,
            },
            upstreamChambers: {
              B1: 'Disconnected (Manual Ingress)',
            },
            downstreamChamber: {
              B3: 'Not connected',
            },
          }),
        );
      });
  };

  useEffect(() => {
    probeA3Status();
  probeB1Status();
    probeB2Status();
    return () => {
      abortAllRuns();
    };
  }, []);

  const executeChamber = (chamberId: ChamberId, isRetry: boolean) => {
    const adapter = getChamberModuleAdapter(moduleRegistry, chamberId);
    if (!adapter) {
      return;
    }
    const moduleMeta = {
      moduleId: adapter.moduleId,
      moduleName: adapter.moduleName,
      moduleVersion: adapter.moduleVersion,
      executionMode: adapter.executionMode,
    };

    let initiatedRunId: string | null = null;
    let builtSubmission: ReturnType<typeof buildChamberInputSubmission> | null = null;

    setState((prev) => {
      const attemptNumber = prev.chambers[chamberId].runCount + 1;
      const runId = `${chamberId}-RUN-${String(attemptNumber).padStart(2, '0')}`;
      const submission = buildChamberInputSubmission(prev, chamberId, {
        runId,
        attemptNumber,
        adapter,
      });

      const next = isRetry
        ? retryChamberWithReason(prev, chamberId, { moduleMeta, submission })
        : beginChamberRun(prev, chamberId, { isRetry: false, moduleMeta, submission });

      if (next.chambers[chamberId].status === 'running') {
        initiatedRunId = next.chambers[chamberId].activeRunId;
        builtSubmission = submission;
      }
      return next;
    });

    queueMicrotask(() => {
      const runId = initiatedRunId;
      const submission = builtSubmission;
      if (!runId || !submission) return;

      const callbacks: ChamberExecutionCallbacks = {
        onEvent: (evt) => {
          setState((prev) => recordChamberExecutionEvent(prev, chamberId, runId, evt));
        },
        onProgress: (progress) => {
          setState((prev) => updateChamberProgress(prev, chamberId, runId, progress));
        },
        onComplete: (result) => {
          delete handlesRef.current[chamberId];
          setState((prev) => completeChamberRun(prev, chamberId, { result, runId }));
        },
        onFailure: (failure) => {
          delete handlesRef.current[chamberId];
          setState((prev) => failChamberRun(prev, chamberId, failure, runId));
        },
        onHung: (reason) => {
          delete handlesRef.current[chamberId];
          setState((prev) => markChamberHung(prev, chamberId, reason));
        },
      };

      try {
        const maybeHandle = adapter.startRun(submission, callbacks);
        if (maybeHandle && typeof (maybeHandle as Promise<unknown>).then === 'function') {
          (maybeHandle as Promise<ChamberExecutionHandle | void>)
            .then((resolved) => {
              if (resolved) {
                handlesRef.current[chamberId] = resolved;
              }
            })
            .catch((err: unknown) => {
              delete handlesRef.current[chamberId];
              setState((prev) =>
                failChamberRun(
                  prev,
                  chamberId,
                  {
                    message: err instanceof Error ? err.message : 'Module execution failed.',
                    retryable: true,
                  },
                  runId
                )
              );
            });
        } else if (maybeHandle) {
          handlesRef.current[chamberId] = maybeHandle as ChamberExecutionHandle;
        }
      } catch (err: unknown) {
        delete handlesRef.current[chamberId];
        setState((prev) =>
          failChamberRun(
            prev,
            chamberId,
            {
              message: err instanceof Error ? err.message : 'Module execution failed.',
              retryable: true,
            },
            runId
          )
        );
      }
    });
  };

const handleSelectEntryMode = (mode: EntryMode) => {
  abortAllRuns();
  setState((prev) => {
    const fresh = createInitialState(mode);
    const withA3 =
      mode === 'scout' && prev.a3ServerStatus
        ? setA3ServerStatus(fresh, prev.a3ServerStatus)
        : fresh;
    const withB1 = mode === 'supplied_job' && prev.b1ServerStatus
      ? setB1ServerStatus(withA3, prev.b1ServerStatus)
      : withA3;
    return mode === 'supplied_job' && prev.b2ServerStatus
      ? setB2ServerStatus(withB1, prev.b2ServerStatus)
      : withB1;
  });
  if (mode === 'scout') {
    probeA3Status();
  }
  if (mode === 'supplied_job') {
    probeB1Status();
    probeB2Status();
  }
};

  const handleStart = (chamberId: ChamberId) => {
    executeChamber(chamberId, false);
  };

  const handleRetry = (chamberId: ChamberId) => {
    executeChamber(chamberId, true);
  };

  const handleOpenDisapprove = (chamberId: ChamberId) => {
    setState((prev) => openDisapproveBox(prev, chamberId));
  };

  const handleUpdateDisapproveDraft = (text: string) => {
    setState((prev) => updateDisapproveDraft(prev, text));
  };

  const handleConfirmDisapprove = (chamberId: ChamberId) => {
    const snapshot = stateRef.current;
    const runtime = snapshot.chambers[chamberId];
    const adapter = getChamberModuleAdapter(moduleRegistry, chamberId);
    const reason = snapshot.disapproveDraft.trim();

    setState((prev) => submitDisapproveReason(prev, chamberId));

    if (adapter?.onOperatorDisposition && reason) {
      Promise.resolve(
        adapter.onOperatorDisposition({
          decision: 'disapproved',
          chamberId,
          runId: runtime.activeRunId,
          attemptNumber: runtime.runCount,
          decidedAt: new Date().toISOString(),
          reason,
          artifactId: runtime.egress?.artifactId ?? null,
          artifactVersion: runtime.egress?.artifactVersion ?? null,
        })
      ).catch(() => {
        // Local disapproval remains recorded even if external hook rejects
      });
    }
  };

  const handleRestartLeg = (flowId: FlowId) => {
    abortAllRuns();
    setState((prev) => restartLeg(prev, flowId));
  };

  const handleApprove = (chamberId: ChamberId) => {
    const snapshot = stateRef.current;
    const runtime = snapshot.chambers[chamberId];
    const adapter = getChamberModuleAdapter(moduleRegistry, chamberId);

  if (snapshot.workbook.connectionStatus !== 'connected' && !adapter?.onOperatorDisposition) {
      setState((prev) => approveChamber(prev, chamberId));
      return;
    }

    if (!adapter?.onOperatorDisposition) {
      setState((prev) => approveChamber(prev, chamberId));
      return;
    }

    Promise.resolve(
      adapter.onOperatorDisposition({
        decision: 'approved',
        chamberId,
        runId: runtime.activeRunId,
        attemptNumber: runtime.runCount,
        decidedAt: new Date().toISOString(),
        artifactId: runtime.egress?.artifactId ?? null,
        artifactVersion: runtime.egress?.artifactVersion ?? null,
      })
    )
      .then((propagation) => {
        if (propagation && !propagation.ok) {
          setState((prev) =>
            failChamberCheckIn(
              prev,
              chamberId,
              propagation.errorMessage ?? 'Approved artifact propagation failed.'
            )
          );
          return;
        }
        const verifiedPersistence =
          Boolean(propagation?.ok) &&
          propagation?.sharedLibraryPersisted === true &&
          propagation?.readBackVerified === true &&
          Boolean(propagation?.sharedLibraryReceiptId?.trim()) &&
          Boolean(propagation?.sharedLibraryLocation?.trim());

        setState((prev) =>
          approveChamber(prev, chamberId, new Date(), {
            propagation: verifiedPersistence ? propagation! : undefined,
          })
        );
      })
      .catch((err: unknown) => {
        setState((prev) =>
          failChamberCheckIn(
            prev,
            chamberId,
            err instanceof Error ? err.message : 'Check-in failed.'
          )
        );
      });
  };

  const handleSelectFlow = (flowId: FlowId) => {
    setState((prev) => selectFlow(prev, flowId));
  };

  const handleSelectChamber = (chamberId: ChamberId) => {
    setState((prev) => selectChamber(prev, chamberId));
  };

  const handleSelectTab = (tab: InspectionTab) => {
    setState((prev) => setInspectionTab(prev, tab));
  };

  const handleChangeVoyantUrl = (url: string) => {
    setState((prev) => setVoyantUrl(prev, url));
  };

  const handlePingVoyant = async () => {
    const targetUrl = state.voyant.url.trim();
    if (!isValidVoyantUrl(targetUrl)) {
      setState((prev) =>
        applyVoyantProbeResult(prev, {
          reachable: false,
          corpusLabel: null,
          documentCount: null,
        })
      );
      return;
    }

    setState((prev) => beginVoyantPing(prev));

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(targetUrl, { method: 'GET', signal: controller.signal });
      if (!res.ok) {
        setState((prev) =>
          applyVoyantProbeResult(prev, {
            reachable: false,
            corpusLabel: null,
            documentCount: null,
          })
        );
        return;
      }

      const text = await res.text();
      if (!text.trim()) {
        setState((prev) =>
          applyVoyantProbeResult(prev, {
            reachable: true,
            corpusLabel: null,
            documentCount: null,
          })
        );
        return;
      }

      let corpusLabel: string | null = null;
      let documentCount: number | null = null;
      try {
        const parsed = JSON.parse(text) as Record<string, unknown>;
        if (typeof parsed.corpusLabel === 'string' && parsed.corpusLabel.trim()) {
          corpusLabel = parsed.corpusLabel.trim();
        }
        if (typeof parsed.documentCount === 'number' && Number.isFinite(parsed.documentCount)) {
          documentCount = parsed.documentCount;
        }
      } catch {
        // Non-JSON response leaves metadata fields empty
      }

      setState((prev) =>
        applyVoyantProbeResult(prev, {
          reachable: true,
          corpusLabel,
          documentCount,
        })
      );
    } catch {
      setState((prev) =>
        applyVoyantProbeResult(prev, {
          reachable: false,
          corpusLabel: null,
          documentCount: null,
        })
      );
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const handleUpdatePostingDraft = (patch: Partial<PostingIntakeDraft>) => {
    setState((prev) => updatePostingDraft(prev, patch));
  };

const handleAdmitPosting = () => {
  setState((prev) => {
    const admitted = admitSuppliedPosting(prev);
    const raw = (admitted.admittedPosting?.segments ?? [])
      .map((seg) => seg.text)
      .join('\n')
      .trim();
    if (!raw || admitted.b1DecoupleDraft.rawPosting.trim()) {
      return admitted;
    }
    return updateB1DecoupleDraft(admitted, {
      ...admitted.b1DecoupleDraft,
      rawPosting: raw,
    });
  });
};

  const handleUpdateScoutCriteria = (patch: Partial<ScoutSearchCriteria>) => {
    setState((prev) => updateScoutCriteria(prev, patch));
  };

  const handleUpdateManualJobIngressDraft = (patch: Partial<ManualJobIngressDraft>) => {
    setState((prev) => updateManualJobIngressDraft(prev, patch));
  };

  const handleA3StatusLoaded = (status: A3ServerStatus) => {
    setState((prev) => setA3ServerStatus(prev, status));
  };
const handleUpdateB1DecoupleDraft = (patch: Partial<B1DecoupleDraft>) => {
  setState((prev) =>
    updateB1DecoupleDraft(prev, { ...prev.b1DecoupleDraft, ...patch }),
  );
};

const handleLoadB1Lineage = () => {
  setState((prev) => {
    const raw = (prev.admittedPosting?.segments ?? [])
      .map((seg) => seg.text)
      .join('\n')
      .trim();
    return updateB1DecoupleDraft(prev, {
      ...prev.b1DecoupleDraft,
      rawPosting: raw || prev.b1DecoupleDraft.rawPosting,
      runId: prev.b1DecoupleDraft.runId || 'B1-RUN-01',
      targetId: prev.b1DecoupleDraft.targetId || 'B1-TGT-01',
      lineage: 'manual-ingress',
    });
  });
};

const handleB1StatusLoaded = (status: B1ServerStatus) => {
  setState((prev) => setB1ServerStatus(prev, status));
};
  const handleB2StatusLoaded = (status: B2ServerStatus) => {
    setState((prev) => setB2ServerStatus(prev, status));
  };

  const activeChamberId = getActiveChamberId(state);
  const activeRuntime = state.chambers[activeChamberId];
  const hasLocalUnapprovedWork =
    activeRuntime.hasLocalPayload && activeRuntime.status !== 'approved';

  return (
    <div className="min-h-screen bg-slate-200 text-slate-950">
      <TopBar
        entryMode={state.entryMode}
        onSelectEntryMode={handleSelectEntryMode}
      />

      <WorkbookStrip
        workbook={state.workbook}
        hasLocalUnapprovedWork={hasLocalUnapprovedWork}
        activeChamberId={activeChamberId}
      />

      <main className="mx-auto max-w-[1400px] px-6 py-6">
        <FlowAccordion
          state={state}
          moduleRegistry={moduleRegistry}
          onSelectFlow={handleSelectFlow}
          onSelectChamber={handleSelectChamber}
          onStart={handleStart}
          onRetry={handleRetry}
          onOpenDisapprove={handleOpenDisapprove}
          onUpdateDisapproveDraft={handleUpdateDisapproveDraft}
          onConfirmDisapprove={handleConfirmDisapprove}
          onRestartLeg={handleRestartLeg}
          onApprove={handleApprove}
          onSelectTab={handleSelectTab}
          onChangeVoyantUrl={handleChangeVoyantUrl}
          onPingVoyant={handlePingVoyant}
          onUpdatePostingDraft={handleUpdatePostingDraft}
          onAdmitPosting={handleAdmitPosting}
          onUpdateScoutCriteria={handleUpdateScoutCriteria}
          onUpdateManualJobIngressDraft={handleUpdateManualJobIngressDraft}
          onA3StatusLoaded={handleA3StatusLoaded}
  b1DecoupleDraft={state.b1DecoupleDraft}
  b1ServerStatus={state.b1ServerStatus}
      b2ServerStatus={state.b2ServerStatus}
        onUpdateB1DecoupleDraft={handleUpdateB1DecoupleDraft}
        onLoadB1Lineage={handleLoadB1Lineage}
        onB1StatusLoaded={handleB1StatusLoaded}
      onB2StatusLoaded={handleB2StatusLoaded}
        />
      </main>
    </div>
  );
}
