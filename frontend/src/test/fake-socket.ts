type Handler = (...args: unknown[]) => void;
type Ack = (error?: Error | null) => void;

/** Minimal stand-in for the socket.io client used by the store. */
export class FakeSocket {
  connected = false;
  /** When false, `joinAssignment` acks are held in `joins` until a test calls them. */
  autoAck = true;
  joins: { assignmentId: string; ack: Ack }[] = [];
  connectCalls = 0;
  private handlers = new Map<string, Handler[]>();

  on(event: string, handler: Handler) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    return this;
  }

  listenerCount(event: string) {
    return this.handlers.get(event)?.length ?? 0;
  }

  connect() {
    this.connectCalls += 1;
    this.connected = true;
    this.trigger("connect");
    return this;
  }

  disconnect() {
    this.connected = false;
    this.trigger("disconnect", "io client disconnect");
    return this;
  }

  timeout() {
    return {
      emit: (event: string, assignmentId: string, ack: Ack) => {
        if (event === "joinAssignment") {
          this.joins.push({ assignmentId, ack });
          if (this.autoAck) {
            ack(null);
          }
        }
      }
    };
  }

  /** Simulates the server emitting `event`. */
  trigger(event: string, ...args: unknown[]) {
    this.handlers.get(event)?.forEach((handler) => handler(...args));
  }

  /** Clears per-test state; handlers stay registered, as they would in the app. */
  reset() {
    this.disconnect();
    this.autoAck = true;
    this.joins = [];
    this.connectCalls = 0;
  }
}

export const fakeSocket = new FakeSocket();

export const socketIoClientMock = {
  io: () => fakeSocket
};
