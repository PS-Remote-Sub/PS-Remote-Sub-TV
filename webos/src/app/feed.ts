export type SseState = 'idle' | 'connecting' | 'open' | 'failed';

/** What an SSE client reports. Port of the SseClient.kt callbacks. */
export interface SseCallbacks {
  onConnecting(): void;
  onOpen(): void;
  onEvent(name: string, data: string): void;
  onFailure(reason: string): void;
}

export interface SseHandle {
  start(): void;
  stop(): void;
}

export type SseFactory = (url: string, callbacks: SseCallbacks) => SseHandle;
