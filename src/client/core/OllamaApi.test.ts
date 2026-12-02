/*
 * Copyright The Adaptive Palette copyright holders
 * See the AUTHORS.md file at the top-level directory of this distribution and at
 * https://github.com/inclusive-design/adaptive-palette/raw/main/AUTHORS.md.
 *
 * Licensed under the New BSD license. You may not use this file except in
 * compliance with this License.
 *
 * You may obtain a copy of the License at
 * https://github.com/inclusive-design/adaptive-palette/blob/main/LICENSE
 */

import { vi } from "vitest";
import {
  NUM_BATCH, getModelNames, hasModel, isLocalHost, isModelRunFailure, pickModel, pullModel, queryChat, readPrompt
} from "./OllamaApi";
import ollama from "ollama/browser";
import { adaptivePaletteGlobals } from "../state/GlobalData";
import { en } from "../i18n/en";

// Mock the entire ollama/browser module.
// `vi.mock` is hoisted above const declarations, so anything the factory closes over has
// to be created inside `vi.hoisted`.
const { mockOllamaClass, mockClientChat, mockClientPull } = vi.hoisted(() => {
  const mockClientChat = vi.fn();
  const mockClientPull = vi.fn();
  // A function expression, not an arrow: `queryChat` calls this with `new`, and arrow
  // functions are not constructible.
  const mockOllamaClass = vi.fn(function (config?: { fetch?: typeof fetch }) {
    void config;
    return { chat: mockClientChat, pull: mockClientPull };
  });
  return { mockOllamaClass, mockClientChat, mockClientPull };
});

vi.mock("ollama/browser", () => ({
  __esModule: true,
  default: {
    list: vi.fn(),
    chat: vi.fn(),
    pull: vi.fn(),
  },
  Ollama: mockOllamaClass,
}));

const mockedOllama = vi.mocked(ollama);
// Dynamically infer what mockedOllama returned types are supposed to be
type OllamaListResponse = Awaited<ReturnType<typeof mockedOllama.list>>;
type OllamaChatResponse = Awaited<ReturnType<typeof mockedOllama.chat>>;
type OllamaPullResponse = Awaited<ReturnType<typeof mockedOllama.pull>>;

describe("OllamaApi", (): void => {

  // Clear mocks before each test so they don't interfere with one another
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("isLocalHost", () => {
    test("is true for the hostnames of this computer", (): void => {
      expect(isLocalHost("localhost")).toBe(true);
      expect(isLocalHost("127.0.0.1")).toBe(true);
      expect(isLocalHost("[::1]")).toBe(true);
    });

    test("is false for a public hostname", (): void => {
      expect(isLocalHost("adaptive-palette.pages.dev")).toBe(false);
    });
  });

  describe("hasModel", () => {
    test("accepts an exact name", () => {
      expect(hasModel(["gemma4:12b", "llama3:8b"], "gemma4:12b")).toBe(true);
    });
    test("does not accept another tag", () => {
      expect(hasModel(["gemma4:27b"], "gemma4:12b")).toBe(false);
    });
    test("accepts :latest for a name with no tag", () => {
      expect(hasModel(["gemma4:latest"], "gemma4")).toBe(true);
    });
    test("finds nothing in an empty list", () => {
      expect(hasModel([], "gemma4:12b")).toBe(false);
    });
  });

  describe("pickModel", () => {
    beforeEach(() => {
      adaptivePaletteGlobals.models = ["phony-model:12b", "other-model:7b", "gemma4:latest"];
    });

    test("uses the configured model when it is available", () => {
      expect(pickModel("other-model:7b")).toBe("other-model:7b");
    });

    test("uses the installed :latest model for a configured name with no tag", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      expect(pickModel("gemma4")).toBe("gemma4:latest");
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    });

    test("falls back to the first available model, with a warning, when the configured one is missing", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      expect(pickModel("not-installed:70b")).toBe("phony-model:12b");
      expect(warn).toHaveBeenCalledTimes(1);
      warn.mockRestore();
    });

    test("falls back quietly when no model is configured", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      expect(pickModel("")).toBe("phony-model:12b");
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    });

    test("throws when no model is available", () => {
      adaptivePaletteGlobals.models = [];
      expect(() => pickModel("phony-model:12b")).toThrow(en.noModels);
    });
  });

  describe("getModelNames", () => {
    test("returns the model names", async (): Promise<void> => {
      const mockResponse = {
        models: [
          { name: "llama3" },
          { name: "mistral" },
        ],
      };

      // Casting through `unknown` tells TypeScript:
      // 1. "Treat this object as unknown" (which strips its current strict type constraints).
      // 2. "Now treat it as ListResponse" (which forces it to match the expected type).
      mockedOllama.list.mockResolvedValue(mockResponse as unknown as OllamaListResponse);

      const modelNames = await getModelNames();
      expect(mockedOllama.list).toHaveBeenCalledTimes(1);
      expect(modelNames).toEqual(["llama3", "mistral"]);
    });

    test("returns null when the request fails", async (): Promise<void> => {
      // Intentionally mock an error response to test error handling. Also spy on
      // console.error to suppress expected error logs during testing.
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      // Simulate a network error or Ollama being offline
      mockedOllama.list.mockRejectedValue(new Error("Connection refused"));

      const modelNames = await getModelNames();
      expect(mockedOllama.list).toHaveBeenCalledTimes(1);
      expect(modelNames).toBeNull();
      consoleErrorSpy.mockRestore();
    });

    test("returns an empty array when Ollama has no models", async (): Promise<void> => {
      mockedOllama.list.mockResolvedValue({ models: [] });

      expect(await getModelNames()).toEqual([]);
    });
  });

  describe("isModelRunFailure", () => {
    // What `ollama-js` throws for an error answer. Its `ResponseError` class is not exported.
    const responseError = (status: number): Error =>
      Object.assign(new Error("model failed"), { name: "ResponseError", status_code: status });

    test("is true when Ollama answers with a server error", (): void => {
      expect(isModelRunFailure(responseError(500))).toBe(true);
    });

    test("is false for a client error", (): void => {
      expect(isModelRunFailure(responseError(404))).toBe(false);
    });

    test("is false when Ollama cannot be reached", (): void => {
      expect(isModelRunFailure(new TypeError("Failed to fetch"))).toBe(false);
    });
  });

  describe("queryChat", () => {
    const mockQuery = "What is the capital of France?";
    const mockModel = "llama3";
    const mockResponse = { message: { role: "assistant", content: "Paris" } };

    test("queries without a system prompt when none is given", async () => {
      mockedOllama.chat.mockResolvedValue(mockResponse as unknown as OllamaChatResponse);

      const response = await queryChat(mockQuery, mockModel);
      expect(mockedOllama.chat).toHaveBeenCalledTimes(1);
      expect(mockedOllama.chat).toHaveBeenCalledWith({
        model: mockModel,
        think: false,
        stream: false,
        options: { num_batch: NUM_BATCH },
        messages: [
          { role: "user", content: mockQuery },
        ],
      });
      expect(response).toEqual(mockResponse);
    });

    test("includes the system prompt when one is given", async () => {
      mockedOllama.chat.mockResolvedValue(mockResponse as unknown as OllamaChatResponse);
      const systemPrompt = "You are a helpful geography teacher.";

      await queryChat(mockQuery, mockModel, systemPrompt);
      expect(mockedOllama.chat).toHaveBeenCalledWith({
        model: mockModel,
        think: false,
        stream: false,
        options: { num_batch: NUM_BATCH },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: mockQuery },
        ],
      });
    });

    test("ignores an empty system prompt", async () => {
      mockedOllama.chat.mockResolvedValue(mockResponse as unknown as OllamaChatResponse);

      await queryChat(mockQuery, mockModel, "");
      expect(mockedOllama.chat).toHaveBeenCalledWith(
        expect.objectContaining({
          messages: [
            { role: "user", content: mockQuery },
            // System prompt should NOT be here
          ],
        })
      );
    });

    test("uses the shared singleton and builds no client when no signal is given", async () => {
      mockedOllama.chat.mockResolvedValue(mockResponse as unknown as OllamaChatResponse);

      await queryChat(mockQuery, mockModel);

      expect(mockedOllama.chat).toHaveBeenCalledTimes(1);
      expect(mockOllamaClass).not.toHaveBeenCalled();
    });

    test("routes through a client whose fetch carries the abort signal", async () => {
      mockClientChat.mockResolvedValue(mockResponse);
      const controller = new AbortController();
      const fetchSpy = vi.spyOn(globalThis, "fetch")
        .mockResolvedValue(new Response("{}"));

      const response = await queryChat(mockQuery, mockModel, undefined, controller.signal);

      expect(mockOllamaClass).toHaveBeenCalledTimes(1);
      expect(mockedOllama.chat).not.toHaveBeenCalled();
      expect(mockClientChat).toHaveBeenCalledTimes(1);
      expect(mockClientChat).toHaveBeenCalledWith({
        model: mockModel,
        think: false,
        stream: false,
        options: { num_batch: NUM_BATCH },
        messages: [
          { role: "user", content: mockQuery },
        ],
      });
      expect(response).toEqual(mockResponse);

      // ollama-js sends every request through the fetch it was given, so attaching the
      // signal there is what makes the request cancellable.
      const injectedFetch = mockOllamaClass.mock.calls[0][0]?.fetch;
      expect(injectedFetch).toBeTypeOf("function");
      await injectedFetch?.("http://example.test/api/chat", { method: "POST" });
      expect(fetchSpy).toHaveBeenCalledWith(
        "http://example.test/api/chat",
        expect.objectContaining({ method: "POST", signal: controller.signal })
      );

      fetchSpy.mockRestore();
    });

    test("with onLine, streams the reply and passes on each line as it is finished", async () => {
      // A reply whose chunks split a line, as Ollama's do.
      const parts = [
        { message: { role: "assistant", content: "I want" }, done: false },
        { message: { role: "assistant", content: " water.\nI would" }, done: false },
        { message: { role: "assistant", content: " like water." }, done: true }
      ];
      mockedOllama.chat.mockResolvedValue({
        // eslint-disable-next-line @typescript-eslint/require-await
        async *[Symbol.asyncIterator] () {
          for (const part of parts) { yield part; }
        }
      } as unknown as OllamaChatResponse);
      const lines: string[] = [];

      const response = await queryChat(mockQuery, mockModel, undefined, undefined, (line) => lines.push(line));

      expect(mockedOllama.chat).toHaveBeenCalledWith(expect.objectContaining({ stream: true }));
      expect(lines).toEqual(["I want water.", "I would like water."]);
      expect(response.message.content).toBe("I want water.\nI would like water.");
    });

    test("with onLine, rejects a stream that ends before any part", async () => {
      mockedOllama.chat.mockResolvedValue({
        async *[Symbol.asyncIterator] () { /* no parts */ }
      } as unknown as OllamaChatResponse);

      await expect(queryChat(mockQuery, mockModel, undefined, undefined, () => undefined))
        .rejects.toThrow("empty reply");
    });
  });

  describe("readPrompt", () => {
    test("sends the prompt for one token of answer, so Ollama loads the model and reads the prompt", async () => {
      mockedOllama.chat.mockResolvedValue({ done: true } as unknown as OllamaChatResponse);

      await readPrompt("llama3", "Be brief.", "Hello");
      expect(mockedOllama.chat).toHaveBeenCalledTimes(1);
      // The same messages and `think` as `queryChat()`, or Ollama's copy wouldn't match the real request's start. The
      // same batch size as every other request, or Ollama would load the model again.
      expect(mockedOllama.chat).toHaveBeenCalledWith({
        model: "llama3",
        messages: [{ role: "system", content: "Be brief." }, { role: "user", content: "Hello" }],
        think: false,
        stream: false,
        options: { num_batch: NUM_BATCH, num_predict: 1 }
      });
    });
  });

  describe("pullModel", () => {
    // The shape ollama-js streams while a model downloads.
    const progressStream = (parts: unknown[]): AsyncIterable<unknown> => ({
      // eslint-disable-next-line @typescript-eslint/require-await
      async *[Symbol.asyncIterator] () {
        for (const part of parts) { yield part; }
      }
    });

    test("reports every step of the download", async (): Promise<void> => {
      mockedOllama.pull.mockResolvedValue(progressStream([
        { status: "pulling", completed: 0, total: 100 },
        { status: "pulling", completed: 60, total: 100 },
        { status: "success", completed: 100, total: 100 },
      ]) as unknown as OllamaPullResponse);
      const seen: { completed: number, total: number }[] = [];

      await pullModel("gemma4:12b", (progress) => seen.push(progress));

      expect(mockedOllama.pull).toHaveBeenCalledWith({ model: "gemma4:12b", stream: true });
      expect(seen).toEqual([
        { completed: 0, total: 100 },
        { completed: 60, total: 100 },
        { completed: 100, total: 100 },
      ]);
    });

    test("ignores the steps that carry no size", async (): Promise<void> => {
      // The manifest steps arrive before Ollama knows how big the download is.
      mockedOllama.pull.mockResolvedValue(progressStream([
        { status: "pulling manifest" },
        { status: "pulling", completed: 5, total: 0 },
        { status: "pulling", completed: 10, total: 50 },
      ]) as unknown as OllamaPullResponse);
      const seen: { completed: number, total: number }[] = [];

      await pullModel("gemma4:12b", (progress) => seen.push(progress));

      expect(seen).toEqual([{ completed: 10, total: 50 }]);
    });

    test("treats a missing `completed` as nothing downloaded yet", async (): Promise<void> => {
      mockedOllama.pull.mockResolvedValue(progressStream([
        { status: "pulling", total: 80 },
      ]) as unknown as OllamaPullResponse);
      const seen: { completed: number, total: number }[] = [];

      await pullModel("gemma4:12b", (progress) => seen.push(progress));

      expect(seen).toEqual([{ completed: 0, total: 80 }]);
    });

    test("a signal routes the pull through a client of its own", async (): Promise<void> => {
      mockClientPull.mockResolvedValue(progressStream([]));
      const controller = new AbortController();

      await pullModel("gemma4:12b", () => {}, controller.signal);

      expect(mockOllamaClass).toHaveBeenCalledTimes(1);
      expect(mockClientPull).toHaveBeenCalledWith({ model: "gemma4:12b", stream: true });
      // The shared client is left alone, so cancelling one pull cannot disturb anything else.
      expect(mockedOllama.pull).not.toHaveBeenCalled();
    });

    test("a failed pull rejects", async (): Promise<void> => {
      mockedOllama.pull.mockRejectedValue(new Error("Connection refused"));

      await expect(pullModel("gemma4:12b", () => {})).rejects.toThrow("Connection refused");
    });
  });
});
