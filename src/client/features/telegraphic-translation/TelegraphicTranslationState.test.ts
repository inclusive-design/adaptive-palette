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
import { waitFor } from "@testing-library/preact";
import { effect } from "@preact/signals";

import { adaptivePaletteGlobals, changeEncodingContents } from "../../state/GlobalData";
import { setTestConfig } from "../../testUtils/TestConfig";
import { editMessage, setEditGuard } from "../../core/MessageEdit";
import {
  abortActiveSentenceRequest, cancelDiscardEdit, clearMessageAndChoices, confirmDiscardEdit,
  currentTelegraphicMessage, discardEditPromptSignal, guardEdit, IDLE_SENTENCE_STATE,
  makeSentences, sentenceCompletionsSignal, closeSentences, sentencePaletteSignal, typedSentenceSignal,
  hideSentences, sentenceLayerOpen, canReopenSentences, reopenSentences
} from "./TelegraphicTranslationState";
import { readMessageLog, saveMessageRecord, saveTranslation } from "../../core/MessageLog";
import { queryChat } from "../../core/OllamaApi";
import { mockedSpeak } from "../../testUtils/SpeechUtilsMock";
import {
  selectedAttributesSignal, clearAttributes
} from "../message-attributes/MessageAttributesState";
import { resetMessageLog } from "../../testUtils/MessageLogTestUtils";
import { en } from "../../i18n/en";
import { languageSignal } from "../../i18n/I18n";

vi.mock("../../core/OllamaApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../core/OllamaApi")>();
  return { ...actual, queryChat: vi.fn() };
});

vi.mock("../../utils/SpeechUtils");

const mockedQueryChat = vi.mocked(queryChat);

describe("telegraphicTranslationState", (): void => {

  const INPUT_CONTENTS = {
    payloads: [
      { label: "me", composition: [124], modifierInfo: [] },
      { label: "hungry", composition: [125], modifierInfo: [] }
    ],
    caretPosition: 2
  };

  const EDITED_CONTENTS = {
    payloads: [{ label: "later", composition: [126], modifierInfo: [] }],
    caretPosition: 1
  };

  const setConfig = (numSentences: number): void => {
    setTestConfig({
      telegraphicTranslation: {
        model: "phony-model:12b",
        numSentences,
        systemPrompt: "Give {{numSentences}} sentences.",
        userPrompt: "Telegraphic message: {{telegraphicMessage}}",
        showBlissSentence: true
      }
    });
  };

  // Mirrors what the button does: translate whatever is in the input area right now.
  const requestForCurrentMessage = (): Promise<void> => makeSentences(currentTelegraphicMessage());

  // Every edit to the input message when a request is in flight asks the user to confirm the
  // discard. The question is published to `discardEditPromptSignal` and waits for an answer,
  // so the dialog the user sees is stood in for here: each question is recorded and answered
  // at once, letting the tests focus on the outcome. `answerDiscard` is what the user taps.
  let prompts: string[];
  let answerDiscard: boolean;
  let stopAnswering: () => void;

  beforeEach(async (): Promise<void> => {
    setEditGuard(guardEdit);
    prompts = [];
    answerDiscard = true;
    stopAnswering = effect((): void => {
      const prompt = discardEditPromptSignal.value;
      if (prompt === null) {
        return;
      }
      prompts.push(prompt);
      if (answerDiscard) {
        confirmDiscardEdit();
      } else {
        cancelDiscardEdit();
      }
    });
    mockedQueryChat.mockReset();
    await resetMessageLog();
    adaptivePaletteGlobals.models = ["phony-model:12b"];
    setConfig(3);
    editMessage({ payloads: [], caretPosition: -1 });
    sentenceCompletionsSignal.value = IDLE_SENTENCE_STATE;
  });

  afterEach(async (): Promise<void> => {
    stopAnswering();
    discardEditPromptSignal.value = null;
    sentenceCompletionsSignal.value = IDLE_SENTENCE_STATE;
    await resetMessageLog();
    setEditGuard(null);
    clearAttributes();
    sentencePaletteSignal.value = null;
    typedSentenceSignal.value = "";
    adaptivePaletteGlobals.navigationStack.flushReset(null);
  });

  /**
   * Have the model write `first`, wait until `finish()` is called, then write `rest`. Returns
   * `finish`.
   * @param {string[]} first - The lines written before the pause.
   * @param {string[]} rest - The lines written after it.
   * @returns {Function}
   */
  const replyInTwoParts = (first: string[], rest: string[]): (() => void) => {
    let finish!: () => void;
    const paused = new Promise<void>((resolve) => { finish = resolve; });
    mockedQueryChat.mockImplementation(async (query, model, system, signal, onLine) => {
      first.forEach((line) => onLine?.(line));
      await paused;
      rest.forEach((line) => onLine?.(line));
      return { message: { content: [...first, ...rest].join("\n") } } as unknown as Awaited<ReturnType<typeof queryChat>>;
    });
    return finish;
  };

  describe("sentences shown as they are written", (): void => {
    test("a sentence shows as soon as its line is written, and the rest follow below it", async (): Promise<void> => {
      editMessage(INPUT_CONTENTS);
      const finish = replyInTwoParts(["I am hungry."], ["Are you hungry?", "I want to eat."]);

      const making = requestForCurrentMessage();
      await vi.waitFor(() => expect(sentenceCompletionsSignal.value.sentences).toEqual(["I am hungry."]));
      expect(sentenceCompletionsSignal.value.status).toBe("working");

      finish();
      await making;
      expect(sentenceCompletionsSignal.value.status).toBe("ready");
      expect(sentenceCompletionsSignal.value.sentences)
        .toEqual(["I am hungry.", "Are you hungry?", "I want to eat."]);
    });

    test("a sentence's words line adds its words when it arrives", async (): Promise<void> => {
      editMessage(INPUT_CONTENTS);
      const finish = replyInTwoParts(["Jag är hungrig."], ["> Jag=jag | är=vara | hungrig=hungrig | ."]);

      const making = requestForCurrentMessage();
      await vi.waitFor(() => expect(sentenceCompletionsSignal.value.sentences).toEqual(["Jag är hungrig."]));
      expect(sentenceCompletionsSignal.value.words?.has("Jag är hungrig.")).toBe(false);

      finish();
      await making;
      expect(sentenceCompletionsSignal.value.words?.get("Jag är hungrig.")?.map((span) => span.key))
        .toEqual(["jag", "vara", "hungrig", "."]);
    });

    test("sentences written after the message changed are not shown", async (): Promise<void> => {
      editMessage(INPUT_CONTENTS);
      const finish = replyInTwoParts(["I am hungry."], ["Are you hungry?"]);

      const making = requestForCurrentMessage();
      await vi.waitFor(() => expect(sentenceCompletionsSignal.value.sentences).toHaveLength(1));
      // The test's dialog stand-in confirms the discard.
      editMessage(EDITED_CONTENTS);
      finish();
      await making;
      expect(sentenceCompletionsSignal.value).toEqual(IDLE_SENTENCE_STATE);
    });

    test("a failure keeps the sentences already shown", async (): Promise<void> => {
      editMessage(INPUT_CONTENTS);
      mockedQueryChat.mockImplementation(async (query, model, system, signal, onLine) => {
        onLine?.("I am hungry.");
        await Promise.resolve();
        throw new Error("Ollama went away");
      });
      vi.spyOn(console, "error").mockImplementation(() => undefined);

      await requestForCurrentMessage();
      expect(sentenceCompletionsSignal.value.status).toBe("error");
      expect(sentenceCompletionsSignal.value.sentences).toEqual(["I am hungry."]);
    });
  });

  test("currentTelegraphicMessage joins the symbol labels with spaces", (): void => {
    editMessage(INPUT_CONTENTS);
    expect(currentTelegraphicMessage()).toBe("me hungry");
  });

  test("currentTelegraphicMessage skips symbols with a blank label", (): void => {
    editMessage({
      payloads: [
        { label: "me", composition: [124], modifierInfo: [] },
        { label: "", composition: [125], modifierInfo: [] },
        { label: "  ", composition: [126], modifierInfo: [] },
        { label: "hungry", composition: [127], modifierInfo: [] }
      ],
      caretPosition: 4
    });
    expect(currentTelegraphicMessage()).toBe("me hungry");
  });

  test("clearMessageAndChoices empties the input area and the sentences", (): void => {
    editMessage(INPUT_CONTENTS);
    sentenceCompletionsSignal.value = {
      status: "ready", sentences: ["I am hungry."], recalledSentence: null,
      model: "phony-model:12b", telegraphicMessage: "me hungry"
    };

    clearMessageAndChoices();

    expect(changeEncodingContents.value).toEqual({ payloads: [], caretPosition: -1 });
    expect(sentenceCompletionsSignal.value).toEqual(IDLE_SENTENCE_STATE);
    expect(prompts).toEqual([]);
  });

  test("clearing the message also clears the attributes set on it", (): void => {
    selectedAttributesSignal.value = [
      { category: "Priority", label: "urgent", composition: 4310 }
    ];
    changeEncodingContents.value = {
      payloads: [{ label: "hungry", composition: [124], modifierInfo: [] }],
      caretPosition: 0
    };

    clearMessageAndChoices();

    expect(changeEncodingContents.value.payloads).toEqual([]);
    expect(selectedAttributesSignal.value).toEqual([]);
  });

  test("clearing the message also clears the typed sentence", (): void => {
    typedSentenceSignal.value = "I want lunch.";
    clearMessageAndChoices();
    expect(typedSentenceSignal.value).toBe("");
  });

  test("Change anyway clears the typed sentence", (): void => {
    typedSentenceSignal.value = "I want lunch.";
    discardEditPromptSignal.value = en.discardWorking;
    confirmDiscardEdit();
    expect(typedSentenceSignal.value).toBe("");
  });

  test("an empty message does not query", async (): Promise<void> => {
    await requestForCurrentMessage();

    expect(mockedQueryChat).not.toHaveBeenCalled();
    expect(sentenceCompletionsSignal.value).toEqual(IDLE_SENTENCE_STATE);
  });

  test("a whitespace-only message does not query", async (): Promise<void> => {
    editMessage({
      payloads: [{ label: " ", composition: [124], modifierInfo: [] }],
      caretPosition: 1
    });

    await requestForCurrentMessage();

    expect(mockedQueryChat).not.toHaveBeenCalled();
    expect(sentenceCompletionsSignal.value).toEqual(IDLE_SENTENCE_STATE);
  });

  test("a request queries with the joined labels and publishes the sentences", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockResolvedValue({
      message: { content: "1. I am hungry.\n2. I want food." }
    } as never);

    await requestForCurrentMessage();

    expect(sentenceCompletionsSignal.value).toEqual({
      status: "ready",
      sentences: ["I am hungry.", "I want food."],
      recalledSentence: null,
      model: "phony-model:12b",
      telegraphicMessage: "me hungry",
      language: "en",
      words: new Map()
    });
    expect(mockedQueryChat).toHaveBeenCalledWith(
      "Telegraphic message: me hungry", "phony-model:12b", "Give 3 sentences.",
      expect.any(AbortSignal), expect.any(Function)
    );
  });

  test("a ready state carries the sentences' language and their words", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockResolvedValue({
      message: { content: "1. Jag är hungrig.\n> Jag=jag | är=vara | hungrig=hungrig | ." }
    } as never);

    await requestForCurrentMessage();

    const state = sentenceCompletionsSignal.value;
    expect(state.status).toBe("ready");
    expect(state.language).toBe(languageSignal.value);
    expect(state.words?.get("Jag är hungrig.")).toBeDefined();
  });

  test("a failed query publishes the error state", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockRejectedValue(new Error("connection refused"));
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await requestForCurrentMessage();

    expect(sentenceCompletionsSignal.value.status).toBe("error");
    consoleErrorSpy.mockRestore();
  });

  test("a model Ollama cannot run is named in the error state", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockRejectedValue(
      Object.assign(new Error("model failed"), { name: "ResponseError", status_code: 500 })
    );
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await requestForCurrentMessage();

    expect(sentenceCompletionsSignal.value.status).toBe("error");
    expect(sentenceCompletionsSignal.value.errorKey).toBe("sentenceModelFailed");
    consoleErrorSpy.mockRestore();
  });

  test("a connection failure keeps the general error", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockRejectedValue(new TypeError("Failed to fetch"));
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await requestForCurrentMessage();

    expect(sentenceCompletionsSignal.value.status).toBe("error");
    expect(sentenceCompletionsSignal.value.errorKey).toBeUndefined();
    consoleErrorSpy.mockRestore();
  });

  test("editing the message clears the error state without asking", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockRejectedValue(new Error("connection refused"));
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await requestForCurrentMessage();
    expect(sentenceCompletionsSignal.value.status).toBe("error");

    editMessage({
      payloads: [{ label: "me", composition: [124], modifierInfo: [] }],
      caretPosition: 1
    });

    expect(sentenceCompletionsSignal.value).toEqual(IDLE_SENTENCE_STATE);
    expect(prompts).toEqual([]);
    consoleErrorSpy.mockRestore();
  });

  test("with numSentences 1 the sentence waits to be picked, like any other count", async (): Promise<void> => {
    setConfig(1);
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockResolvedValue({ message: { content: "1. I am hungry." } } as never);

    await requestForCurrentMessage();

    expect(sentenceCompletionsSignal.value).toMatchObject({
      status: "ready", sentences: ["I am hungry."]
    });
    expect(mockedSpeak).not.toHaveBeenCalled();
    expect(readMessageLog()).toEqual([]);
  });

  test("with numSentences above 1 nothing is logged until the user picks", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockResolvedValue({
      message: { content: "1. I am hungry.\n2. I want food." }
    } as never);

    await requestForCurrentMessage();

    expect(sentenceCompletionsSignal.value.status).toBe("ready");
    expect(readMessageLog()).toEqual([]);
  });

  test("a second request while one is in flight does not start another", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    let resolveQuery: (value: unknown) => void = () => undefined;
    mockedQueryChat.mockReturnValue(new Promise((resolve) => {
      resolveQuery = resolve;
    }) as never);

    const firstRequest = requestForCurrentMessage();
    await waitFor(() => {
      expect(sentenceCompletionsSignal.value.status).toBe("working");
    });
    await requestForCurrentMessage();

    expect(mockedQueryChat).toHaveBeenCalledTimes(1);

    resolveQuery({ message: { content: "1. I am hungry." } });
    await firstRequest;
    expect(sentenceCompletionsSignal.value.status).toBe("ready");
  });

  test("editing the message while a request is in flight returns to idle", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    let resolveQuery: (value: unknown) => void = () => undefined;
    mockedQueryChat.mockReturnValue(new Promise((resolve) => {
      resolveQuery = resolve;
    }) as never);

    const request = requestForCurrentMessage();
    await waitFor(() => {
      expect(sentenceCompletionsSignal.value.status).toBe("working");
    });

    // The user swaps a symbol while the model is still thinking. The state must clear now,
    // not when the abandoned query eventually settles: the button reads this signal to decide
    // whether it is available, and a stale `working` leaves it unavailable with nothing on
    // screen explaining itself.
    editMessage(EDITED_CONTENTS);

    expect(sentenceCompletionsSignal.value.status).toBe("idle");

    resolveQuery({ message: { content: "1. I am hungry." } });
    await request;
  });

  test("a reply for a message the user has since changed is discarded", async (): Promise<void> => {
    setConfig(1);
    editMessage(INPUT_CONTENTS);
    let resolveQuery: (value: unknown) => void = () => undefined;
    mockedQueryChat.mockReturnValue(new Promise((resolve) => {
      resolveQuery = resolve;
    }) as never);

    const request = requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(1);
    });

    // The user edits the message while the model is thinking. The sentences coming back
    // are for a message that is no longer on screen: they must not be shown, spoken, or
    // logged.
    editMessage(EDITED_CONTENTS);
    expect(sentenceCompletionsSignal.value.status).toBe("idle");

    resolveQuery({ message: { content: "1. I am hungry." } });
    await request;

    expect(sentenceCompletionsSignal.value.status).toBe("idle");
    expect(mockedSpeak).not.toHaveBeenCalled();
    expect(readMessageLog()).toEqual([]);
  });

  test("a reply arriving after a newer request started does not hijack it", async (): Promise<void> => {
    setConfig(1);
    editMessage(INPUT_CONTENTS);
    const resolvers: ((value: unknown) => void)[] = [];
    mockedQueryChat.mockImplementation(
      () => new Promise((resolve) => {
        resolvers.push(resolve);
      }) as never
    );

    const firstRequest = requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(1);
    });

    // Editing abandons request 1 and returns to idle, which is what makes a second
    // overlapping request reachable at all.
    editMessage(EDITED_CONTENTS);
    expect(sentenceCompletionsSignal.value.status).toBe("idle");

    const secondRequest = requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(2);
    });

    // Request 1 finally answers. Its message is long gone, and the status is `working` again
    // for request 2, so a status-only guard would let it through and speak it.
    resolvers[0]({ message: { content: "1. I am hungry." } });
    await firstRequest;

    expect(sentenceCompletionsSignal.value.status).toBe("working");
    expect(mockedSpeak).not.toHaveBeenCalled();
    expect(readMessageLog()).toEqual([]);

    resolvers[1]({ message: { content: "1. Later." } });
    await secondRequest;
  });

  test("choices for a message are discarded when that message is edited", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockResolvedValue({
      message: { content: "1. I am hungry.\n2. I want food." }
    } as never);

    await requestForCurrentMessage();
    expect(sentenceCompletionsSignal.value.status).toBe("ready");

    // Deleting a single symbol, as `CommandDelLastEncoding` does, leaves a different
    // message behind; sentences made from the old one are still tappable until dropped.
    editMessage({
      payloads: [INPUT_CONTENTS.payloads[0]],
      caretPosition: 0
    });

    expect(sentenceCompletionsSignal.value.status).toBe("idle");
  });

  test("an edit on another palette closes the sentences without asking", async (): Promise<void> => {
    adaptivePaletteGlobals.navigationStack.flushReset({ name: "food", cells: {} });
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockResolvedValue({
      message: { content: "1. I am hungry.\n2. I want food." }
    } as never);
    await requestForCurrentMessage();

    adaptivePaletteGlobals.navigationStack.currentPalette = { name: "indicators", cells: {} };
    editMessage(EDITED_CONTENTS);

    expect(prompts).toEqual([]);
    expect(sentenceCompletionsSignal.value.status).toBe("idle");
    expect(changeEncodingContents.value).toEqual(EDITED_CONTENTS);
  });

  test("a model writing more sentences than asked for is cut to numSentences", async (): Promise<void> => {
    setConfig(2);
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockResolvedValue({
      message: { content: "1. I am hungry.\n2. I want food.\n3. Can I eat now?" }
    } as never);

    await requestForCurrentMessage();

    expect(sentenceCompletionsSignal.value.sentences).toEqual(["I am hungry.", "I want food."]);
  });

  test("editing the message aborts the request it was made for", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    // A query that never settles: the abort has to be what ends it.
    mockedQueryChat.mockReturnValue(new Promise(() => undefined) as never);

    void requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(1);
    });

    const signal = mockedQueryChat.mock.calls[0][3] as AbortSignal;
    expect(signal.aborted).toBe(false);

    editMessage(EDITED_CONTENTS);

    expect(signal.aborted).toBe(true);
  });

  test("an aborted request is not reported as an error", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    let rejectQuery: (reason: unknown) => void = () => undefined;
    mockedQueryChat.mockReturnValue(new Promise((resolve, reject) => {
      rejectQuery = reject;
    }) as never);
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const request = requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(1);
    });

    editMessage(EDITED_CONTENTS);
    // The aborted fetch rejects. Editing the message is normal use, not a failure, so it
    // must not reach the console or the error state.
    rejectQuery(new DOMException("The operation was aborted.", "AbortError"));
    await request;

    expect(sentenceCompletionsSignal.value.status).toBe("idle");
    expect(consoleErrorSpy).not.toHaveBeenCalledWith(
      expect.stringContaining("Could not make sentences")
    );
    consoleErrorSpy.mockRestore();
  });

  test("a request settling after a newer one started leaves the newer one abortable", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    const resolvers: ((value: unknown) => void)[] = [];
    mockedQueryChat.mockImplementation(
      () => new Promise((resolve) => {
        resolvers.push(resolve);
      }) as never
    );

    const firstRequest = requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(1);
    });

    editMessage(EDITED_CONTENTS);
    expect(sentenceCompletionsSignal.value.status).toBe("idle");

    void requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(2);
    });

    // Request 1 settles late. Its cleanup must not unregister request 2's controller.
    resolvers[0]({ message: { content: "1. I am hungry." } });
    await firstRequest;

    const secondSignal = mockedQueryChat.mock.calls[1][3] as AbortSignal;
    editMessage({ payloads: [], caretPosition: -1 });
    expect(secondSignal.aborted).toBe(true);
  });

  test("editing during a request asks before discarding it", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockReturnValue(new Promise(() => undefined) as never);

    void requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(1);
    });

    editMessage(EDITED_CONTENTS);

    expect(prompts).toEqual([en.discardWorking]);
  });

  // The label watcher in `SymbolLabelUtils` writes when a model's label arrives. That write is
  // the only one that can reach the gate while the dialog is up: clicks cannot, because the page
  // is inert behind it.
  test("a write arriving while the question is up is dropped", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockReturnValue(new Promise(() => undefined) as never);

    void requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(1);
    });

    // The stand-in that answers every question at once has to stand down: this one stays open
    // across the write below.
    stopAnswering();
    editMessage(EDITED_CONTENTS);
    expect(discardEditPromptSignal.value).toBe(en.discardWorking);

    // The resolved label, built from the message as it stood before the held edit.
    editMessage({
      payloads: [
        { label: "me", composition: [124], modifierInfo: [] },
        { label: "hungrier", composition: [125], modifierInfo: [] }
      ],
      caretPosition: 2
    });

    // Dropped, not published, and it did not take the held edit's place.
    expect(changeEncodingContents.value).toEqual(INPUT_CONTENTS);
    confirmDiscardEdit();
    expect(changeEncodingContents.value).toEqual(EDITED_CONTENTS);
  });

  test("refusing an in-flight edit leaves the message unchanged", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockReturnValue(new Promise(() => undefined) as never);

    void requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(1);
    });
    const signal = mockedQueryChat.mock.calls[0][3] as AbortSignal;

    // The user changes the message, is told it would stop the sentence being made, and
    // decides against it. The symbols and the caret go back where they were, and the model
    // keeps working on the message that is once again on screen.
    answerDiscard = false;
    editMessage(EDITED_CONTENTS);

    expect(changeEncodingContents.value).toEqual(INPUT_CONTENTS);
    expect(signal.aborted).toBe(false);
    expect(sentenceCompletionsSignal.value.status).toBe("working");
  });

  // The dialog no longer blocks the page the way `window.confirm` did, so a single-sentence
  // request can finish while the question is still up. Nothing is spoken or logged for it
  // either way: the sentence waits to be picked, exactly as it does with no question up.
  test("a single sentence arriving while the question is up is not spoken", async (): Promise<void> => {
    setConfig(1);
    let settle: (reply: unknown) => void = () => undefined;
    mockedQueryChat.mockReturnValue(new Promise((resolve) => {
      settle = resolve;
    }) as never);
    editMessage(INPUT_CONTENTS);
    void requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(1);
    });

    // The stand-in that answers every question at once has to stand down: this one stays
    // open across the reply.
    stopAnswering();
    editMessage(EDITED_CONTENTS);
    expect(discardEditPromptSignal.value).toBe(en.discardWorking);

    settle({ message: { content: "1. I am hungry." } });
    await waitFor(() => {
      expect(sentenceCompletionsSignal.value.status).toBe("ready");
    });
    expect(mockedSpeak).not.toHaveBeenCalled();
    expect(readMessageLog()).toEqual([]);

    // Keeping the sentences leaves them on screen, still unspoken.
    cancelDiscardEdit();
    expect(mockedSpeak).not.toHaveBeenCalled();
    expect(readMessageLog()).toEqual([]);

    // Editing again asks about the sentences now on screen; changing anyway applies the edit.
    editMessage(EDITED_CONTENTS);
    expect(discardEditPromptSignal.value).toBe(en.discardReady);
    confirmDiscardEdit();

    expect(mockedSpeak).not.toHaveBeenCalled();
    expect(readMessageLog()).toEqual([]);
    expect(changeEncodingContents.value).toEqual(EDITED_CONTENTS);
  });

  test("refusing to discard the sentences on screen leaves the message unchanged", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockResolvedValue({
      message: { content: "1. I am hungry.\n2. I want food." }
    } as never);

    await requestForCurrentMessage();
    expect(sentenceCompletionsSignal.value.status).toBe("ready");

    answerDiscard = false;
    editMessage(EDITED_CONTENTS);

    expect(prompts).toEqual([en.discardReady]);
    expect(changeEncodingContents.value).toEqual(INPUT_CONTENTS);
    expect(sentenceCompletionsSignal.value).toMatchObject({
      status: "ready",
      sentences: ["I am hungry.", "I want food."]
    });
  });

  test("a second refused edit still leaves the message unchanged", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockReturnValue(new Promise(() => undefined) as never);

    void requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(1);
    });

    // The refused edit was never published, so the message being worked on is still the one
    // on screen and the next refusal has nothing to restore either.
    answerDiscard = false;
    editMessage(EDITED_CONTENTS);
    editMessage({ payloads: [], caretPosition: -1 });

    expect(changeEncodingContents.value).toEqual(INPUT_CONTENTS);
  });

  test("moving the caret does not ask, since the message is unchanged", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockReturnValue(new Promise(() => undefined) as never);

    void requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(1);
    });

    editMessage({ payloads: INPUT_CONTENTS.payloads, caretPosition: 0 });

    expect(prompts).toEqual([]);
    expect(sentenceCompletionsSignal.value.status).toBe("working");
  });

  test("editing with nothing being made does not ask", (): void => {
    editMessage(INPUT_CONTENTS);
    editMessage(EDITED_CONTENTS);

    expect(prompts).toEqual([]);
    expect(changeEncodingContents.value).toEqual(EDITED_CONTENTS);
  });

  test("aborting a query in flight stops it and leaves what is on screen", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockReturnValue(new Promise(() => undefined) as never);

    void requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(1);
    });
    const signal = mockedQueryChat.mock.calls[0][3] as AbortSignal;

    abortActiveSentenceRequest();

    expect(signal.aborted).toBe(true);
    // The progress line must stop claiming a query is running, but the message the user
    // just spoke about stays on screen.
    expect(sentenceCompletionsSignal.value).toMatchObject({
      status: "ready", telegraphicMessage: "me hungry"
    });
  });

  test("editing after an abandoned request with nothing on screen does not ask", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockReturnValue(new Promise(() => undefined) as never);

    void requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(1);
    });
    // Speaking typed text drops `working` to `ready` with no sentences: there is nothing on
    // screen for an edit to discard.
    abortActiveSentenceRequest();

    editMessage(EDITED_CONTENTS);

    expect(prompts).toEqual([]);
    expect(changeEncodingContents.value).toEqual(EDITED_CONTENTS);
    expect(sentenceCompletionsSignal.value).toEqual(IDLE_SENTENCE_STATE);
  });

  test("no model to ask shows the error line", async (): Promise<void> => {
    adaptivePaletteGlobals.models = [];
    editMessage(INPUT_CONTENTS);

    await requestForCurrentMessage();

    expect(mockedQueryChat).not.toHaveBeenCalled();
    expect(sentenceCompletionsSignal.value).toEqual({
      status: "error", sentences: [], recalledSentence: null, model: "", telegraphicMessage: "me hungry"
    });
  });

  test("aborting with nothing in flight does nothing", (): void => {
    abortActiveSentenceRequest();
    expect(sentenceCompletionsSignal.value).toEqual(IDLE_SENTENCE_STATE);
  });

  // A message the user has said and had translated before.
  const recordPastTranslation = (sentence: string): void => {
    saveMessageRecord(INPUT_CONTENTS.payloads);
    saveTranslation("me hungry", {
      model: "old-model:12b",
      candidates: [sentence],
      sentence,
      source: "chosen"
    });
  };

  test("with numSentences 1 a recalled sentence is shown without any query", async (): Promise<void> => {
    setConfig(1);
    recordPastTranslation("I am hungry.");
    const loggedBefore = readMessageLog();
    editMessage(INPUT_CONTENTS);

    await requestForCurrentMessage();

    expect(mockedQueryChat).not.toHaveBeenCalled();
    expect(mockedSpeak).not.toHaveBeenCalled();
    expect(sentenceCompletionsSignal.value).toEqual({
      status: "ready",
      sentences: ["I am hungry."],
      recalledSentence: "I am hungry.",
      model: "old-model:12b",
      telegraphicMessage: "me hungry",
      language: "en"
    });
    // Recall reads the log; it writes nothing until the user picks the sentence.
    expect(readMessageLog()).toEqual(loggedBefore);
  });

  test("with an attribute set the recalled sentence is not the whole answer", async (): Promise<void> => {
    setConfig(1);
    recordPastTranslation("I am hungry.");
    editMessage(INPUT_CONTENTS);
    selectedAttributesSignal.value = [
      { category: "Priority", label: "urgent", composition: 4310 }
    ];
    mockedQueryChat.mockResolvedValue({
      message: { content: "1. I need food now!" }
    } as never);

    await requestForCurrentMessage();

    // The recalled sentence was made without the attribute, so the model is asked again.
    expect(mockedQueryChat).toHaveBeenCalled();
    expect(sentenceCompletionsSignal.value.sentences).toEqual(["I am hungry."]);
    expect(sentenceCompletionsSignal.value.model).toBe("phony-model:12b");
  });

  test("the recalled sentence is named in the state", async (): Promise<void> => {
    recordPastTranslation("I am hungry.");
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockResolvedValue({
      message: { content: "1. I am hungry.\n2. I want food.\n3. Can I eat now?" }
    } as never);

    await requestForCurrentMessage();

    expect(sentenceCompletionsSignal.value.recalledSentence).toBe("I am hungry.");
  });

  test("nothing is named when there was nothing to recall", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockResolvedValue({
      message: { content: "1. I am hungry.\n2. I want food.\n3. Can I eat now?" }
    } as never);

    await requestForCurrentMessage();

    expect(sentenceCompletionsSignal.value.recalledSentence).toBeNull();
  });

  // With one sentence asked for, the recalled sentence is the whole answer and no model is
  // queried, so it must still be named or it would be taken for the model's.
  test("a recall-only answer names its sentence", async (): Promise<void> => {
    setConfig(1);
    recordPastTranslation("I am hungry.");
    editMessage(INPUT_CONTENTS);

    await requestForCurrentMessage();

    expect(mockedQueryChat).not.toHaveBeenCalled();
    expect(sentenceCompletionsSignal.value.recalledSentence).toBe("I am hungry.");
  });

  test("a recalled sentence shows while the rest are still being made", async (): Promise<void> => {
    recordPastTranslation("I am hungry.");
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockReturnValue(new Promise(() => undefined) as never);

    void requestForCurrentMessage();

    await waitFor(() => {
      expect(sentenceCompletionsSignal.value).toMatchObject({
        status: "working",
        sentences: ["I am hungry."],
        model: "phony-model:12b",
        telegraphicMessage: "me hungry"
      });
    });
    // Nothing is spoken or recorded: with more than one sentence asked for, the user picks.
    expect(mockedSpeak).not.toHaveBeenCalled();
  });

  test("the rest are appended below the recalled sentence, dropping a duplicate", async (): Promise<void> => {
    recordPastTranslation("I am hungry.");
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockResolvedValue({
      message: { content: "1. I am hungry.\n2. I want food.\n3. Can I eat now?" }
    } as never);

    await requestForCurrentMessage();

    expect(sentenceCompletionsSignal.value).toEqual({
      status: "ready",
      sentences: ["I am hungry.", "I want food.", "Can I eat now?"],
      recalledSentence: "I am hungry.",
      model: "phony-model:12b",
      telegraphicMessage: "me hungry",
      language: "en",
      words: new Map()
    });
  });

  test("the total never exceeds numSentences", async (): Promise<void> => {
    recordPastTranslation("I am hungry.");
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockResolvedValue({
      message: { content: "1. I want food.\n2. Can I eat now?\n3. Feed me please." }
    } as never);

    await requestForCurrentMessage();

    expect(sentenceCompletionsSignal.value).toMatchObject({
      sentences: ["I am hungry.", "I want food.", "Can I eat now?"]
    });
  });

  test("a failed fill keeps the recalled sentence on screen", async (): Promise<void> => {
    recordPastTranslation("I am hungry.");
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockRejectedValue(new Error("connection refused"));
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await requestForCurrentMessage();

    expect(sentenceCompletionsSignal.value).toMatchObject({
      status: "error",
      sentences: ["I am hungry."],
      telegraphicMessage: "me hungry"
    });
    consoleErrorSpy.mockRestore();
  });

  test("editing after a failed fill asks before discarding the recalled sentence", async (): Promise<void> => {
    recordPastTranslation("I am hungry.");
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockRejectedValue(new Error("connection refused"));
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await requestForCurrentMessage();
    expect(sentenceCompletionsSignal.value.status).toBe("error");

    // A sentence the user can still see and tap must not vanish silently.
    answerDiscard = false;
    editMessage(EDITED_CONTENTS);

    expect(prompts).toEqual([en.discardReady]);
    expect(changeEncodingContents.value).toEqual(INPUT_CONTENTS);
    expect(sentenceCompletionsSignal.value).toMatchObject({
      status: "error", sentences: ["I am hungry."]
    });
    consoleErrorSpy.mockRestore();
  });

  test("moving the caret after a failed fill does not discard the recalled sentence", async (): Promise<void> => {
    recordPastTranslation("I am hungry.");
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockRejectedValue(new Error("connection refused"));
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await requestForCurrentMessage();
    editMessage({ payloads: INPUT_CONTENTS.payloads, caretPosition: 0 });

    expect(prompts).toEqual([]);
    expect(sentenceCompletionsSignal.value).toMatchObject({
      status: "error", sentences: ["I am hungry."]
    });
    consoleErrorSpy.mockRestore();
  });

  test("a message with no past translation queries as before", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockReturnValue(new Promise(() => undefined) as never);

    void requestForCurrentMessage();

    await waitFor(() => {
      expect(sentenceCompletionsSignal.value).toMatchObject({
        status: "working", sentences: [], model: "phony-model:12b"
      });
    });
  });

  test("clearing the message aborts a query in flight", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockReturnValue(new Promise(() => undefined) as never);

    void requestForCurrentMessage();
    await waitFor(() => {
      expect(mockedQueryChat).toHaveBeenCalledTimes(1);
    });
    const signal = mockedQueryChat.mock.calls[0][3] as AbortSignal;

    clearMessageAndChoices();

    expect(signal.aborted).toBe(true);
    expect(sentenceCompletionsSignal.value).toEqual(IDLE_SENTENCE_STATE);
    expect(prompts).toEqual([]);
  });

  test("making sentences records the palette they were asked for on", async (): Promise<void> => {
    adaptivePaletteGlobals.navigationStack.flushReset({ name: "food", cells: {} });
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockResolvedValue({ message: { content: "1. I am hungry." } } as never);

    await requestForCurrentMessage();

    expect(sentencePaletteSignal.value).toBe("food");
  });

  // Edit message: the layer closes and the message stays, ready to be changed.
  test("closeSentences stops the request and keeps the message and its attributes", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    selectedAttributesSignal.value = [{ category: "Feeling", label: "angry", composition: 1198 }];
    let querySignal: AbortSignal | undefined;
    mockedQueryChat.mockImplementation(((...args: unknown[]) => {
      querySignal = args[3] as AbortSignal;
      return new Promise((resolve, reject) => {
        querySignal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      });
    }) as never);
    const request = requestForCurrentMessage();
    await waitFor(() => expect(sentenceCompletionsSignal.value.status).toBe("working"));
    typedSentenceSignal.value = "I want lunch.";

    closeSentences();
    await request;

    expect(querySignal?.aborted).toBe(true);
    expect(sentenceCompletionsSignal.value).toBe(IDLE_SENTENCE_STATE);
    expect(typedSentenceSignal.value).toBe("");
    expect(changeEncodingContents.value.payloads).toHaveLength(2);
    expect(selectedAttributesSignal.value).toHaveLength(1);
  });

  test("an edit after closeSentences goes through without asking", async (): Promise<void> => {
    editMessage(INPUT_CONTENTS);
    mockedQueryChat.mockResolvedValue({ message: { content: "1. I am hungry." } } as never);
    await requestForCurrentMessage();

    closeSentences();
    editMessage(EDITED_CONTENTS);

    expect(prompts).toEqual([]);
    expect(changeEncodingContents.value).toEqual(EDITED_CONTENTS);
  });

  describe("hiding the sentence layer", (): void => {
    const food = { name: "food", cells: {} };

    const makeReadySentences = async (): Promise<void> => {
      adaptivePaletteGlobals.navigationStack.flushReset(food);
      editMessage(INPUT_CONTENTS);
      mockedQueryChat.mockResolvedValue({
        message: { content: "1. I am hungry.\n2. I want food." }
      } as never);
      await requestForCurrentMessage();
    };

    test("hiding closes the layer and keeps the sentences", async (): Promise<void> => {
      await makeReadySentences();
      expect(sentenceLayerOpen()).toBe(true);

      hideSentences();

      expect(sentenceLayerOpen()).toBe(false);
      expect(sentenceCompletionsSignal.value.status).toBe("ready");
      expect(sentenceCompletionsSignal.value.sentences).toEqual(["I am hungry.", "I want food."]);
    });

    test("hiding with no sentences does nothing", (): void => {
      hideSentences();
      expect(sentenceCompletionsSignal.value).toBe(IDLE_SENTENCE_STATE);
    });

    test("a request hidden while working stays hidden when it lands", async (): Promise<void> => {
      adaptivePaletteGlobals.navigationStack.flushReset(food);
      editMessage(INPUT_CONTENTS);
      let resolveQuery: (value: unknown) => void = () => undefined;
      mockedQueryChat.mockReturnValue(new Promise((resolve) => {
        resolveQuery = resolve;
      }) as never);
      const request = requestForCurrentMessage();
      await waitFor(() => expect(sentenceCompletionsSignal.value.status).toBe("working"));

      hideSentences();
      resolveQuery({ message: { content: "1. I am hungry." } });
      await request;

      expect(sentenceCompletionsSignal.value.status).toBe("ready");
      expect(sentenceLayerOpen()).toBe(false);
    });

    test("hidden sentences reopen on the current palette", async (): Promise<void> => {
      await makeReadySentences();
      hideSentences();
      adaptivePaletteGlobals.navigationStack.currentPalette = { name: "indicators", cells: {} };

      expect(canReopenSentences("me hungry")).toBe(true);
      expect(canReopenSentences("something else")).toBe(false);
      reopenSentences();

      expect(sentencePaletteSignal.value).toBe("indicators");
      expect(sentenceLayerOpen()).toBe(true);
    });

    test("an open layer is not reopened", async (): Promise<void> => {
      await makeReadySentences();
      expect(canReopenSentences("me hungry")).toBe(false);
    });

    test("an error is asked again, not reopened, even with a recalled sentence", (): void => {
      sentenceCompletionsSignal.value = {
        ...IDLE_SENTENCE_STATE, status: "error", sentences: ["I am hungry."], telegraphicMessage: "me hungry"
      };
      expect(canReopenSentences("me hungry")).toBe(false);
    });

    test("a new attribute, language or sentence count asks again instead of reopening", async (): Promise<void> => {
      await makeReadySentences();
      hideSentences();
      expect(canReopenSentences("me hungry")).toBe(true);

      selectedAttributesSignal.value = [{ category: "Feeling", label: "angry", composition: 1198 }];
      expect(canReopenSentences("me hungry")).toBe(false);
      clearAttributes();

      const language = languageSignal.value;
      languageSignal.value = language === "en" ? "sv" : "en";
      expect(canReopenSentences("me hungry")).toBe(false);
      languageSignal.value = language;

      setConfig(1);
      expect(canReopenSentences("me hungry")).toBe(false);
    });

    test("an edit while hidden drops the sentences without asking", async (): Promise<void> => {
      await makeReadySentences();
      hideSentences();

      editMessage(EDITED_CONTENTS);

      expect(prompts).toEqual([]);
      expect(sentenceCompletionsSignal.value).toBe(IDLE_SENTENCE_STATE);
      expect(changeEncodingContents.value).toEqual(EDITED_CONTENTS);
    });
  });
});
