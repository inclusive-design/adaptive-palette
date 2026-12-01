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
import { isLocalHost, loadModel } from "../../core/OllamaApi";
import { preloadSentenceModel, startModelPreload } from "./ModelPreload";
import type { SymbolEncodingType } from "../../index.d";

vi.mock("../../core/OllamaApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../core/OllamaApi")>();
  return { ...actual, isLocalHost: vi.fn(), loadModel: vi.fn() };
});

const mockedLoadModel = vi.mocked(loadModel);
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
    mockedLoadModel.mockReset();
    mockedLoadModel.mockResolvedValue(undefined);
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
    test("loads the Make Sentence model", (): void => {
      preloadSentenceModel();
      expect(mockedLoadModel).toHaveBeenCalledTimes(1);
      expect(mockedLoadModel).toHaveBeenCalledWith("phony-model:12b");
    });

    test("loads nothing on the public website", (): void => {
      mockedIsLocalHost.mockReturnValue(false);
      preloadSentenceModel();
      expect(mockedLoadModel).not.toHaveBeenCalled();
    });

    test("loads nothing when Make Sentence is off", (): void => {
      setTestConfig({ telegraphicTranslation: undefined });
      preloadSentenceModel();
      expect(mockedLoadModel).not.toHaveBeenCalled();
    });

    test("loads nothing when the model is not installed", (): void => {
      adaptivePaletteGlobals.models = ["other-model:7b"];
      preloadSentenceModel();
      expect(mockedLoadModel).not.toHaveBeenCalled();
    });

    test("logs a failed load instead of rejecting", async (): Promise<void> => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      mockedLoadModel.mockRejectedValue(new Error("not enough memory"));
      preloadSentenceModel();
      await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining("not enough memory")));
      warn.mockRestore();
    });
  });

  describe("startModelPreload", (): void => {
    test("loads the model at once, and again when a message starts", (): void => {
      stop = startModelPreload();
      expect(mockedLoadModel).toHaveBeenCalledTimes(1);
      editMessage({ payloads: [symbol()], caretPosition: 0 });
      expect(mockedLoadModel).toHaveBeenCalledTimes(2);
    });

    test("does not load it again while the message grows", (): void => {
      stop = startModelPreload();
      editMessage({ payloads: [symbol()], caretPosition: 0 });
      editMessage({ payloads: [symbol(), symbol()], caretPosition: 1 });
      expect(mockedLoadModel).toHaveBeenCalledTimes(2);
    });

    test("loads it again when the next message starts", (): void => {
      stop = startModelPreload();
      editMessage({ payloads: [symbol()], caretPosition: 0 });
      editMessage({ payloads: [], caretPosition: -1 });
      editMessage({ payloads: [symbol()], caretPosition: 0 });
      expect(mockedLoadModel).toHaveBeenCalledTimes(3);
    });

    test("stops loading it when stopped", (): void => {
      stop = startModelPreload();
      stop();
      editMessage({ payloads: [symbol()], caretPosition: 0 });
      expect(mockedLoadModel).toHaveBeenCalledTimes(1);
    });
  });
});
