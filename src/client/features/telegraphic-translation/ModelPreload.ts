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
 * Loads the Make Sentence model before it is needed. Ollama unloads a model after 5 minutes
 * without a request to it, and loading it again takes up to about 17 s on a computer without
 * a GPU. Loading it when the app opens and when a message starts keeps that wait off the first
 * Make Sentence.
 */
import { effect } from "@preact/signals";
import { adaptivePaletteGlobals, changeEncodingContents } from "../../state/GlobalData";
import { hasModel, isLocalHost, loadModel } from "../../core/OllamaApi";

/**
 * Load the Make Sentence model if it isn't loaded. Does nothing on the public website, when
 * Make Sentence is off, or when its model is not installed: first-run setup offers the model
 * then, and loading another in its place would only take memory. A failed load is logged, and
 * Make Sentence reports the problem itself if it happens again.
 * @returns {void}
 */
export function preloadSentenceModel (): void {
  const config = adaptivePaletteGlobals.config.telegraphicTranslation;
  if (!isLocalHost() || !config || !hasModel(adaptivePaletteGlobals.models, config.model)) {
    return;
  }
  loadModel(config.model).catch((error: unknown) => {
    console.warn(`Could not load the model "${config.model}" early: ${String(error)}`);
  });
}

/**
 * Load the Make Sentence model now, and again each time a message starts, that is, when the
 * message goes from empty to not empty.
 * @returns {Function} - Stops loading the model when a message starts.
 */
export function startModelPreload (): () => void {
  preloadSentenceModel();
  let wasEmpty = changeEncodingContents.peek().payloads.length === 0;
  return effect((): void => {
    const isEmpty = changeEncodingContents.value.payloads.length === 0;
    if (wasEmpty && !isEmpty) {
      preloadSentenceModel();
    }
    wasEmpty = isEmpty;
  });
}
