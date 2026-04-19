import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { Excalidraw } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';

type ExcalidrawElement = Record<string, unknown> & { id: string };
type AppState = Record<string, unknown>;
type BinaryFiles = Record<string, unknown>;

interface ExcalidrawFile {
  type: 'excalidraw';
  version: number;
  source: string;
  elements: ExcalidrawElement[];
  appState: { viewBackgroundColor: string } & AppState;
  files: BinaryFiles;
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'conflict';

const SAVE_DEBOUNCE_MS = 800;

const fullCanvasStyle: CSSProperties = { width: '100%', height: '100%' };

async function fetchScene(): Promise<{ scene: ExcalidrawFile; etag: string }> {
  const res = await fetch('/api/scene', { cache: 'no-store' });
  if (!res.ok) throw new Error(`GET /api/scene → ${res.status}`);
  const etag = res.headers.get('ETag') ?? '';
  const scene = (await res.json()) as ExcalidrawFile;
  return { scene, etag };
}

async function putScene(
  scene: ExcalidrawFile,
  etag: string,
): Promise<
  | { ok: true; etag: string }
  | { ok: false; status: number; etag?: string }
> {
  const res = await fetch('/api/scene', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'If-Match': etag,
    },
    body: JSON.stringify(scene),
  });
  if (res.ok) {
    const body = (await res.json()) as { etag: string };
    return { ok: true, etag: body.etag };
  }
  let serverEtag: string | undefined;
  try {
    const body = (await res.json()) as { etag?: string };
    serverEtag = body?.etag;
  } catch {
    /* ignore */
  }
  if (serverEtag) {
    return { ok: false, status: res.status, etag: serverEtag };
  }
  return { ok: false, status: res.status };
}

/** Merge UI scene with the latest server scene by stable ID.
 *  - Elements present in UI win (the user just edited them).
 *  - Elements present only on server are preserved (some other writer added).
 */
function mergeScenes(
  ui: ExcalidrawFile,
  server: ExcalidrawFile,
): ExcalidrawFile {
  const uiIds = new Set(ui.elements.map(e => e.id));
  const serverOnly = server.elements.filter(e => !uiIds.has(e.id));
  return {
    ...ui,
    elements: [...ui.elements, ...serverOnly],
  };
}

interface HealthInfo {
  scene: string;
}

export default function App() {
  const [initialData, setInitialData] = useState<ExcalidrawFile | null>(null);
  const [scenePath, setScenePath] = useState<string>('');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [toast, setToast] = useState<string | null>(null);

  const etagRef = useRef<string>('');
  const lastUiSceneRef = useRef<ExcalidrawFile | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const conflictRetryRef = useRef<number>(0);

  // Initial load
  const reload = useCallback(async () => {
    setSaveStatus('idle');
    try {
      const { scene, etag } = await fetchScene();
      etagRef.current = etag;
      lastUiSceneRef.current = scene;
      setInitialData(scene);
      setSaveStatus('saved');
    } catch (e) {
      console.error(e);
      setToast(`Failed to load scene: ${(e as Error).message}`);
      setSaveStatus('error');
    }
  }, []);

  useEffect(() => {
    void reload();
    void fetch('/health')
      .then(r => r.json() as Promise<HealthInfo>)
      .then(h => setScenePath(h.scene))
      .catch(() => undefined);
  }, [reload]);

  const flushSave = useCallback(async () => {
    if (!lastUiSceneRef.current) return;
    if (inFlightRef.current) {
      await inFlightRef.current;
    }
    const send = async () => {
      const sceneSnapshot = lastUiSceneRef.current!;
      const etagBefore = etagRef.current;
      setSaveStatus('saving');
      const result = await putScene(sceneSnapshot, etagBefore);
      if (result.ok) {
        etagRef.current = result.etag;
        conflictRetryRef.current = 0;
        setSaveStatus('saved');
        return;
      }
      if (result.status === 409 && result.etag) {
        // re-fetch + merge + retry once
        if (conflictRetryRef.current >= 1) {
          setSaveStatus('conflict');
          setToast('Save conflict — please reload');
          conflictRetryRef.current = 0;
          return;
        }
        conflictRetryRef.current += 1;
        try {
          const { scene: serverScene, etag: freshEtag } = await fetchScene();
          const merged = mergeScenes(sceneSnapshot, serverScene);
          lastUiSceneRef.current = merged;
          etagRef.current = freshEtag;
          const retry = await putScene(merged, freshEtag);
          if (retry.ok) {
            etagRef.current = retry.etag;
            conflictRetryRef.current = 0;
            setSaveStatus('saved');
            return;
          }
          setSaveStatus('conflict');
          setToast('Save conflict — please reload');
        } catch (e) {
          console.error(e);
          setSaveStatus('error');
          setToast(`Conflict resolution failed: ${(e as Error).message}`);
        }
        return;
      }
      setSaveStatus('error');
      setToast(`Save failed (${result.status})`);
    };
    inFlightRef.current = send().finally(() => {
      inFlightRef.current = null;
    });
    await inFlightRef.current;
  }, []);

  const onChange = useCallback(
    (
      elements: readonly ExcalidrawElement[],
      appState: AppState,
      files: BinaryFiles,
    ) => {
      const next: ExcalidrawFile = {
        type: 'excalidraw',
        version: 2,
        source: 'excalidraw-local-skill',
        elements: elements.map(e => ({ ...e })),
        appState: {
          viewBackgroundColor:
            (appState.viewBackgroundColor as string | undefined) ?? '#ffffff',
        },
        files: files ?? {},
      };
      lastUiSceneRef.current = next;
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        void flushSave();
      }, SAVE_DEBOUNCE_MS);
    },
    [flushSave],
  );

  const initialDataForExcalidraw = useMemo(() => {
    if (!initialData) return null;
    return {
      elements: initialData.elements as never,
      appState: initialData.appState as never,
      files: initialData.files as never,
      scrollToContent: true,
    };
  }, [initialData]);

  return (
    <div className="workbench">
      <header className="workbench-header">
        <strong>Excalidraw Workbench</strong>
        <span className="scene-path" title={scenePath}>
          {scenePath || '(loading…)'}
        </span>
        <span className={`save-status ${saveStatus}`}>{saveStatus}</span>
        <button
          type="button"
          onClick={() => {
            void reload();
          }}
        >
          Reload from disk
        </button>
        <button
          type="button"
          onClick={() => {
            if (debounceTimerRef.current) {
              clearTimeout(debounceTimerRef.current);
              debounceTimerRef.current = null;
            }
            void flushSave();
          }}
        >
          Save now
        </button>
      </header>
      <div className="workbench-canvas" style={fullCanvasStyle}>
        {initialDataForExcalidraw ? (
          <Excalidraw
            initialData={initialDataForExcalidraw}
            onChange={onChange as never}
          />
        ) : null}
      </div>
      {toast ? (
        <div className="toast" onClick={() => setToast(null)}>
          {toast}
        </div>
      ) : null}
    </div>
  );
}
