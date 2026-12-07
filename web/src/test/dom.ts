import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });

function copyProps(target: object, source: object) {
  for (const key of Object.getOwnPropertyNames(source)) {
    if (key in target) continue;
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    if (descriptor) Object.defineProperty(target, key, descriptor);
  }
}

(globalThis as unknown as { window: Window }).window = dom.window as unknown as Window;
(globalThis as unknown as { document: Document }).document = dom.window.document;
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
(globalThis as unknown as { HTMLElement: typeof HTMLElement }).HTMLElement = dom.window.HTMLElement;
(globalThis as unknown as { Node: typeof Node }).Node = dom.window.Node;
(globalThis as unknown as { Text: typeof Text }).Text = dom.window.Text;
(globalThis as unknown as { DocumentFragment: typeof DocumentFragment }).DocumentFragment = dom.window.DocumentFragment;
(globalThis as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent = dom.window.MouseEvent;
(globalThis as unknown as { Event: typeof Event }).Event = dom.window.Event;
(globalThis as unknown as { CustomEvent: typeof CustomEvent }).CustomEvent = dom.window.CustomEvent;
(globalThis as unknown as { getComputedStyle: typeof getComputedStyle }).getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
(globalThis as unknown as { requestAnimationFrame: typeof requestAnimationFrame }).requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 0) as unknown as number;
(globalThis as unknown as { cancelAnimationFrame: typeof cancelAnimationFrame }).cancelAnimationFrame = (id: number) => clearTimeout(id);

try {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
} catch {
  // ignore
}

copyProps(globalThis, dom.window as unknown as object);
