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

import { adaptivePaletteGlobals } from "../../state/GlobalData";
import { readMessageLog } from "../../core/MessageLog";
import { resolveWordPayload } from "../../utils/GlossLookupUtils";
import { findSymbolById } from "../../utils/SvgUtils";
import { normalizeComposition } from "../../utils/SymbolEncodingUtils";
import { renderTemplate, renderPromptLines, promptsFor, replyLine } from "../../utils/PromptUtils";
import { pickModel, queryChat } from "../../core/OllamaApi";
import { attributesPromptText } from "../message-attributes/MessageAttributesState";
import { aboutMePromptText } from "../about-me/AboutMeState";
import type { ResolutionRungType, SymbolCompositionType, SymbolEncodingType } from "../../index.d";
import { languageSignal, t } from "../../i18n/I18n";

/*
 * Common sentence starters, offered for the first word until the user has saved a message of
 * their own. A composition is either a Bliss dictionary id or one built from parts, the same
 * as in a palette JSON file.
 */
export const SEED_STARTERS: { label: string, composition: SymbolCompositionType }[] = [
  { label: "yes", composition: 2776 },
  { label: "don't know", composition: [412, ";", 81, "/", 449, "/", 401] },
  { label: "help", composition: 1802 },
  { label: "want", composition: 2705 },
  { label: "I", composition: 1840 },
  { label: "you", composition: 2785 },
  { label: "stop", composition: 2491 },
  { label: "go", composition: 1177 },
  { label: "more", composition: 2029 },
  { label: "no", composition: 2088 }
];

// How much of the message before the caret is matched against history, widest context first.
const CONTEXT_LENGTHS = [2, 1];

/*
 * How often a label was used, and the position of its most recent use. Recency breaks ties
 * between labels used the same number of times.
 */
type LabelTally = { count: number, lastUsedAt: number };

/**
 * Whether a symbol has a label. A symbol may be saved without one, and a word with no label
 * cannot be shown, announced or spoken, so it is no use either as a suggestion or as context.
 * @param {string} label - The label to check.
 * @returns {boolean}
 */
function hasLabel (label: string): boolean {
  return label.trim().length > 0;
}

/**
 * Build the payload for a seeded word the same way a palette cell does. A composition that is
 * a single number is a dictionary id, so the entry's own composition is used when it has one.
 * A composition built from parts is used as it stands and belongs to no dictionary entry.
 * @param {SymbolCompositionType} composition - The composition, as listed in `SEED_STARTERS`.
 * @param {string} label - The label to show.
 * @returns {SymbolEncodingType}
 */
function seedPayload (composition: SymbolCompositionType, label: string): SymbolEncodingType {
  const symbolId = normalizeComposition(composition);
  const symbol = typeof symbolId === "number"
    ? findSymbolById(symbolId)
    : undefined;
  return {
    label,
    composition: symbol?.composition ?? composition,
    userSelectedSymbolId: typeof symbolId === "number" ? symbolId : undefined,
    modifierInfo: []
  };
}

/**
 * Tally the labels that came next in past messages.
 *
 * With an empty `context` the tally is of the first label of each message. Otherwise it is of
 * every label that directly followed that run of labels, wherever it occurred in a message.
 * @param {string[][]} messages - The labels of each past message, oldest first.
 * @param {string[]} context - The labels that must precede the counted label.
 * @returns {Map<string, LabelTally>}
 */
function tallyFollowers (messages: string[][], context: string[]): Map<string, LabelTally> {
  const tallies = new Map<string, LabelTally>();
  const record = (label: string, messageIndex: number): void => {
    const tally = tallies.get(label);
    tallies.set(label, { count: (tally?.count ?? 0) + 1, lastUsedAt: messageIndex });
  };

  messages.forEach((labels, messageIndex) => {
    if (context.length === 0) {
      if (labels.length > 0) {
        record(labels[0], messageIndex);
      }
      return;
    }
    for (let index = context.length; index < labels.length; index++) {
      const precedingLabels = labels.slice(index - context.length, index);
      if (precedingLabels.every((label, offset) => label === context[offset])) {
        record(labels[index], messageIndex);
      }
    }
  });
  return tallies;
}

/**
 * Tally every label used in past messages, regardless of what came before it.
 * @param {string[][]} messages - The labels of each past message, oldest first.
 * @returns {Map<string, LabelTally>}
 */
function tallyAll (messages: string[][]): Map<string, LabelTally> {
  const tallies = new Map<string, LabelTally>();
  messages.forEach((labels, messageIndex) => {
    labels.forEach((label) => {
      const tally = tallies.get(label);
      tallies.set(label, { count: (tally?.count ?? 0) + 1, lastUsedAt: messageIndex });
    });
  });
  return tallies;
}

/**
 * Order a tally, most used first and most recently used among equals.
 * A tally contains { count, lastUsedAt }. Sort using two-step criteria:
 * 1. Highest count first. Words that followed the context most often win.
 * 2. If two words have the exact same count, it looks at lastUsedAt. The word that was
 * used in the most recent message wins.
 * @param {Map<string, LabelTally>} tallies - The tallied labels.
 * @returns {string[]}
 */
function rankLabels (tallies: Map<string, LabelTally>): string[] {
  return [...tallies.entries()]
    .sort(([, first], [, second]) => second.count - first.count || second.lastUsedAt - first.lastUsedAt)
    .map(([label]) => label);
}

/**
 * The past messages worth predicting from: those with at least one labelled symbol, oldest
 * first. A record can hold a translation without the message it came from, which has no words
 * to predict from.
 * @returns {SymbolEncodingType[][]}
 */
function loggedMessages (): SymbolEncodingType[][] {
  return readMessageLog()
    .map((record) => record.payloads.filter((payload) => hasLabel(payload.label)))
    .filter((payloads) => payloads.length > 0);
}

/**
 * Whether to query a model for word suggestions. Returns true when all of these are true:
 * 1. `enableModelQuery` is enabled.
 * 2. There is at least one model available.
 * 3. The config has prompts for the UI language.
 * @returns {boolean}
 */
export function isModelTierActive (): boolean {
  const config = adaptivePaletteGlobals.config.wordPrediction;
  return config.enableModelQuery && adaptivePaletteGlobals.models.length > 0 &&
    promptsFor(config, languageSignal.value) !== undefined;
}

/**
 * Predict the words most likely to come next in the message being composed.
 *
 * The ranking widens until it has enough suggestions: labels that followed the last two
 * labels of the message, then those that followed the last one, then the labels used most
 * often overall. An empty message is answered with the words the user usually opens with, or
 * with the seeded starters while no message has been saved yet.
 *
 * Each suggestion is returned in the form it was last used, so a symbol saved with an
 * indicator or a modifier is predicted with them applied.
 * @param {string[]} currentLabels - The labels in the message so far, up to the caret.
 * @param {number} numSuggestions - The most suggestions to return.
 * @returns {SymbolEncodingType[]} - The suggestions, most likely first. May be empty.
 */
export function predictNext (currentLabels: string[], numSuggestions: number): SymbolEncodingType[] {
  if (numSuggestions <= 0) {
    return [];
  }
  const messages = loggedMessages();
  const contextLabels = currentLabels.filter(hasLabel);

  if (messages.length === 0) {
    return contextLabels.length === 0
      ? SEED_STARTERS.slice(0, numSuggestions).map(({ label, composition }) => seedPayload(composition, label))
      : [];
  }

  // The most recent payload for a label carries the indicators and modifiers it was last
  // used with, which is the form to predict it in.
  const payloadByLabel = new Map<string, SymbolEncodingType>();
  messages.forEach((payloads) => payloads.forEach((payload) => payloadByLabel.set(payload.label, payload)));
  const labelsPerMessage = messages.map((payloads) => payloads.map((payload) => payload.label));

  // With a model suggestions count, the tier 3 (the words used most often) stops filling slots.
  const frequencyTier = isModelTierActive() ? [] : [tallyAll(labelsPerMessage)];
  const tiers = contextLabels.length === 0
    ? [tallyFollowers(labelsPerMessage, [])]
    : [
      ...CONTEXT_LENGTHS
        .filter((length) => length <= contextLabels.length)
        .map((length) => tallyFollowers(labelsPerMessage, contextLabels.slice(-length))),
      ...frequencyTier
    ];

  // Don't suggest the word that is already there.
  const alreadySuggested = new Set<string>(contextLabels.slice(-1));
  const suggestions: SymbolEncodingType[] = [];
  for (const tier of tiers) {
    for (const label of rankLabels(tier)) {
      if (suggestions.length === numSuggestions) {
        return suggestions;
      }
      const payload = payloadByLabel.get(label);
      if (payload && !alreadySuggested.has(label)) {
        alreadySuggested.add(label);
        suggestions.push(payload);
      }
    }
  }
  return suggestions;
}

/**
 * How often words suggested by the model found a matched symbol and how often they are dropped over
 * a session. A high drop rate is the evidence for adding a cleverer way of matching a word to a symbol.
 */
export const wordPredictionStats = {
  returned: 0,
  resolved: 0,
  byRung: { history: 0, exactGloss: 0, wordInGloss: 0, dropped: 0 } as Record<ResolutionRungType, number>,
  reset (): void {
    wordPredictionStats.returned = 0;
    wordPredictionStats.resolved = 0;
    wordPredictionStats.byRung = { history: 0, exactGloss: 0, wordInGloss: 0, dropped: 0 };
  }
};

/**
 * Read the words out of a model reply: one per line, list markers and surrounding punctuation
 * stripped, lowercased, and duplicates dropped. A line ending in a colon is preamble ("Here
 * are the words:"), and a line of more than two words is not a word.
 * @param {string} content - The raw reply content.
 * @returns {string[]}
 */
export function parseModelWords (content: string): string[] {
  const words: string[] = [];
  const seen = new Set<string>();
  content.split("\n").forEach((line) => {
    const withoutMarker = replyLine(line);
    if (withoutMarker.endsWith(":")) {
      return;
    }
    const word = withoutMarker.replace(/^["'`]+|["'`.,!?;]+$/g, "").trim().toLowerCase();
    if (word.length === 0 || word.split(/\s+/).length > 2 || seen.has(word)) {
      return;
    }
    seen.add(word);
    words.push(word);
  });
  return words;
}

/**
 * Report how the words from one reply were resolved, and how they add up over the session.
 * @param {string[]} candidates - The words the ladder was run over.
 * @param {Record<ResolutionRungType, number>} rungs - How many words each step accounted for.
 * @param {string[]} dropped - The words no step matched.
 * @returns {void}
 */
function reportResolution (candidates: string[], rungs: Record<ResolutionRungType, number>, dropped: string[]): void {
  const resolved = candidates.length - dropped.length;
  wordPredictionStats.returned += candidates.length;
  wordPredictionStats.resolved += resolved;
  (Object.keys(rungs) as ResolutionRungType[]).forEach((rung) => {
    wordPredictionStats.byRung[rung] += rungs[rung];
  });
  const { returned: sessionReturned, resolved: sessionResolved } = wordPredictionStats;
  const sessionRate = sessionReturned === 0 ? 0 : Math.round((sessionResolved / sessionReturned) * 100);
  console.info(
    `word prediction: ${candidates.length} returned, ${resolved} resolved\n` +
    `  history ${rungs.history} | exact gloss ${rungs.exactGloss} | word in gloss ${rungs.wordInGloss}\n` +
    `  dropped: ${dropped.length === 0 ? "none" : dropped.join(", ")}\n` +
    `  session: ${sessionReturned} returned, ${sessionResolved} resolved (${sessionRate}%)`
  );
}

/*
 * Turns the model's words into symbols as the reply arrives. See `modelWordPicker()`.
 */
type ModelWordPickerType = {
  pick: (words: string[]) => SymbolEncodingType[],
  report: () => void
};

/**
 * Make a picker that turns the model's words into symbols for the empty slots, in the order the
 * model wrote them. A word already on screen is dropped, and so is one with no symbol. Words are
 * shown as they arrive, and a word on screen never moves, so they are not re-ranked.
 *
 * `pick` is given the words read so far each time a line of the reply arrives, and resolves only
 * the new ones. `report` logs how the words of the whole reply were resolved; call it once, when
 * the reply ends.
 * @param {string[]} excludedLabels - The labels not to suggest: those already in the suggestion
 *                                   row, and the last word at the caret.
 * @param {number} limit - The most payloads to return.
 * @returns {ModelWordPickerType} - `pick` takes the words read so far, most likely first, and
 *                                  returns the payloads so far, in order. May be empty.
 */
export function modelWordPicker (excludedLabels: string[], limit: number): ModelWordPickerType {
  const payloadByLabel = new Map<string, SymbolEncodingType>();
  loggedMessages().forEach((payloads) => payloads.forEach((payload) => {
    payloadByLabel.set(payload.label.toLowerCase(), payload);
  }));
  const excluded = new Set(excludedLabels.map((label) => label.toLowerCase()));
  const payloads: SymbolEncodingType[] = [];
  const rungs: Record<ResolutionRungType, number> = { history: 0, exactGloss: 0, wordInGloss: 0, dropped: 0 };
  const attempted: string[] = [];
  const dropped: string[] = [];
  let read = 0;
  const pick = (words: string[]): SymbolEncodingType[] => {
    // Resolving a word scans the whole Bliss vocabulary, so the words past the last slot are not resolved.
    while (read < words.length && payloads.length < limit) {
      const word = words[read];
      read += 1;
      if (excluded.has(word)) {
        continue;
      }
      attempted.push(word);
      const { payload, rung } = resolveWordPayload(word, payloadByLabel, languageSignal.value);
      rungs[rung] += 1;
      if (payload) {
        payloads.push(payload);
      } else {
        dropped.push(word);
      }
    }
    return [...payloads];
  };
  const report = (): void => {
    if (attempted.length > 0) {
      reportResolution(attempted, rungs, dropped);
    }
  };
  return { pick, report };
}

/**
 * Ask the model which words are most likely to come next.
 * @param {string} message - The message so far, as shown in the input area.
 * @param {number} numWords - How many words to ask for.
 * @param {AbortSignal} abortSignal - Optional signal to cancel the request when the user
 *                                changes the message the words were asked for.
 * @param {Function} onWords - Optional. Called with the words read so far, most likely first,
 *                             each time the model finishes a line.
 * @returns {Promise<string[]>} - The parsed words, most likely first. May be empty.
 */
export async function requestModelWords (
  message: string, numWords: number, abortSignal?: AbortSignal, onWords?: (words: string[]) => void
): Promise<string[]> {
  const config = adaptivePaletteGlobals.config.wordPrediction;
  const prompts = promptsFor(config, languageSignal.value);
  if (!config.enableModelQuery || !prompts) {
    throw new Error(t("predictionNotConfigured"));
  }
  const model = pickModel(config.model);
  const values = {
    message, numWords: String(numWords), attributes: attributesPromptText(), aboutMe: aboutMePromptText()
  };
  // Each line is judged on its own, so parsing the reply so far gives the start of what parsing
  // the whole reply gives.
  let written = "";
  const onLine = onWords && ((line: string): void => {
    written += `${line}\n`;
    onWords(parseModelWords(written));
  });
  const response = await queryChat(
    // Line-per-field: an empty `attributes` or `aboutMe` drops its line.
    renderPromptLines(prompts.userPrompt, values),
    model,
    renderTemplate(prompts.systemPrompt, values),
    abortSignal,
    onLine
  );
  const content = response.message.content || "";
  return parseModelWords(content);
}
