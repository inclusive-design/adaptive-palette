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
import { render, screen, cleanup, waitFor } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { html } from "htm/preact";

import { adaptivePaletteGlobals, changeEncodingContents, finishedMessageSignal } from "../../state/GlobalData";
import { initAdaptivePaletteGlobals } from "../../core/InitGlobals";
import { DISABLED_MODEL_QUERY } from "../../core/Config";
import { saveMessageRecord } from "../../core/MessageLog";
import { moreSuggestionsMessage, PredictedWords } from "./PredictedWords";
import { cancelModelQuery, modelWordsSignal, queryContextKeyOf } from "./WordPredictionState";
import type { SymbolEncodingType } from "../../index.d";
import { aiSuggestionLabel } from "../../components/AiBadge";
import { selectedAttributesSignal, clearAttributes } from "../message-attributes/MessageAttributesState";
import { testPicture } from "../../testUtils/CellTestUtils";
import { PaletteStore } from "../../core/PaletteStore";
import { resetMessageLog } from "../../testUtils/MessageLogTestUtils";
import { en } from "../../i18n/en";
import { mockedAnnounceIfEnabled } from "../../testUtils/SpeechUtilsMock";

vi.mock("../../utils/SpeechUtils");

// The row is driven from `modelWordsSignal` directly here, so a query left waiting is all
// that is wanted of Ollama.
vi.mock("../../core/OllamaApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../core/OllamaApi")>();
  return { ...actual, queryChat: vi.fn(() => new Promise(() => undefined)) };
});

describe("PredictedWords", (): void => {

  const CELL_ID = "predicted-words";
  const CELL_OPTIONS = { rowStart: 1, rowSpan: 1, columnStart: 1, columnSpan: 1 };

  const message = (...labels: string[]): SymbolEncodingType[] =>
    labels.map((label) => ({ label, composition: 1840, modifierInfo: [] }));

  /*
   * Updating the message triggers a debounced model query, so cancel it immediately
   */
  const setMessage = (...labels: string[]): void => {
    changeEncodingContents.value = { payloads: message(...labels), caretPosition: labels.length - 1 };
    cancelModelQuery();
  };

  beforeAll(async (): Promise<void> => {
    await initAdaptivePaletteGlobals();
  });

  beforeEach(async (): Promise<void> => {
    await resetMessageLog();
    adaptivePaletteGlobals.config.maxRecalledRecords = 100;
    adaptivePaletteGlobals.config.wordPrediction = { show: true, numSuggestions: 4, ...DISABLED_MODEL_QUERY };
    adaptivePaletteGlobals.config.markAiSuggestions = true;
    changeEncodingContents.value = { payloads: [], caretPosition: -1 };
    saveMessageRecord(message("I", "want", "juice"));
    saveMessageRecord(message("I", "want", "juice"));
    saveMessageRecord(message("you", "help", "me"));
  });

  afterEach(async (): Promise<void> => {
    cleanup();
    await resetMessageLog();
    changeEncodingContents.value = { payloads: [], caretPosition: -1 };
  });

  test("renders one button per suggestion", (): void => {
    render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);
    const suggestions = screen.getByRole("group", { name: en.predictedWords });
    expect(suggestions.querySelectorAll("button")).toHaveLength(2);
  });

  test("a picture word from the history shows its picture", async (): Promise<void> => {
    // A history picture is drawn only from inside the loaded palette set's folder.
    PaletteStore.setFolder = "/src/client/testUtils/";
    saveMessageRecord([...message("I"), { label: "bread", picture: testPicture(), modifierInfo: [] }]);
    setMessage("I");

    render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

    const bread = await screen.findByRole("button", { name: "bread" });
    expect(bread.querySelector("img")?.getAttribute("src")).toBe(testPicture());
    expect(bread.querySelector("svg")).toBe(null);
    PaletteStore.setFolder = undefined;
  });

  // The row is a fixed set of slots, so a word keeps its place as the message grows.
  test("draws every slot the configuration asks for, filled or not", (): void => {
    render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);
    const suggestions = screen.getByRole("group", { name: en.predictedWords });
    expect(suggestions.querySelectorAll(".predictedWord")).toHaveLength(4);
    expect(suggestions.querySelectorAll(".predictedWordEmpty")).toHaveLength(2);
  });

  test("is drawn at its grid position, under its cell id", (): void => {
    const options = { ...CELL_OPTIONS, rowStart: 3, columnSpan: 2 };
    const { container } = render(html`<${PredictedWords} id=${CELL_ID} options=${options} />`);

    const area = container.querySelector(".predictedWordsArea") as HTMLElement;
    expect(area.id).toBe(CELL_ID);
    expect(area.style.gridRowStart).toBe("3");
    expect(area.style.gridColumnEnd).toBe("span 2");
  });

  test.each([5, 13])("sets %i slots out in one row", (count): void => {
    adaptivePaletteGlobals.config.wordPrediction = { show: true, numSuggestions: count, ...DISABLED_MODEL_QUERY };
    const { container } = render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

    const row = container.querySelector(".predictedWords") as HTMLElement;
    expect(row.style.gridTemplateColumns).toBe(`repeat(${count}, minmax(0px, 1fr))`);
    const tops = [...container.querySelectorAll(".predictedWord")].map((slot) => slot.getBoundingClientRect().top);
    expect(tops).toHaveLength(count);
    expect(new Set(tops).size).toBe(1);
  });

  test("suggests what usually follows the message so far", (): void => {
    setMessage("I", "want");
    render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);
    expect(screen.getByRole("group").querySelector("button")?.textContent).toContain("juice");
  });

  test("choosing a suggestion adds it to the message", async (): Promise<void> => {
    const user = userEvent.setup();
    setMessage("I", "want");
    render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

    await user.click(screen.getByRole("group").querySelectorAll("button")[0]);
    expect(changeEncodingContents.value.payloads.map((payload) => payload.label))
      .toEqual(["I", "want", "juice"]);
    expect(changeEncodingContents.value.caretPosition).toBe(2);
  });

  test("renders nothing when the feature is turned off", (): void => {
    adaptivePaletteGlobals.config.wordPrediction = { show: false, numSuggestions: 4, ...DISABLED_MODEL_QUERY };
    const { container } = render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);
    expect(container.innerHTML).toBe("");
  });

  // The row holds its place so that the rest of the page does not shift as words are added.
  test("keeps a row of empty slots when there is nothing to suggest", async (): Promise<void> => {
    await resetMessageLog();
    setMessage("unknown");
    render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

    const suggestions = screen.getByRole("group", { name: en.predictedWords });
    expect(suggestions.querySelectorAll("button")).toHaveLength(0);
    expect(suggestions.querySelectorAll(".predictedWordEmpty")).toHaveLength(4);
  });

  describe("with words from the model", (): void => {

    const modelWords = (...labels: string[]): SymbolEncodingType[] =>
      labels.map((label) => ({ label, composition: 329, modifierInfo: [] }));

    // The signal is set after the message, since changing the message clears it.
    const showModelWords = (contextKey: string, ...labels: string[]): void => {
      modelWordsSignal.value = { status: "ready", contextKey, payloads: modelWords(...labels) };
    };

    beforeEach((): void => {
      // With a model answering, the history fills only the slots its n-gram matches earn,
      // which is what leaves room for the words below.
      adaptivePaletteGlobals.config.wordPrediction = {
        show: true,
        numSuggestions: 4,
        enableModelQuery: true,
        model: "phony-model:12b",
        systemPrompt: "List {{numWords}} words.",
        userPrompt: "Message so far: {{message}}"
      };
      adaptivePaletteGlobals.models = ["phony-model:12b"];
    });

    afterEach((): void => {
      modelWordsSignal.value = { status: "idle" };
      finishedMessageSignal.value = "";
      adaptivePaletteGlobals.models = [];
      clearAttributes();
    });

    test("empty slots show … while the model answers, hidden from screen readers", async (): Promise<void> => {
      setMessage("I", "want");
      const { container } = render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

      modelWordsSignal.value = { status: "working", contextKey: "I want" };

      await waitFor(() => expect(container.querySelectorAll(".predictedWordWaiting")).toHaveLength(3));
      container.querySelectorAll(".predictedWordWaiting").forEach((slot) => {
        expect(slot.textContent).toBe("…");
        expect(slot).toHaveAttribute("aria-hidden", "true");
      });
    });

    test("a word written while the model is still working fills the first empty slot", async (): Promise<void> => {
      setMessage("I", "want");
      const { container } = render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

      modelWordsSignal.value = { status: "working", contextKey: "I want", payloads: modelWords("food") };

      await waitFor(() => expect(container.querySelectorAll(".predictedWordWaiting")).toHaveLength(2));
      const suggestions = screen.getByRole("group", { name: en.predictedWords });
      const labels = [...suggestions.querySelectorAll("button")].map((button) => button.textContent);
      expect(labels[0]).toContain("juice");
      expect(labels[1]).toContain("food");
    });

    test("the status text is in the live region, which is never shown", async (): Promise<void> => {
      setMessage("I", "want");
      render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

      modelWordsSignal.value = { status: "working", contextKey: "I want" };

      const status = screen.getByRole("status");
      await waitFor(() => expect(status.textContent).toBe(en.predictionQuerying));
      expect(status.getBoundingClientRect().height).toBeLessThanOrEqual(1);
    });

    test("model words fill the slots the history left empty", (): void => {
      setMessage("I", "want");
      showModelWords("I want", "food", "tea");
      render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

      const suggestions = screen.getByRole("group", { name: en.predictedWords });
      const labels = [...suggestions.querySelectorAll("button")].map((button) => button.textContent);
      // "juice" is what the history predicts after "I want"; the model's words follow it.
      expect(labels[0]).toContain("juice");
      expect(labels[1]).toContain("food");
      expect(labels[2]).toContain("tea");
      expect(suggestions.querySelectorAll(".predictedWordEmpty")).toHaveLength(1);
    });

    // The row has to compare against the same combined key the query was made under, or the
    // model's words never clear the `contextKey` check once an attribute is set.
    test("model words render with an attribute set", (): void => {
      selectedAttributesSignal.value = [
        { category: "Feeling", label: "angry", composition: 1198 }
      ];
      setMessage("I", "want");
      showModelWords(queryContextKeyOf("I want"), "food", "tea");
      render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

      const labels = [...screen.getByRole("group").querySelectorAll("button")]
        .map((button) => button.textContent);
      expect(labels.some((label) => label?.includes("food"))).toBe(true);
    });

    test("the querying status shows with an attribute set", async (): Promise<void> => {
      selectedAttributesSignal.value = [
        { category: "Feeling", label: "angry", composition: 1198 }
      ];
      setMessage("I", "want");
      render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

      modelWordsSignal.value = { status: "working", contextKey: queryContextKeyOf("I want") };
      await waitFor(() => expect(screen.getByRole("status").textContent?.trim()).toBe(en.predictionQuerying));
    });

    // Moving a button out from under someone reaching for it is worse than suggesting less.
    test("a word from the history keeps its place when the model answers", async (): Promise<void> => {
      setMessage("I", "want");
      const { container } = render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);
      const beforeModel = container.querySelector("button")?.textContent;

      showModelWords("I want", "food", "tea");
      await waitFor(() => expect(container.querySelectorAll("button")).toHaveLength(3));
      expect(container.querySelector("button")?.textContent).toBe(beforeModel);
    });

    test("words answering a message the user has moved past are not drawn", (): void => {
      setMessage("I", "want");
      showModelWords("you help", "food", "tea");
      render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

      const labels = [...screen.getByRole("group").querySelectorAll("button")]
        .map((button) => button.textContent);
      expect(labels.some((label) => label?.includes("food"))).toBe(false);
    });

    test("the wait and the arrival are both reported", async (): Promise<void> => {
      setMessage("I", "want");
      render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);
      expect(screen.getByRole("status").textContent?.trim()).toBe("");

      modelWordsSignal.value = { status: "working", contextKey: "I want" };
      await waitFor(() => expect(screen.getByRole("status").textContent?.trim()).toBe(en.predictionQuerying));

      showModelWords("I want", "food", "tea");
      await waitFor(() => expect(screen.getByRole("status").textContent?.trim())
        .toBe(moreSuggestionsMessage(2)));
    });

    // Pressing Speak or Sentence finishes the message: nothing more to report about it, but
    // its words are still there to press.
    test("finishing the message keeps the words on the row", async (): Promise<void> => {
      setMessage("I", "want");
      showModelWords("I want", "food", "tea");
      const { container } = render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);
      await waitFor(() => expect(screen.getByRole("status").textContent?.trim())
        .toBe(moreSuggestionsMessage(2)));

      finishedMessageSignal.value = "I want";
      await waitFor(() => expect(screen.getByRole("status").textContent?.trim()).toBe(""));
      expect(container.querySelectorAll("button")).toHaveLength(3);
    });

    // Speak leaves the message and its attributes in place, so adjusting an attribute after
    // finishing is normal use. The words already on the row must stay recognized as the answer
    // to this message, not vanish because the key they were stored under has gone stale.
    test("setting an attribute after finishing keeps the words on the row", async (): Promise<void> => {
      setMessage("I", "want");
      showModelWords("I want", "food", "tea");
      const { container } = render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);
      await waitFor(() => expect(screen.getByRole("status").textContent?.trim())
        .toBe(moreSuggestionsMessage(2)));

      finishedMessageSignal.value = "I want";
      await waitFor(() => expect(screen.getByRole("status").textContent?.trim()).toBe(""));

      selectedAttributesSignal.value = [
        { category: "Feeling", label: "angry", composition: 1198 }
      ];
      // The row's existing "3 buttons" DOM state does not change on its own, so wait for the
      // signal's key to be restamped -- the thing this fix actually does -- before checking
      // that the row still reflects it, rather than asserting a value the DOM already had.
      await waitFor(() => {
        const shown = modelWordsSignal.peek();
        expect(shown.status === "ready" && shown.contextKey).toBe(queryContextKeyOf("I want"));
      });
      expect(container.querySelectorAll("button")).toHaveLength(3);
    });

    // "Delete all" jumps straight to an empty message without ever setting
    // `finishedMessageSignal`, so it must not be read as matching the still-empty
    // `finishedMessageSignal` and have the deleted message's model suggestions restamped onto
    // the now-empty row.
    test("deleting the whole message clears the model's suggestions", async (): Promise<void> => {
      setMessage("I", "want");
      showModelWords("I want", "food", "tea");
      const { container } = render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);
      await waitFor(() => expect(screen.getByRole("status").textContent?.trim())
        .toBe(moreSuggestionsMessage(2)));

      changeEncodingContents.value = { payloads: [], caretPosition: -1 };

      await waitFor(() => {
        const labels = [...container.querySelectorAll("button")].map((button) => button.textContent);
        expect(labels.some((label) => label?.includes("food"))).toBe(false);
      });
    });

    // The wait belongs to the message it was started for, as its answer does.
    test("a query for a message the user has moved past is not reported", (): void => {
      setMessage("I", "want");
      modelWordsSignal.value = { status: "working", contextKey: "you help" };
      render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

      expect(screen.getByRole("status").textContent?.trim()).toBe("");
    });

    test("the status line sits above the row of words", (): void => {
      setMessage("I", "want");
      const { container } = render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

      const status = screen.getByRole("status");
      const row = container.querySelector(".predictedWords");
      expect(status.compareDocumentPosition(row!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(status.textContent).toBe("");
    });

    // The status line's space is held whether or not it has text: a status arriving must not
    // move a word out from under a user already reaching for it.
    test("the row does not move when the status line fills", async (): Promise<void> => {
      setMessage("I", "want");
      const { container } = render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);
      const row = container.querySelector(".predictedWords") as HTMLElement;
      const topWhileEmpty = row.getBoundingClientRect().top;

      modelWordsSignal.value = { status: "working", contextKey: "I want" };
      await waitFor(() => expect(screen.getByRole("status").textContent?.trim()).toBe(en.predictionQuerying));
      expect(row.getBoundingClientRect().top).toBe(topWhileEmpty);
    });

    test("one word is announced as one suggestion", (): void => {
      expect(moreSuggestionsMessage(1)).toBe("1 more word suggestion");
    });

    // "juice" is what the history predicts after "I want"; the model's words follow it, and
    // only they are marked.
    test("marks the model's words and leaves the history's plain", (): void => {
      setMessage("I", "want");
      showModelWords("I want", "food", "tea");
      render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

      const suggestions = screen.getByRole("group", { name: en.predictedWords });
      const buttons = [...suggestions.querySelectorAll("button")];

      expect(buttons[0]).not.toHaveClass("aiSuggestion");
      expect(buttons[0].querySelector(".aiBadge")).toBeNull();
      expect(buttons[0]).not.toHaveAttribute("aria-label");

      expect(buttons[1]).toHaveClass("aiSuggestion");
      expect(buttons[1].querySelector(".aiBadge")?.textContent).toBe(en.aiBadge);
      expect(buttons[1]).toHaveAttribute("aria-label", aiSuggestionLabel("food"));
    });

    test("model words and history words are both in the UI language", async (): Promise<void> => {
      const user = userEvent.setup();
      setMessage("I", "want");
      showModelWords("I want", "food", "tea");
      render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

      const buttons = [...screen.getByRole("group", { name: en.predictedWords }).querySelectorAll("button")];
      expect(buttons[0]).not.toHaveAttribute("lang");
      expect(buttons[1]).not.toHaveAttribute("lang");

      // One click each: a chosen word changes the message, and with it the row.
      await user.click(buttons[1]);
      expect(mockedAnnounceIfEnabled).toHaveBeenLastCalledWith("food");
      cleanup();
      setMessage("I", "want");
      render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);
      await user.click(screen.getByRole("button", { name: "juice" }));
      expect(mockedAnnounceIfEnabled).toHaveBeenLastCalledWith("juice");
    });

    // The cell's accessible name carries the prefix; the word added to the message must not.
    test("choosing a marked word adds the word, not its name", async (): Promise<void> => {
      const user = userEvent.setup();
      setMessage("I", "want");
      showModelWords("I want", "food", "tea");
      render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

      await user.click(screen.getByRole("button", { name: aiSuggestionLabel("food") }));

      expect(changeEncodingContents.value.payloads.map((payload) => payload.label))
        .toEqual(["I", "want", "food"]);
    });

    test("marks nothing when the setting is off", (): void => {
      adaptivePaletteGlobals.config.markAiSuggestions = false;
      setMessage("I", "want");
      showModelWords("I want", "food", "tea");
      render(html`<${PredictedWords} id=${CELL_ID} options=${CELL_OPTIONS} />`);

      const suggestions = screen.getByRole("group", { name: en.predictedWords });
      expect(suggestions.querySelectorAll(".aiSuggestion")).toHaveLength(0);
      expect(suggestions.querySelectorAll(".aiBadge")).toHaveLength(0);
      expect(suggestions.querySelector("button")).not.toHaveAttribute("aria-label");
    });
  });
});
