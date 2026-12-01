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

/**
 * Hold runtime state for turning a telegraphic message into full sentences:
 * 1. the signal the sentence area renders from
 * 2. the request that produces the sentences
 * 3. the cancellation of a request the user has moved on from
 * `TelegraphicTranslationUtils.ts` holds the side-effect-free utility functions.
 */
import { batch, signal } from "@preact/signals";
import { adaptivePaletteGlobals, changeEncodingContents, settingsSavedCount } from "../../state/GlobalData";
import { requestSentences } from "./TelegraphicTranslationUtils";
import { findLatestTranslation, messageText } from "../../core/MessageLog";
import { clearAttributes, selectedAttributesSignal } from "../message-attributes/MessageAttributesState";
import type { ContentSignalDataType, SentenceCompletionsStateType } from "../../index.d";
import { languageSignal, t } from "../../i18n/I18n";
import { isModelRunFailure, pickModel } from "../../core/OllamaApi";

/**
 * Nothing to show. Shared rather than rewritten at each use so the idle shape stays in one
 * place. It is never mutated.
 */
export const IDLE_SENTENCE_STATE: SentenceCompletionsStateType = {
  status: "idle", sentences: [], recalledSentence: null, model: "", telegraphicMessage: ""
};

/**
 * Signal driving the sentence-translation area below the input palette. `status` decides what
 * is rendered; the message and model that produced the sentences travel with them.
 */
export const sentenceCompletionsSignal = signal<SentenceCompletionsStateType>(IDLE_SENTENCE_STATE);

/**
 * The question the discard dialog is showing, or `null` when nothing is being asked.
 * `DiscardEditDialog` renders the dialog from this; the answer arrives through
 * `confirmDiscardEdit` or `cancelDiscardEdit`.
 */
export const discardEditPromptSignal = signal<string | null>(null);

/**
 * The text in the sentence area's "type yours" box. Held here rather than in the component, so
 * a sentence area drawn again on another palette keeps it.
 */
export const typedSentenceSignal = signal("");

/**
 * The message whose sentences focus has already moved to, or `null`. Focus moves to the first
 * sentence once per message; held here so a sentence area drawn again does not move it again.
 */
export const focusedMessageSignal = signal<string | null>(null);

/**
 * The name of the palette Make Sentences was last pressed on, or `null` before it has been or
 * after Home or Back hid the layer. The sentence layer opens on that palette only, so the user
 * can go to another palette and come back to the sentences.
 */
export const sentencePaletteSignal = signal<string | null>(null);

/**
 * Everything the last request for sentences was made from: the message, the UI language, the
 * attributes and the number of sentences. Sentence reopens kept sentences only when none of it
 * has changed since.
 */
let sentenceRequestKey = "";

/**
 * The key for a request made now. Reads signals, so the Sentence button re-renders when a
 * setting, the language or an attribute changes.
 * @param {string} telegraphicMessage - The message in the input area.
 * @returns {string}
 */
function requestKey (telegraphicMessage: string): string {
  void settingsSavedCount.value;
  return JSON.stringify([
    telegraphicMessage, languageSignal.value, selectedAttributesSignal.value,
    adaptivePaletteGlobals.config.telegraphicTranslation?.numSentences ?? 1
  ]);
}

/**
 * The abort handle for the sentence request currently in flight, if any.
 */
let activeSentenceAbort: AbortController | null = null;

/**
 * Stop a sentence request the user has moved past, without disturbing what is on screen.
 *
 * Speaking a sentence, speaking typed text, and Done all end the user's interest in more
 * sentences. `working` drops to `ready` so the progress line stops claiming a query is
 * running; anything already shown stays shown.
 * @returns {void}
 */
export function abortActiveSentenceRequest (): void {
  activeSentenceAbort?.abort();
  activeSentenceAbort = null;
  const state = sentenceCompletionsSignal.peek();
  if (state.status === "working") {
    sentenceCompletionsSignal.value = { ...state, status: "ready" };
  }
}

/**
 * Discard the message in the input area together with the attributes set on it, any
 * sentences made from it and the sentence typed for it, aborting a request in flight first.
 * The sentence state is cleared first, and the message is then written past `editMessage()`:
 * going through the gate with the state still `working` or `ready` would ask the user to
 * confirm a discard they have just asked for.
 * @returns {void}
 */
export function clearMessageAndChoices (): void {
  abortActiveSentenceRequest();
  batch((): void => {
    sentenceCompletionsSignal.value = IDLE_SENTENCE_STATE;
    typedSentenceSignal.value = "";
    changeEncodingContents.value = { payloads: [], caretPosition: -1 };
    // The attributes belong to the message.
    clearAttributes();
  });
}

/**
 * Edit message: close the sentence layer and keep the message. Stops the request, clears the
 * typed text and returns to idle, so the next edit goes through without asking. The message
 * and its attributes stay.
 * @returns {void}
 */
export function closeSentences (): void {
  batch((): void => {
    abortActiveSentenceRequest();
    typedSentenceSignal.value = "";
    sentenceCompletionsSignal.value = IDLE_SENTENCE_STATE;
  });
}

/**
 * Whether the sentence layer is on screen: there are sentences, and the user is on the palette
 * they were made on. Reads signals, so a component or cell that calls it re-renders when the
 * answer changes.
 * @returns {boolean}
 */
export function sentenceLayerOpen (): boolean {
  const paletteName = adaptivePaletteGlobals.navigationStack.currentPalette?.name ?? null;
  return sentenceCompletionsSignal.value.status !== "idle" && sentencePaletteSignal.value === paletteName;
}

/**
 * Home or Back: close the layer and keep the sentences. Making them again would cost another
 * model run. Any edit that changes the message drops them.
 * @returns {void}
 */
export function hideSentences (): void {
  sentencePaletteSignal.value = null;
}

/**
 * Whether Sentence should show the kept sentences instead of asking again. True when they were
 * made from this message with the current language, attributes and settings, and are not
 * already on screen. Reads signals, for the button's render.
 * @param {string} telegraphicMessage - The message in the input area.
 * @returns {boolean}
 */
export function canReopenSentences (telegraphicMessage: string): boolean {
  const state = sentenceCompletionsSignal.value;
  // A failed or empty result has nothing to show again, so Sentence asks the model again.
  const hasSentences = state.status === "working" ||
    (state.status === "ready" && state.sentences.length > 0);
  return hasSentences && sentenceRequestKey === requestKey(telegraphicMessage) && !sentenceLayerOpen();
}

/**
 * Show the kept sentences on the current palette. This does not ask the model again or save
 * the message again.
 * @returns {void}
 */
export function reopenSentences (): void {
  sentencePaletteSignal.value = adaptivePaletteGlobals.navigationStack.currentPalette?.name ?? null;
}

/**
 * The message currently in the input area, as text.
 * @returns {string}
 */
export function currentTelegraphicMessage (): string {
  return messageText(changeEncodingContents.value.payloads);
}

/**
 * Ask the model for sentences and publish the outcome to `sentenceCompletionsSignal`. Does
 * nothing when a request is already in flight or the message is empty.
 *
 * A sentence already approved for this message is recalled from the message log and shown
 * first. With one sentence asked for in the setting and no attributes set, that is the whole
 * answer and the model is not queried; otherwise the model fills the rest of the list below
 * it. Each sentence shows as soon as the model has written it. Nothing is spoken or logged here:
 * that waits for the user to pick a sentence.
 * @param {string} telegraphicMessage - The message to translate, as shown in the input area.
 * @returns {Promise<void>}
 */
export async function makeSentences (telegraphicMessage: string): Promise<void> {
  if (sentenceCompletionsSignal.peek().status === "working" ||
      telegraphicMessage.trim().length === 0) {
    return;
  }
  sentencePaletteSignal.value = adaptivePaletteGlobals.navigationStack.currentPalette?.name ?? null;
  sentenceRequestKey = requestKey(telegraphicMessage);
  const config = adaptivePaletteGlobals.config.telegraphicTranslation;
  const numSentences = config?.numSentences ?? 1;
  const recalled = findLatestTranslation(telegraphicMessage, languageSignal.value);

  // One sentence asked for and one already approved for this message: show it, and ask the
  // model nothing. Attributes are not part of what was recalled -- they are matched on message
  // text alone -- so with any set the model is asked again, which is what makes setting an
  // attribute and tapping again produce a sentence that reflects it.
  if (recalled && numSentences === 1 && selectedAttributesSignal.peek().length === 0) {
    sentenceCompletionsSignal.value = {
      status: "ready", sentences: [recalled.sentence], recalledSentence: recalled.sentence,
      model: recalled.model, telegraphicMessage, language: languageSignal.value
    };
    return;
  }

  const recalledSentences = recalled ? [recalled.sentence] : [];
  const controller = new AbortController();
  activeSentenceAbort = controller;
  try {
    // The model is picked here as well as inside `requestSentences`. if a sentence is typed
    // while the query is running, it needs to be saved under the model that the query was sent to.
    const model = pickModel(config?.model ?? "");
    sentenceCompletionsSignal.value = {
      status: "working", sentences: recalledSentences,
      recalledSentence: recalled?.sentence ?? null, model, telegraphicMessage,
      language: languageSignal.value
    };
    // A recalled sentence keeps its place at the top, and the model's sentences fill the list up to
    // `numSentences` without repeating it. Applied to the sentences written so far, this only ever appends.
    const listed = (modelSentences: string[]): string[] => (recalled
      ? [recalled.sentence, ...modelSentences
        .filter((sentence) => sentence !== recalled.sentence)
        .slice(0, numSentences - 1)]
      : modelSentences.slice(0, numSentences));
    // Sentences are only displayed if the user has not changed the message or moved on since
    // the request was made.
    const isCurrent = (): boolean => {
      const pending = sentenceCompletionsSignal.peek();
      return !controller.signal.aborted && pending.status === "working" &&
        pending.telegraphicMessage === telegraphicMessage;
    };
    const result = await requestSentences(telegraphicMessage, controller.signal, (partial): void => {
      if (isCurrent()) {
        sentenceCompletionsSignal.value = {
          ...sentenceCompletionsSignal.peek(), sentences: listed(partial.sentences), words: partial.words
        };
      }
    });
    if (!isCurrent()) {
      return;
    }
    sentenceCompletionsSignal.value = {
      status: "ready", sentences: listed(result.sentences), recalledSentence: recalled?.sentence ?? null,
      model: result.model, telegraphicMessage, language: result.language, words: result.words
    };
  } catch (error) {
    // The user editing the message aborts the request. That is normal use, not a failure,
    // so it must not reach the console or turn the display red.
    if (controller.signal.aborted) {
      return;
    }
    console.error(`Could not make sentences: ${String(error)}`);
    const errorKey = isModelRunFailure(error) ? "sentenceModelFailed" as const : undefined;
    const pending = sentenceCompletionsSignal.peek();
    if (pending.status === "working" && pending.telegraphicMessage === telegraphicMessage) {
      // Keeps the sentences already shown and the model query: the user can still speak, and what they
      // type is still recorded against the message.
      sentenceCompletionsSignal.value = { ...pending, status: "error", errorKey };
    } else if (pending.status === "idle") {
      // Picking the model failed, before the state ever went `working`. Without this the user
      // is left with no error line at all.
      sentenceCompletionsSignal.value = {
        status: "error", sentences: recalledSentences,
        recalledSentence: recalled?.sentence ?? null, model: "", telegraphicMessage
      };
    }
  } finally {
    // Forget a finished request, but only if it is still the one on record. A request that
    // settles after a newer one has started must not unregister its successor and leave it
    // uncancellable.
    if (activeSentenceAbort === controller) {
      activeSentenceAbort = null;
    }
  }
}

/**
 * The edit the user is being asked about, held back until they answer. Applying it while
 * the question is on screen would start word prediction on a message the user may be about
 * to abandon, and leave two model queries running against different messages.
 */
let pendingContents: ContentSignalDataType | null = null;

// What to do once the held edit is applied, such as a word cell's jump to another palette.
let pendingAfterApply: (() => void) | undefined;

/**
 * Decide whether an edit to the message may be published. Registered with `setEditGuard()`
 * from `core/InitGlobals.ts`, so every edit is offered here before it reaches the signal.
 * Returning `true` holds the edit; the answer to the question applies or drops it.
 * @param {ContentSignalDataType} next - The message as it would be after the edit.
 * @param {Function} afterApply - Optional. Called if a held edit is applied.
 * @returns {boolean} - `true` when the edit is held back.
 */
export function guardEdit (next: ContentSignalDataType, afterApply?: () => void): boolean {
  // A question is already up. Clicks cannot reach here -- the page is `inert` behind the
  // dialog -- so this is a model's label arriving from `core/SymbolLabelUtils.ts`. Drop it: the
  // answer stays cached, and the next change to the message puts it in.
  if (discardEditPromptSignal.peek() !== null) {
    return true;
  }
  const state = sentenceCompletionsSignal.peek();
  const changed = state.telegraphicMessage !== messageText(next.payloads);
  // Away from the palette they were made on, or hidden by Home or Back, the sentences are not
  // on screen. There is nothing in view to ask about, so the edit closes them, as Edit message
  // would.
  const currentPalette = adaptivePaletteGlobals.navigationStack.currentPalette?.name ?? null;
  if (state.status !== "idle" && changed && sentencePaletteSignal.peek() !== currentPalette) {
    closeSentences();
    return false;
  }
  // A failed fill can leave a recalled sentence on screen. It is as tappable as any other,
  // so losing it to an edit is worth a question, exactly like a full set of sentences.
  // A finished state can also hold no sentences at all -- a failed request, or one the user
  // moved past by speaking before it landed -- and there is nothing there to discard.
  const finished = state.status === "ready" || state.status === "error";
  const showsSentences = finished && state.sentences.length > 0;
  if ((state.status === "working" || showsSentences) && changed) {
    // The edit is held for as long as the question is up, and published only if the user
    // confirms. Publishing it would show a message the user has not agreed to, and start
    // word prediction on it.
    pendingContents = next;
    pendingAfterApply = afterApply;
    discardEditPromptSignal.value =
      state.status === "working" ? t("discardWorking") : t("discardReady");
    return true;
  }
  if (finished && state.sentences.length === 0) {
    // Nothing left of the old message but the error line or an empty typing area: it goes
    // without asking the user.
    sentenceCompletionsSignal.value = IDLE_SENTENCE_STATE;
  }
  return false;
}

/**
 * The user chose to lose the sentence work: stop the request, clear the sentence area, and
 * apply the edit that was held back. The edit becomes the new baseline, so a later edit is
 * not measured against a message the user has already abandoned.
 * @returns {void}
 */
export function confirmDiscardEdit (): void {
  if (!discardEditPromptSignal.peek()) {
    return;
  }
  activeSentenceAbort?.abort();
  const edit = pendingContents;
  const afterApply = pendingAfterApply;
  pendingContents = null;
  pendingAfterApply = undefined;
  // Batched so the dialog closing, the sentences going and the edit arriving are one render
  // rather than three.
  batch((): void => {
    discardEditPromptSignal.value = null;
    sentenceCompletionsSignal.value = IDLE_SENTENCE_STATE;
    // The typed sentence was for the message being replaced.
    typedSentenceSignal.value = "";
    if (edit) {
      // Raw: the edit was frozen on its way in, and the guard has already ruled on it.
      changeEncodingContents.value = edit;
    }
  });
  afterApply?.();
}

/**
 * The user chose to keep the sentence work: drop the held edit and leave the request and the
 * sentences alone. The message was never changed, so nothing is restored here, and word
 * prediction's row is still showing the message that stayed.
 *
 * Guarded so it can be called twice. Both dialog buttons close the dialog, and the
 * `close` event then reports the cancel a second time.
 * @returns {void}
 */
export function cancelDiscardEdit (): void {
  if (!discardEditPromptSignal.peek()) {
    return;
  }
  pendingContents = null;
  pendingAfterApply = undefined;
  discardEditPromptSignal.value = null;
}
