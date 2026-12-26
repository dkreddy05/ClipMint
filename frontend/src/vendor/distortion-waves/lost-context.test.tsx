import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import { WaveRenderer } from "./renderer";

/* Safari can hand out a WebGL2 context that is already lost: it makes no
   shaders, programs or buffers, and every call on it is a no-op. */
function lostContext() {
  const noop = () => undefined;
  return new Proxy(
    {
      VERTEX_SHADER: 0x8b31,
      FRAGMENT_SHADER: 0x8b30,
      isContextLost: () => true,
      createShader: () => null,
      // Like Safari: a null shader is a TypeError, not a no-op.
      shaderSource: (shader: unknown) => {
        if (!shader) throw new TypeError("Argument 1 ('shader') to shaderSource must be an instance of WebGLShader");
      },
      createProgram: () => null,
      createBuffer: () => null,
      createTexture: () => null,
      createFramebuffer: () => null,
      getParameter: () => 0,
    } as Record<string | symbol, unknown>,
    { get: (target, key) => (key in target ? target[key] : noop) },
  );
}

let getContext: ReturnType<typeof vi.fn>;

beforeEach(() => {
  getContext = vi.fn((type: string) => (type === "webgl2" ? lostContext() : null));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(getContext as never);
  // jsdom has no ResizeObserver.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a lost WebGL context", () => {
  it("leaves the renderer not ok instead of throwing", () => {
    let renderer: WaveRenderer | undefined;
    expect(() => {
      renderer = new WaveRenderer(document.createElement("canvas"), { alpha: true });
    }).not.toThrow();
    expect(renderer?.ok).toBe(false);
    expect(renderer?.lost).toBe(true);
    expect(() => renderer?.dispose()).not.toThrow();
  });
});
