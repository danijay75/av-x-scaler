import type { ChildProcess } from 'node:child_process';
import {
  runOnnxVideoPassDirect,
  type OnnxWorkerInboundMessage,
  type OnnxWorkerOutboundMessage,
} from './onnxEngine';

const parentPort = (
  process as unknown as {
    parentPort?: {
      on: (event: 'message', listener: (ev: { data: unknown }) => void) => void;
      postMessage: (message: OnnxWorkerOutboundMessage) => void;
    };
  }
).parentPort;

if (!parentPort) {
  process.exit(1);
}

let cancelled = false;
let started = false;
let activeChildren: ChildProcess[] = [];

const killChildren = () => {
  for (const child of activeChildren) {
    try {
      if (!child.killed) {
        child.kill();
      }
    } catch {
      // Ignorer les erreurs si le processus est déjà terminé.
    }
  }
};

parentPort.on('message', (event) => {
  const msg = event.data as OnnxWorkerInboundMessage;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'cancel') {
    cancelled = true;
    killChildren();
    return;
  }

  if (msg.type === 'start' && !started) {
    started = true;
    const { item, config, binaries, modelPath, hintScale, tileSize, outputPath } =
      msg.payload;

    void runOnnxVideoPassDirect({
      item,
      config,
      binaries,
      modelPath,
      hintScale,
      tileSize,
      outputPath,
      onProgress: (progressRatio, stageLabel, etaSeconds) => {
        parentPort.postMessage({
          type: 'progress',
          progressRatio,
          stageLabel,
          etaSeconds,
        });
      },
      registerChildren: (children) => {
        activeChildren = children;
        if (cancelled) {
          killChildren();
        }
      },
      isCancelled: () => cancelled,
    })
      .then(() => {
        parentPort.postMessage({ type: 'done' });
        setTimeout(() => process.exit(0), 20);
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : String(err);
        const isCancel = cancelled || message === 'CANCELLED';
        parentPort.postMessage({
          type: 'error',
          message: isCancel ? 'Export annulé par l’utilisateur.' : message,
          cancelled: isCancel,
        });
        setTimeout(() => process.exit(0), 20);
      });
  }
});
