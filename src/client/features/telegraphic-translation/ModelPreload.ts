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
 * Loads the Make Sentence model before it is needed, and has it read the Make Sentence prompt. Ollama unloads a
 * model after 5 minutes without a request to it; loading it again takes up to about 17 s on a computer without a
 * GPU, and reading the whole prompt about 17 s in English and 36 s in Swedish. Doing both when the app opens, when
 * a message starts and when the prompt changes keeps them off the first Make Sentence, which then reads only the
 * end of its prompt.
 */
import { effect } from "@preact/signals";
import { adaptivePaletteGlobals, changeEncodingContents, settingsSavedCount } from "../../state/GlobalData";
import { hasModel, isLocalHost, readPrompt } from "../../core/OllamaApi";
import { languageSignal } from "../../i18n/I18n";
import { attributesPromptText } from "../message-attributes/MessageAttributesState";
import { aboutMePromptText } from "../about-me/AboutMeState";
import { sentencePrompt } from "./TelegraphicTranslationUtils";

/**
 * Load the Make Sentence model if it isn't loaded, and have it read the Make Sentence prompt with an empty
 * message. Does nothing:
 * 1. On the public website, or when Make Sentence is off.
 * 2. When Ollama has no model, or not the one Make Sentence names: first-run setup offers it then, and loading
 *    another in its place would only take memory. An empty name means the first model Ollama has.
 * 3. While a message is being composed and word prediction asks a model. That request loads its model itself, and
 *    the preload would hold it up, since Ollama runs one request at a time on a computer without a GPU.
 * A failure is logged, and Make Sentence reports the problem itself if it happens again.
 * @returns {void}
 */
export function preloadSentenceModel (): void {
  const config = adaptivePaletteGlobals.config.telegraphicTranslation;
  const { models } = adaptivePaletteGlobals;
  if (!isLocalHost() || !config || models.length === 0 || (config.model !== "" && !hasModel(models, config.model))) {
    return;
  }
  if (adaptivePaletteGlobals.config.wordPrediction.enableModelQuery &&
    changeEncodingContents.peek().payloads.length > 0) {
    return;
  }
  const read = async (): Promise<void> => {
    const { model, system, user } = sentencePrompt("");
    await readPrompt(model, system, user);
  };
  read().catch((error: unknown) => {
    console.warn(`Could not load the model "${config.model}" early: ${String(error)}`);
  });
}

/**
 * Load the Make Sentence model and read its prompt now, and again each time a message starts (goes from empty to
 * not empty) or something the prompt is made from changes: the settings, the UI language, the message attributes
 * or About Me.
 * @returns {Function} - Stops the preloading.
 */
export function startModelPreload (): () => void {
  let wasEmpty = changeEncodingContents.peek().payloads.length === 0;
  let lastPromptKey: string | undefined;
  return effect((): void => {
    const isEmpty = changeEncodingContents.value.payloads.length === 0;
    // The config is not a signal, so a settings save stands in for it.
    const promptKey = [
      settingsSavedCount.value, languageSignal.value, attributesPromptText(), aboutMePromptText()
    ].join("\n");
    const started = wasEmpty && !isEmpty;
    const promptChanged = promptKey !== lastPromptKey;
    wasEmpty = isEmpty;
    lastPromptKey = promptKey;
    if (started || promptChanged) {
      preloadSentenceModel();
    }
  });
}
