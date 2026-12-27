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
import { BlissSVGBuilder } from "bliss-svg-builder";
import { initAdaptivePaletteGlobals } from "../core/InitGlobals";
import {
  compositionToBstr, bstrToComposition, isIndicator,
  findIndicators, findWordIndicators, isModifier, findClassifierFromLeft, findSymbolByBciAvId, findSymbolById,
  getSvgElement, findSymbolByGloss,
} from "./SvgUtils";

describe("SvgUtils", (): void => {
  const singleId = 823;                             // CONJ.
  const expectedString = "B823";

  const idArray = [ 106, "/", 12 ];                 // VERB+EN
  const expectedConcatenation = "B106/B12";

  const invalidId = 0;

  const mixedSeparatorsBstr = "B206;B81/RK:-2/B473/B457";
  const expectedMixedSeparatorsComposition = [
    206, ";", 81, "/", "RK:-2", "/", 473, "/", 457
  ];

  const abcBstr = "Xa/Xb/Xc";       // "a b c"
  const expectedAbcComposition = [ "Xa", "/", "Xb", "/", "Xc" ];

  const multiWordBstr = "B2505//B348/B81/B86";
  const expectedMultiWordComposition = [ 2505, "//", 348, "/", 81, "/", 86 ];

  const doubleSemicolonBStr = "B206;B81/RK:-2/B473/B457;;B5996;;B99";
  const expectedDoubleSemicolonComposition = [
    206, ";", 81, "/", "RK:-2", "/", 473, "/", 457, ";;", 5996, ";;", 99
  ];

  const hasAkKerningBStr = "B206;B81/AK:-2/B473/RK:-2/B457;;B5996";
  const hasAkKerningComposition = [
    206, ";", 81, "/", "AK:-2", "/", 473, "/", "RK:-2", "/", 457, ";;", 5996
  ];

  const indicatorId = 87;                            // "future action" indicator (bciAvId 8999)
  const nonIndicatorId = 105;                        // "action" word (bciAvId 12334)
  const modifierId = 24;                             // "5" (bciAvId 8515)
  const nonModifierId = 903;                         // "continuous" indicator (bciAvId 28043)

  const noHasNoModifiers = [ 449, "/", 401, "/", 401 ]; // IDs for bciAvId 15474, 14947

  // Gloss for symbol is "remove indicator".
  const twoWordIdString = "B634;B81//B348/B81/B86";
  const twoWordId = [ 634, ";", 81, "//", 348, "/", 81, "/", 86 ];

  beforeAll(async () => {
    await initAdaptivePaletteGlobals();
  });

  test("Create svg builder argument", (): void => {
    let result = compositionToBstr(singleId);
    expect(result).toBe(expectedString);

    result = compositionToBstr(idArray);
    expect(result).toBe(expectedConcatenation);
  });

  test("compositionToBstr expands a composite to its own composition", (): void => {
    // 1291 = "big, large", isCharacter: false, composition: [936, ";", 86]
    expect(compositionToBstr(1291)).toBe("B936;B86");

    // 1903 = "to know", isCharacter: false, composition: [412, ";", 81] -- mixed into
    // an array alongside character ids 449 and 401.
    expect(compositionToBstr([1903, "/", 449, "/", 401])).toBe("B412;B81/B449/B401");
  });

  test("Unknown id produces empty-ish SVG", (): void => {
    expect(() => { compositionToBstr(invalidId); }).not.toThrow();
    // invalidId=0 produces "B0" which BlissSVGBuilder doesn't recognize -- it now
    // always returns a builder (with a warning), rendering an empty <svg> rather
    // than nothing.
    expect(getSvgElement(invalidId)).toBeDefined();
  });

  test("Create a SymbolCompositionType from a Blissary SVG builder string", (): void => {
    expect(bstrToComposition(mixedSeparatorsBstr)).toEqual(expectedMixedSeparatorsComposition);
    expect(bstrToComposition(abcBstr)).toEqual(expectedAbcComposition);
    expect(bstrToComposition(multiWordBstr)).toEqual(expectedMultiWordComposition);
    expect(bstrToComposition(doubleSemicolonBStr)).toEqual(expectedDoubleSemicolonComposition);
    expect(bstrToComposition(hasAkKerningBStr)).toEqual(hasAkKerningComposition);
  });

  test("bstrToComposition() keeps a head marker as its own token", (): void => {
    expect(bstrToComposition("B490/B427;B86^")).toEqual([490, "/", 427, ";", 86, "^"]);
  });

  test("bstrToComposition() reads a multi-letter code and a code option", (): void => {
    expect(bstrToComposition("B243/XDEU")).toEqual([243, "/", "XDEU"]);
    expect(bstrToComposition("B2115;B99:-1")).toEqual([2115, ";", 99, ":", -1]);
  });

  test("bstrToComposition() keeps a letter code from swallowing the code after it", (): void => {
    expect(bstrToComposition("XaB12")).toEqual(["Xa", 12]);
    expect(bstrToComposition("B12/XaRK:-2")).toEqual([12, "/", "Xa", "RK:-2"]);
    expect(bstrToComposition("XPetter")).toEqual(["XPetter"]);
  });

  test("bstrToComposition() rejects a head marker or code option with no symbol before it", (): void => {
    expect(bstrToComposition("^")).toEqual([]);
    expect(bstrToComposition("B12/:5")).toEqual([]);
  });

  test("compositionToBstr() drops the head markers when there is more than one", (): void => {
    expect(compositionToBstr([653, "^", "/", 695])).toBe("B653^/B695");
    expect(compositionToBstr([653, "^", "/", 695, "/", 491, "^", "/", 356])).toBe("B653/B695/B491/B356");
  });

  test("findIndicators() skips a code option's number", (): void => {
    expect(findIndicators([2115, ";", 99, ":", 85])).toEqual([2]);
  });

  test("compositionToBstr() writes a code option's number without \"B\"", (): void => {
    expect(compositionToBstr([2115, ";", 99, ":", -1])).toBe("B2115;B99:-1");
    expect(compositionToBstr([99, ":", 3])).toBe("B99:3");
  });

  test("bstrToComposition() returns an empty array for unparsable input", (): void => {
    expect(bstrToComposition("asdffr;B1214343")).toEqual([]);
    expect(bstrToComposition("")).toEqual([]);
  });

  test("isIndicator() and isModifier() each recognise only their own ids", (): void => {
    expect(isIndicator(indicatorId)).toEqual(true);
    expect(isIndicator(nonIndicatorId)).toEqual(false);
    expect(isModifier(modifierId)).toEqual(true);
    expect(isModifier(nonModifierId)).toEqual(false);
  });

  test("isModifier() recognises \"same as\" and the concept-transforming modifiers", (): void => {
    // same as, similar to, looks like, sounds like
    [578, 2404, 2405, 2406].forEach((id) => expect(isModifier(id), `id ${id}`).toBe(true));
  });

  test("Find indicator positions", (): void => {
    // `expectedMixedSeparatorsComposition` contains an action indicator (id=81) over the first symbol.
    let indicatorPositions = findIndicators(expectedMixedSeparatorsComposition);
    expect(indicatorPositions.length).toEqual(1);
    expect(indicatorPositions).toEqual([2]);

    // `expectedAbcComposition` has no indicators.  `singleId` is a single number and has no indicators.
    indicatorPositions = findIndicators(expectedAbcComposition);
    expect(indicatorPositions.length).toEqual(0);
    indicatorPositions = findIndicators(singleId);
    expect(indicatorPositions.length).toEqual(0);
  });

  test("findWordIndicators() finds only the classifier's own indicators", (): void => {
    // On the classifier, past the combine marker: the thing indicator inside stays out.
    expect(findWordIndicators([233, "/", 428, ";", 84, "/", 428, ";", 97, "/", 148, "/", 233])).toEqual([4]);
    // On the classifier with a non-semantic indicator on a specifier ("let us, let's"): only the classifier's indicator is returned.
    expect(findWordIndicators([401, "/", 960, ";", 81, "/", 513, ";", 99, "/", 10])).toEqual([4]);
    // After the classifier indicator is removed, the specifier's indicator is not returned.
    expect(findWordIndicators([401, "/", 960, "/", 513, ";", 99, "/", 10])).toEqual([]);
    // None on the classifier: indicators on specifiers stay out, whether semantic or grammatical.
    expect(findWordIndicators([126, "/", 428, ";", 97, "/", 148])).toEqual([]);
    expect(findWordIndicators([122, "/", 548, ";", 84])).toEqual([]);
    expect(findWordIndicators([392, "/", 651, ";", 99, "/", 955])).toEqual([]);
    expect(findWordIndicators([392, "/", 548, ";", 97, "/", 666, ";", 99])).toEqual([]);
    // Multiple indicators stacked on the classifier ("to harness") and a code option on the classifier.
    expect(findWordIndicators([368, "/", 428, ";", 81, ";", 97, "/", 232])).toEqual([4, 6]);
    expect(findWordIndicators([2115, ";", 99, ":", -1, ";", 81])).toEqual([2, 6]);
    // Modifier symbol acting as classifier with its own indicator ("more", "enough").
    expect(findWordIndicators([937, ";", 86])).toEqual([2]);
    expect(findWordIndicators([449, "/", 937, ";", 86])).toEqual([4]);
    // Head marker marks the classifier when it is not the first symbol ("early").
    expect(findWordIndicators([158, "/", 655, ";", 86, "^"])).toEqual([4]);
    expect(findWordIndicators(singleId)).toEqual([]);
  });

  test("Find first symbol after a modifier", (): void => {
    // Prefix the `expectedMixedSeparatorsComposition` with the `modifierId` modifier.
    let modifiedRevive = [modifierId, "/", ...expectedMixedSeparatorsComposition];
    expect(findClassifierFromLeft(modifiedRevive)).toEqual(2);

    // Prefix again with two modifiers and a modifier suffix.
    modifiedRevive = [modifierId, "/", modifierId, "/", ...expectedMixedSeparatorsComposition, "/", modifierId];
    expect(findClassifierFromLeft(modifiedRevive)).toEqual(4);

    // A multi-symbol modifier, "feels like", is skipped whole, alone or after "without".
    expect(findClassifierFromLeft([2404, "/", 374, "/", 382])).toEqual(4);
    expect(findClassifierFromLeft([449, "/", 2404, "/", 374, "/", 382])).toEqual(6);

    // A combine marker at the start is passed over: the indicator goes on the classifier inside.
    expect(findClassifierFromLeft([233, "/", 126, "//", 449, "/", 640, "/", 233])).toEqual(2);

    // A modifier carrying an indicator is the classifier itself, not a prefix modifier.
    expect(findClassifierFromLeft([937, ";", 86])).toEqual(0);
    expect(findClassifierFromLeft([449, "/", 937, ";", 86])).toEqual(2);

    // A unique head marker identifies the classifier.
    expect(findClassifierFromLeft([158, "/", 655, ";", 86, "^"])).toEqual(2);
    expect(findClassifierFromLeft([117, "/", 513, "^"])).toEqual(2);

    // The original `expectedMixedSeparatorsComposition` has no modifiers; also a single id has no modifiers.
    expect(findClassifierFromLeft(expectedMixedSeparatorsComposition)).toEqual(0);
    expect(findClassifierFromLeft(singleId)).toEqual(0);

    // The symbol for "no" is made of all modifier symbols, but the negative sign
    // is the classifier, so `findClassifierFromLeft()` should return zero.
    expect(findClassifierFromLeft(noHasNoModifiers)).toEqual(0);
  });

  test("findSymbolByBciAvId() returns the entry, or undefined for an unknown id", (): void => {
    let actual = findSymbolByBciAvId(23409);   // CONJ. bciAvId
    expect(actual?.bciAvId).toBe(23409);

    // Passing an invalid BCI AV ID should return `undefined`
    actual = findSymbolByBciAvId(1);
    expect(actual).toEqual(undefined);
  });

  test("findSymbolById() returns the entry, or undefined for an unknown id", (): void => {
    // 1758 = "group (people)", composition: [368, "/", 513]
    expect(findSymbolById(1758)?.composition).toEqual([368, "/", 513]);
    expect(findSymbolById(invalidId)).toBeUndefined();
  });

  test("Composite symbol renders identically via bare id and its expanded composition", (): void => {
    // 1903 = "to know", isCharacter: false, composition: [412, ";", 81]
    expect(getSvgElement(1903).outerHTML).toBe(getSvgElement([412, ";", 81]).outerHTML);
  });

  test("A word indicator on an expanded composite draws as it did on the composite's alias", (): void => {
    // 1440 = "came", composition: [335, ";", 81, "/", 428], which already carries an indicator (81).
    BlissSVGBuilder.define({ "1440": { codeString: compositionToBstr(1440) } });
    expect(getSvgElement([1440, ";;", 92]).outerHTML).toBe(new BlissSVGBuilder("1440;;B92").svgElement.outerHTML);
  });

  test("getSvgBuilder logs console.error for an invalid id but still returns a builder", (): void => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const svgElement = getSvgElement(invalidId);

    expect(svgElement).toBeDefined();
    expect(svgElement).not.toBeNull();
    expect(consoleErrorSpy).toHaveBeenCalled();

    consoleErrorSpy.mockRestore();
  });

  test("Get SVG Element for single ID", (): void => {
    expect(getSvgElement(singleId)).toBeDefined();
  });

  test("Get SVG Element for invalid id", (): void => {
    // For invalid ids, getSvgBuilder always returns a builder with empty content.
    expect(getSvgElement(invalidId)).toBeDefined();
    expect(getSvgElement(invalidId)).not.toBeNull();
  });

  test("Get SVG Element for id array using slash, semi-colon, and kern codes", (): void => {
    expect(getSvgElement(expectedMixedSeparatorsComposition)).toBeDefined();
  });

  test("Get SVG Element for id array using double-slash code", (): void => {
    expect(getSvgElement(expectedMultiWordComposition)).toBeDefined();
  });

  test("Get SVG Element for id array using X code", (): void => {
    expect(getSvgElement(expectedAbcComposition)).toBeDefined();
  });

  test("Multiword using '//'", (): void => {
    expect(compositionToBstr(twoWordId)).toBe(twoWordIdString);
    expect(bstrToComposition(twoWordIdString)).toEqual(twoWordId);
  });

  test("Get SVG Element for composite symbol (isCharacter: false)", (): void => {
    // ID 1758 = "group (people)", isCharacter: false, composition: [368, "/", 513].
    // compositionToBstr() expands it to "B368/B513".
    const svgElement = getSvgElement(1758);
    expect(svgElement).toBeDefined();
    // Verify the SVG has actual content (not an empty <g>)
    expect(svgElement?.querySelector("path, use, rect, circle, line, polyline, polygon")).not.toBe(null);
  });
});

describe("findSymbolByGloss()", (): void => {

  // General search for "bark"
  const BARK = "bark";
  const expectedBarkResults = [
    {
      id: 3274,
      bciAvId: 22311,
      label: BARK,
      composition: [548, "/", 669 ],
    }, {
      id: 4168,
      bciAvId: 24020,
      label: "to bark, to woof",
      composition: [457, ";", 81, "/", 124 ],
    }
  ];
  // Search for the single symbol for male cousin.
  const MALE_COUSIN = "cousin (male)";
  const expectedCousionResults = [
    {
      id: 5066,
      bciAvId: 25279,
      label: MALE_COUSIN,
      composition: [607, "/", 479, "/", 11, "/", 500],
    }
  ];
  const NO_SUCH_GLOSS = "noSuchGloss";

  beforeAll(async () => {
    await initAdaptivePaletteGlobals();
  });

  test("Find multiple 'bark'", (): void => {
    expect(findSymbolByGloss(BARK, "en")).toStrictEqual(expectedBarkResults);
  });

  test("Find single male cousin", (): void => {
    expect(findSymbolByGloss(MALE_COUSIN, "en")).toStrictEqual(expectedCousionResults);
  });

  test("Search when no matching gloss", (): void => {
    expect(findSymbolByGloss(NO_SUCH_GLOSS, "en")).toStrictEqual([]);
  });

  // Regex metacharacters in the search term used to throw a SyntaxError.
  test("Search with regular expression metacharacters", (): void => {
    expect(findSymbolByGloss("bark (", "en")).toStrictEqual([]);
    expect(findSymbolByGloss("bark [", "en")).toStrictEqual([]);
    expect(findSymbolByGloss("bark \\", "en")).toStrictEqual([]);
    // "." is matched as a literal, not as "any character".
    expect(findSymbolByGloss("bar.", "en")).toStrictEqual([]);
  });

  test("searches the Swedish glosses, and finds a word that starts with a non-ASCII letter", (): void => {
    expect(findSymbolByGloss("äpple", "sv").map((match) => match.id)).toContain(131);
    expect(findSymbolByGloss("vatten", "sv").find((match) => match.id === 695)?.label).toBe("vatten, vätska");
    expect(findSymbolByGloss("vatten", "en")).toStrictEqual([]);
  });

  test("an entry with no Swedish gloss is searched by its English one", (): void => {
    expect(findSymbolByGloss("apostrophe", "sv").map((match) => match.id)).toContain(7);
  });

});
