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

import type { BlissOptions } from "bliss-svg-builder";
import { BlissSVGBuilder } from "bliss-svg-builder";
import type { BlissSymbolEntry, SymbolCompositionType, MatchType } from "../index.d";
import type { Language } from "../i18n/I18n";
import { adaptivePaletteGlobals } from "../state/GlobalData";

// Ranges and list for all the indicator symbols.  The range values are the
// minimum and maximum ID.
const indicatorIds = {
  range1: [81, 99],       // bciAvId 8993-9011
  range2: [904, 916],     // bciAvId 24667-24679
  range3: [5996, 5998],   // bciAvId 28044-28046
  list: [902, 903, 928, 992, 6436, 6439]  // bciAvId 24665, 28043, 24807, 25458, 16436, 16439
};

// Indicators that carry meaning rather than grammar, kept on the parts of a word (Fundamental
// Rules of Blissymbolics §7.0; see docs/ComposeWords.md).
export const SEMANTIC_INDICATORS = [97, 6436]; // thing, abstract

// Lists of modifier symbols
// Note: These may be relevant to strategies since there is some overlap, e.g.,
// Semantic and Grammatical strategies.
const modifierIds = {
  // group of, intensity, without, opposite, generalization, part of, ago, now, future, same as, not
  semantic: [368, 401, 449, 486, 348, 502, 112, 474, 648, 578, 2088],
  // more, most, belongs to
  grammatical: [937, 968, 160],
  // similar to, looks like, sounds like
  conceptTransforming: [2404, 2405, 2406],
  // range of the index numerals from 0 through 9. NOTE THIS IS A RANGE.
  numericRange: [19, 28],
  // metaphor, Blissname, slang, coarse slang
  signalling: [444, 753, 970, 971],
  // feels like, smells like, tastes like: modifiers made of more than one symbol
  multiSymbol: [[2404, "/", 374], [2404, "/", 473], [2404, "/", 642]]
};

// The combine marker: one at each end of a word the user invented (Fundamental Rules §6.5.4.5).
export const COMBINE_MARKER_ID = 233;

/**
 * Parses a Blissary SVG builder string into a composition array.
 * 
 * Handled Tokens:
 * - Symbol IDs: "B" followed by digits (e.g., "B123"). These are parsed into numbers.
 * - Kerning Codes: "AK:" or "RK:" followed by digits/negatives (e.g., "AK:-10"). Kept as strings.
 * - Letter Codes: "X" followed by one or more Unicode letters (e.g., "XA", "Xα", "XDEU"). Kept as strings.
 * - Separators: "/", "//", ";", and ";;". Kept as strings.
 * - Head marker: "^" after a symbol ID (e.g., "B86^") marks the head character. Kept as a string.
 * - Code option: ":" and a number after a symbol ID (e.g., "B99:-1"). Becomes ":" and the
 *   number: "B99:-1" gives [99, ":", -1].
 * 
 * Validation:
 * The string must be entirely composed of valid tokens. If the string is empty, 
 * or if it contains any unrecognized garbage characters (e.g., "asdffr;B12"), 
 * the function returns an empty array.
 * 
 * @param {string} bstr - The raw SVG builder sequence (e.g., "B12//B34;;AK:-10/Xα").
 * @returns {SymbolCompositionType} An array of parsed tokens (numbers for IDs, strings for the rest).
 *                                  Returns [] if the input is empty or invalid.
 */
export function bstrToComposition(bstr: string): SymbolCompositionType {
  // Return empty array for empty strings or falsy inputs
  if (!bstr) {
    return [];
  }

  // One token. A head marker and a code option belong to the "B<id>" before them. A letter code
  // stops before a "B<digits>" or kerning code that follows it, as in "XaB12".
  const TOKEN = String.raw`\/\/|\/|;;|;|[AR]K:-?\d+|X(?:(?!B\d|[AR]K:)\p{L})+|B\d+\^?(?::-?\d+)?`;

  // VALIDATOR: Asserts the ENTIRE string (^ to $) is composed of 1 or more valid tokens.
  // If there are any unrecognized characters (like "asdffr"), it fails validation.
  if (!new RegExp(`^(?:${TOKEN})+$`, "u").test(bstr)) {
    return [];
  }

  // TOKENIZER: Extracts the valid tokens sequentially.
  const tokens = bstr.match(new RegExp(TOKEN, "gu")) || [];

  return tokens.flatMap((token) => {
    // "B<id>", with its head marker or code option: "B99:-1" gives [99, ":", -1]
    const symbol = /^B(\d+)(\^)?(?::(-?\d+))?$/.exec(token);
    if (symbol) {
      const [, id, head, option] = symbol;
      return [
        parseInt(id, 10),
        ...(head ? ["^"] : []),
        ...(option === undefined ? [] : [":", parseInt(option, 10)])
      ];
    }

    // Otherwise, keep the token as a string (Kern codes, Letter codes and Separators)
    return [token];
  });
}

/**
 * Convert the given `SymbolCompositionType` to a SVG builder code string.  Each
 * ID integer is converted to `"B<id>"`, except a code option's number after ":",
 * which is written as it is. String separators are kept as-is.
 * @param {SymbolCompositionType} id - The SymbolCompositionType to convert (IDs).
 * @return {String} - The concatenation of the builder codes and separators,
 *                    e.g., "B106/B12".
 */
export function compositionToBstr (id: SymbolCompositionType): string {
  const toToken = (item: number | string, index: number, items: (number | string)[]): string => {
    if (typeof item !== "number" || isOptionValue(items, index)) {
      return String(item);
    }
    // A composite (word) expands to its own composition, which holds characters only. A
    // character, or an unknown id, uses the builder's "B<id>" code.
    const symbol = findSymbolById(item);
    return symbol && !symbol.isCharacter
      ? compositionToBstr(symbol.composition as SymbolCompositionType)
      : "B" + item;
  };

  const bstr = typeof id === "number" ? toToken(id, 0, [id]) : id.map(toToken).join("");
  // Words joined together each bring their own head marker. The builder takes one head only, so
  // with more than one it is left to choose.
  return (bstr.match(/\^/g) || []).length > 1 ? bstr.replaceAll("^", "") : bstr;
}

/**
 * Whether the item at this index is a code option's number, as -1 in [99, ":", -1], and not a
 * symbol id.
 * @param {(number|string)[]} items - A composition.
 * @param {number} index - The item's index.
 * @return {boolean}
 */
export function isOptionValue (items: (number|string)[], index: number): boolean {
  return items[index - 1] === ":";
}

/*
 * Evaluate if the given integer matches the ID of one of the
 * indicator symbols.
 * @param {number} id - The ID of a symbol
 * @return {boolean}
 */
export function isIndicator (id: number): boolean {
  return (
    (id >= indicatorIds.range1[0] && id <= indicatorIds.range1[1]) ||
    (id >= indicatorIds.range2[0] && id <= indicatorIds.range2[1]) ||
    (id >= indicatorIds.range3[0] && id <= indicatorIds.range3[1]) ||
    indicatorIds.list.includes(id)
  );
}

/*
 * Function to check for one or more indicators in the array form of a
 * SymbolCompositionType.  If a single ID is passed in, the result is an empty
 * array.
 * @param {SymbolCompositionType} id - The array form of a SymbolCompositionType is a mixture
 *                           of integers and strings.
 * @return {Array} - the positions of the indicator(s).  An empty array is
 *                   returned if there are no indicators.
 */
export function findIndicators (id: SymbolCompositionType): number[] {
  const positions: number[] = [];
  if (id.constructor === Array) {
    id.forEach((item, index) => {
      if (typeof item === "number" && isIndicator(item) && !isOptionValue(id, index)) {
        positions.push(index);
      }
    });
  }
  return positions;
}

/**
 * The positions of the indicators attached to the word's classifier. Indicators on
 * specifiers or other inner parts of the word are not included and stay intact when
 * the word's indicator is edited or removed.
 * @param {SymbolCompositionType} composition - The word's composition.
 * @return {number[]} - The positions of the classifier's indicators, or an empty array when
 *                      the classifier has none.
 */
export function findWordIndicators (composition: SymbolCompositionType): number[] {
  if (!Array.isArray(composition)) {
    return [];
  }
  const positions = findIndicators(composition);
  const onClassifier: number[] = [];
  for (let index = findClassifierFromLeft(composition) + 1;
    (composition[index] === ";" || composition[index] === ";;") && positions.includes(index + 1);
    index += composition[index + 2] === ":" ? 4 : 2) {
    onClassifier.push(index + 1);
  }
  return onClassifier;
}

/*
 * Evaluate if the given integer matches the ID of one of the
 * modifier symbols.
 * @param {number} id - The ID of a symbol
 * @return {boolean}
 */
export function isModifier (id: number): boolean {
  return (
    modifierIds.semantic.includes(id) ||
    modifierIds.grammatical.includes(id) ||
    modifierIds.conceptTransforming.includes(id) ||
    (id >= modifierIds.numericRange[0] && id <= modifierIds.numericRange[1]) ||
    modifierIds.signalling.includes(id)
  );
}

/*
 * Find the position of the first non-modifier symbol starting from left.  This
 * should be a classifier symbol.  If the single number form of a SymbolCompositionType is
 * provided, then 0 (zero) is returned.  If the entire sequence of symbols has
 * been processed, and none are left, then 0 (zero) is returned.
 * A combine marker at the start is passed over like a prefix modifier.
 * If a unique head marker "^" is present, it identifies the classifier directly.
 * @param {SymbolCompositionType} id - The array form of a SymbolCompositionType is a mixture
 *                           of integers and strings.
 * @return {number} - the index of the symbol just after the last modifier.
 */
export function findClassifierFromLeft (id: SymbolCompositionType): number {
  let rightMost = 0;
  if (id.constructor === Array) {
    // A unique head marker "^" explicitly marks the classifier character.
    const headPositions: number[] = [];
    id.forEach((item, index) => {
      if (item === "^") {
        headPositions.push(index);
      }
    });
    if (headPositions.length === 1) {
      let headIndex = headPositions[0] - 1;
      while (headIndex > 0 && id[headIndex - 1] !== "/" && id[headIndex - 1] !== "//") {
        headIndex--;
      }
      return Math.max(0, headIndex);
    }

    // Prefix modifiers are a sequence of an ID followed by the "/" separator.
    // Examine symbols until a non-modifer symbol is found, advancing the index
    // by 2, or past the whole of a multi-symbol modifier.
    for (let index = 0; index < id.length; index += 2) {
      const item = id[index];
      const sequence = modifierIds.multiSymbol.find(
        (parts) => parts.every((part, offset) => id[index + offset] === part)
      );
      if (sequence) {
        rightMost = index + sequence.length + 1;
        index += sequence.length - 1;
      }
      else if (typeof item === "number") {
        if ((isModifier(item) || item === COMBINE_MARKER_ID) && id[index + 1] !== ";" && id[index + 1] !== ";;") {
          rightMost = index + 2;
        }
        else {
          break;
        }
      }
    }
    if (rightMost >= id.length) {
      rightMost = 0;
    }
  }
  return rightMost;
}

// The dictionary by id. `adaptivePaletteGlobals.symbols` is never replaced, so this is built once.
const symbolsById = new Map(adaptivePaletteGlobals.symbols.map((symbol) => [symbol.id, symbol]));

/**
 * The dictionary entry with this id.
 * @param {number} id - The symbol's id.
 * @return {BlissSymbolEntry | undefined} - The entry, or `undefined` if there is no such id.
 */
export function findSymbolById (id: number): BlissSymbolEntry | undefined {
  return symbolsById.get(id);
}

/**
 * Utility function to find symbol information by BCI-AV-ID (user-facing lookup).
 *
 * @param {number} bciAvId - The BCI-AV-ID to search for
 * @return {Object} - The full information about the given BCI-AV-ID, or
 *                    `undefined` if there is no such ID.
 */
export function findSymbolByBciAvId (bciAvId: number) {
  return adaptivePaletteGlobals.symbols.find(
    symbol => symbol.bciAvId === bciAvId
  );
}

/**
 * An entry's gloss in a language. An entry with no gloss in that language gives its English one.
 * @param {BlissSymbolEntry} entry - The dictionary entry.
 * @param {Language} language - The language wanted.
 * @returns {string}
 */
export function glossFor (entry: BlissSymbolEntry, language: Language): string {
  return language === "sv" ? entry.glossSv ?? entry.gloss : entry.gloss;
}

/**
 * Finds symbols for a given label/gloss. The data structure searched is the
 * global symbol structure in `adaptivePaletteGlobals.symbols`.
 *
 * The label is compared to each gloss in the given language, where a match is either an exact
 * match, or the label as a whole word: no letter, digit or underscore just before or after it.
 * `\b` is not used because it treats "å", "ä" and "ö" as non-letters.
 *
 * @param {string} label - The label to use to search for matches in the gloss.
 * @param {Language} language - The language of the glosses to search.
 * @returns {Array} An array of objects whose gloss matches the given label:
 *                  { id, label, composition }, or an empty
 *                  array if no symbol is found for the label.
 */
export function findSymbolByGloss(label: string, language: Language): MatchType[] {
  const matches: MatchType[] = [];
  // Search only if there is text to base the search on.
  if (label.trim().length !== 0) {
    // Escape special characters in the label.
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const wordMatch = new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, "u");
    for (const oneSymbolEntry of adaptivePaletteGlobals.symbols) {
      const gloss = glossFor(oneSymbolEntry, language);
      // Try an exact match or a word match
      if (label === gloss || wordMatch.test(gloss)) {
        matches.push({
          id: oneSymbolEntry.id,
          bciAvId: oneSymbolEntry.bciAvId,
          label: gloss,
          composition: oneSymbolEntry.composition
        });
      }
    }
  }
  return matches;
}

/**
 * The builder options for the given composition:
 * 1. A lone indicator has no symbol beneath, crop its bottom.
 * @param {SymbolCompositionType} composition - A ID (a number) or an array of IDs and
 *                           separators.
 * @return {BlissOptions} - The options, or `undefined` for the builder's defaults.
 */
function getSvgBuilderOptions (composition: SymbolCompositionType): BlissOptions | undefined {
  if (typeof composition === "number" && isIndicator(composition)) {
    return { "crop-bottom": 8 };
  }
  return undefined;
}

/**
 * Create and return the builder from a string based on the given
 * SymbolCompositionType. `BlissSVGBuilder` never throws for an unknown or
 * malformed code — it reports the problem via `builder.warnings` instead and
 * still returns a usable (empty-content) builder, so this always returns a
 * builder. Warnings are logged via `console.error` for diagnosis. Falls
 * back to an empty builder if the constructor itself throws (rare — e.g.
 * extremely long input).
 * @param {SymbolCompositionType} id - A ID (a number) or an array of
 *                           IDs and separators, e.g.
 *                           `[ 106, "/", 12 ]`
 * @param {String} color   - Optional. The colour of the strokes and letters, as a CSS colour.
 *                           The builder draws them black by default.
 * @return {BlissSVGBuilder} - The corresponding builder.
 */
function getSvgBuilder (composition: SymbolCompositionType, color?: string): BlissSVGBuilder {
  let builder: BlissSVGBuilder;
  const options = color === undefined ? getSvgBuilderOptions(composition) : { ...getSvgBuilderOptions(composition), color };
  try {
    builder = new BlissSVGBuilder(compositionToBstr(composition), options);
  } catch (err) {
    console.error(err);
    console.error(`Unknown composition = ${String(composition)}`);
    builder = new BlissSVGBuilder();
  }
  if (builder.warnings.length) {
    console.error(`Unknown composition = ${String(composition)}`);
    builder.warnings.forEach(warning => {
      console.error(`  - [${warning.code}] ${warning.message} (source: "${warning.source}")`);
    });
  }
  return builder;
}

/**
 * Get the SVG markup as a DOM element based on the given ID or array.
 *
 * @param {SymbolCompositionType} composition - A ID (a number) or an array of
 *                           IDs and separators, e.g.
 *                           `[ 106, "/", 12 ]`
 * @param {String} color   - Optional. The colour of the strokes and letters, as a CSS colour.
 * @return {Element} - The corresponding SVG markup.
 */
export function getSvgElement (composition: SymbolCompositionType, color?: string): SVGElement {
  return getSvgBuilder(composition, color).svgElement;
}
