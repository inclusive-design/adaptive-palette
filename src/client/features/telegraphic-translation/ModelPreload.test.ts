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
import { adaptivePaletteGlobals } from "../../state/GlobalData";
import { setTestConfig } from "../../testUtils/TestConfig";
import { editMessage, setEditGuard } from "../../core/MessageEdit";
import { isLocalHost, readPrompt } from "../../core/OllamaApi";
import { preloadSentenceModel, startModelPreload } from "./ModelPreload";
import type { SymbolEncodingType } from "../../index.d";

vi.mock("../../core/OllamaApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../core/OllamaApi")>();
  return { ...actual, isLocalHost: vi.fn(), readPrompt: vi.fn() };
});

const mockedReadPrompt = vi.mocked(readPrompt);
const mockedIsLocalHost = vi.mocked(isLocalHost);

const SENTENCE_CONFIG = {
  model: "phony-model:12b",
  numSentences: 2,
  systemPrompt: "Give {{numSentences}} sentences.",
  userPrompt: "Telegraphic message: {{telegraphicMessage}}",
  showBlissSentence: true
};

/**
 * A new symbol each call: `editMessage()` freezes what it publishes.
 * @returns {SymbolEncodingType}
 */
const symbol = (): SymbolEncodingType => ({ label: "hungry", composition: [124], modifierInfo: [] });

describe("ModelPreload", (): void => {
  let stop = (): void => undefined;

  beforeEach((): void => {
    mockedReadPrompt.mockReset();
    mockedReadPrompt.mockResolvedValue(undefined);
    mockedIsLocalHost.mockReturnValue(true);
    adaptivePaletteGlobals.models = ["phony-model:12b"];
    setTestConfig({ telegraphicTranslation: SENTENCE_CONFIG });
    setEditGuard(null);
    editMessage({ payloads: [], caretPosition: -1 });
  });

  afterEach((): void => {
    stop();
    stop = (): void => undefined;
    editMessage({ payloads: [], caretPosition: -1 });
  });

  describe("preloadSentenceModel", (): void => {
    test("loads the Make Sentence model and has it read the prompt, with an empty message", (): void => {
      preloadSentenceModel();
      expect(mockedReadPrompt).toHaveBeenCalledTimes(1);
      expect(mockedReadPrompt).toHaveBeenCalledWith("phony-model:12b", "Give 2 sentences.", "");
    });

    test("reads nothing on the public website", (): void => {
      mockedIsLocalHost.mockReturnValue(false);
      preloadSentenceModel();
      expect(mockedReadPrompt).not.toHaveBeenCalled();
    });

    test("reads nothing when Make Sentence is off", (): void => {
      setTestConfig({ telegraphicTranslation: undefined });
      preloadSentenceModel();
      expect(mockedReadPrompt).not.toHaveBeenCalled();
    });

    test("reads nothing when the model is not installed", (): void => {
      adaptivePaletteGlobals.models = ["other-model:7b"];
      preloadSentenceModel();
      expect(mockedReadPrompt).not.toHaveBeenCalled();
    });

    test("logs a failed load instead of rejecting", async (): Promise<void> => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      mockedReadPrompt.mockRejectedValue(new Error("not enough memory"));
      preloadSentenceModel();
      await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining("not enough memory")));
      warn.mockRestore();
    });
  });

  describe("startModelPreload", (): void => {
    test("reads the prompt at once, and again when a message starts", (): void => {
      stop = startModelPreload();
      expect(mockedReadPrompt).toHaveBeenCalledTimes(1);
      editMessage({ payloads: [symbol()], caretPosition: 0 });
      expect(mockedReadPrompt).toHaveBeenCalledTimes(2);
    });

    test("does not read it again while the message grows", (): void => {
      stop = startModelPreload();
      editMessage({ payloads: [symbol()], caretPosition: 0 });
      editMessage({ payloads: [symbol(), symbol()], caretPosition: 1 });
      expect(mockedReadPrompt).toHaveBeenCalledTimes(2);
    });

    test("reads it again when the next message starts", (): void => {
      stop = startModelPreload();
      editMessage({ payloads: [symbol()], caretPosition: 0 });
      editMessage({ payloads: [], caretPosition: -1 });
      editMessage({ payloads: [symbol()], caretPosition: 0 });
      expect(mockedReadPrompt).toHaveBeenCalledTimes(3);
    });

    test("stops reading it when stopped", (): void => {
      stop = startModelPreload();
      stop();
      editMessage({ payloads: [symbol()], caretPosition: 0 });
      expect(mockedReadPrompt).toHaveBeenCalledTimes(1);
    });
  });
});
