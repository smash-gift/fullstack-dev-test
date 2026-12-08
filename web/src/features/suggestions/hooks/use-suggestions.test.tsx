import { act, renderHook, waitFor } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { useSuggestions } from "./use-suggestions";

const requestId = "3f0c8a52-6c0e-4a4b-9d2f-0a6c2f0f6b11";
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const request = (occasion: string) => ({ occasion, relationship: "Friend", regenerate: false });

describe("useSuggestions", () => {
  it("drops a stale request without ever showing an error", async () => {
    server.use(
      http.post("*/api/suggestions", async ({ request: incoming }) => {
        const { occasion } = (await incoming.json()) as { occasion: string };
        if (occasion === "Slow") await delay("infinite");
        return HttpResponse.json({
          suggestions: [`${occasion} one.`, `${occasion} two.`],
          source: "llm",
          requestId,
        });
      }),
    );
    const statuses: string[] = [];
    const { result } = renderHook(() => {
      const hook = useSuggestions();
      statuses.push(hook.state.status);
      return hook;
    });

    let stale: Promise<unknown> | undefined;
    act(() => {
      stale = result.current.submit(request("Slow"));
    });
    act(() => {
      void result.current.submit(request("Fast"));
    });

    await waitFor(() => expect(result.current.state.status).toBe("success"));
    await expect(stale).resolves.toBeUndefined();
    expect(statuses).not.toContain("error");
    expect(result.current.state).toMatchObject({ suggestions: ["Fast one.", "Fast two."] });
  });
});
