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
import { screen, fireEvent } from "@testing-library/preact";

import { adaptivePaletteGlobals, changeEncodingContents, wordBuildSignal } from "../state/GlobalData";
import { initAdaptivePaletteGlobals } from "../core/InitGlobals";
import { setEditGuard } from "../core/MessageEdit";
import { renderCell, expectCellRendered } from "../testUtils/CellTestUtils";
import { ActionRemoveIndicatorCell } from "./ActionRemoveIndicatorCell";
import { mockedAnnounceIfEnabled, mockedSpeakUnavailable } from "../testUtils/SpeechUtilsMock";

vi.mock("../utils/SpeechUtils");

describe("ActionRemoveIndicatorCell", (): void => {

  const TEST_CELL_ID = "uuid-remove-indicator-cell";
  const testCell = {
    options: {
      "label": "remove indicator",
      "rowStart": 3,
      "rowSpan": 2,
      "columnStart": 2,
      "columnSpan": 1,
      "composition": [ 2505, "//", 348, "/", 81,  "/", 86 ]
    }
  };

  // The structure of these objects is what is added to or removed from the
  // `changeEncodingContents` signal value
  const blissWordNoIndicator = {
    label: "opposite",
    composition: 486     // ID for bciAvId 15927 (opposite)
  };
  const blissWordWithIndicator = {
    label: "don't know",
    composition: [ 412, ";", 81, "/", 2088 ]   // IDs for bciAvId 15162, 8993, 15733
  };
  const compositionAfterIndicatorRemoval = [ 412, "/", 2088 ];  // IDs for bciAvId 15162, 15733
  const blissWordWithIndicatorAndBaseLabel = {
    label: "helper",
    baseLabel: "help",
    composition: [ 382, ";", 97 ],
    indicatorId: 97,
    userSelectedSymbolId: 382
  };
  const blissWordIndicatorThenModifier = {
    label: "big helper",
    baseLabel: "help",
    composition: [ 368, "/", 382, ";", 97 ],
    indicatorId: 97,
    modifierInfo: [{ modifierId: [368], modifierGloss: "big", isPrepended: true }],
    userSelectedSymbolId: 382
  };

  beforeAll(async (): Promise<void> => {
    await initAdaptivePaletteGlobals();
  });

  beforeEach((): void => {
    adaptivePaletteGlobals.models = [];
  });

  afterEach((): void => {
    wordBuildSignal.value = null;
    setEditGuard(null);
  });

  test("is unavailable while the input area is empty", async (): Promise<void> => {

    renderCell(ActionRemoveIndicatorCell, TEST_CELL_ID, testCell.options);

    const removeIndicatorButton = await expectCellRendered(TEST_CELL_ID, testCell.options, "btn-command");

    // Check disabled state.  `changeEncodingContents` is initialized
    // with an empty array, hence there should be an `aria-disabled` attribute.
    expect(removeIndicatorButton).toHaveAttribute("aria-disabled", "true");
  });

  test("stays unavailable when the symbol has no indicator", async (): Promise<void> => {

    // Put a symbol into the `changeEncodingContents` that has no
    // indicator.  The rendered `ActionRemoveIndicatorCell` should remain
    // disabled since there is no indicator to remove.
    changeEncodingContents.value = {
      payloads: [blissWordNoIndicator],
      caretPosition: 0
    };
    renderCell(ActionRemoveIndicatorCell, TEST_CELL_ID, testCell.options);
    const removeIndicatorButton = await screen.findByRole("button", {name: testCell.options.label});
    expect(removeIndicatorButton).toBeVisible();
    expect(removeIndicatorButton).toBeValid();
    expect(removeIndicatorButton.id).toBe(TEST_CELL_ID);
    expect(removeIndicatorButton).toHaveAttribute("aria-disabled", "true");
  });

  test("is unavailable with a picture at the caret", async (): Promise<void> => {
    changeEncodingContents.value = {
      payloads: [{ label: "bread", picture: "/pictures/bread.jpg", modifierInfo: [] }],
      caretPosition: 0
    };

    renderCell(ActionRemoveIndicatorCell, TEST_CELL_ID, testCell.options);

    const button = await screen.findByRole("button", { name: testCell.options.label });
    expect(button).toHaveAttribute("aria-disabled", "true");
    changeEncodingContents.value = { payloads: [], caretPosition: -1 };
  });

  test("is unavailable while a word is being built, and a click leaves the input untouched", async (): Promise<void> => {
    changeEncodingContents.value = { payloads: [blissWordWithIndicator], caretPosition: 0 };
    wordBuildSignal.value = { message: { payloads: [], caretPosition: -1 }, combine: false };
    const before = JSON.stringify(changeEncodingContents.value);

    renderCell(ActionRemoveIndicatorCell, TEST_CELL_ID, testCell.options);

    const button = await screen.findByRole("button", { name: testCell.options.label });
    expect(button).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button);

    expect(JSON.stringify(changeEncodingContents.value)).toBe(before);
    expect(mockedSpeakUnavailable).toHaveBeenCalledWith(testCell.options.label);
    changeEncodingContents.value = { payloads: [], caretPosition: -1 };
  });

  test("becomes available once the symbol has an indicator", async (): Promise<void> => {

    // Add a symbol *with* an indicator and render the ActionIndicatorCell.
    // Copied, not pushed onto: what the signal holds is frozen once a click has published it.
    const contentsToModify = [...changeEncodingContents.value.payloads];
    contentsToModify.push(blissWordWithIndicator);
    changeEncodingContents.value = {
      payloads: contentsToModify,
      caretPosition: changeEncodingContents.value.caretPosition+1
    };
    renderCell(ActionRemoveIndicatorCell, TEST_CELL_ID, testCell.options);
    // Check that the ActionIndicatorCell/button is now enabled
    // since the last symbol in the encoding array has an indicator.
    const removeIndicatorButton = await screen.findByRole("button", {name: testCell.options.label});
    expect(removeIndicatorButton).toBeVisible();
    expect(removeIndicatorButton).toBeValid();
    expect(removeIndicatorButton.id).toBe(TEST_CELL_ID);
    expect(removeIndicatorButton).toHaveAttribute("aria-disabled", "false");
  });

  test("goes back to unavailable once the indicator is removed", async (): Promise<void> => {

    // Add two symbols, the last one with an indicator and render the
    // ActionIndicatorCell.
    // Copied, not pushed onto: what the signal holds is frozen once a click has published it.
    const contentsToModify = [...changeEncodingContents.value.payloads];
    contentsToModify.push(blissWordNoIndicator);
    contentsToModify.push(blissWordWithIndicator);
    changeEncodingContents.value = {
      payloads: contentsToModify,
      caretPosition: contentsToModify.length - 1
    };
    renderCell(ActionRemoveIndicatorCell, TEST_CELL_ID, testCell.options);

    // Check that the ActionIndicatorCell/button is now enabled since the last
    // symbol in the encoding array has an indicator.
    const removeIndicatorButton = await screen.findByRole("button", {name: testCell.options.label});
    expect(removeIndicatorButton).toHaveAttribute("aria-disabled", "false");

    // Remove the indicator from the last bliss-word and check that the
    // `ActionIndicatorCell` is now disabled, and that the last symbol no longer
    // has an indicator.
    fireEvent.click(removeIndicatorButton);
    expect(removeIndicatorButton).toHaveAttribute("aria-disabled", "true");
    const lastSymbol = changeEncodingContents.value.payloads[changeEncodingContents.value.payloads.length-1];
    expect(lastSymbol.composition).toStrictEqual(compositionAfterIndicatorRemoval);
  });

  test("restores the base label and drops the indicator", async (): Promise<void> => {
    changeEncodingContents.value = {
      payloads: [blissWordWithIndicatorAndBaseLabel],
      caretPosition: 0
    };
    renderCell(ActionRemoveIndicatorCell, TEST_CELL_ID, testCell.options);
    const removeIndicatorButton = await screen.findByRole("button", {name: testCell.options.label});
    expect(removeIndicatorButton).toHaveAttribute("aria-disabled", "false");

    fireEvent.click(removeIndicatorButton);

    const restored = changeEncodingContents.value.payloads[0];
    expect(restored.label).toBe("help");
    expect(restored.baseLabel).toBe("help");
    expect(restored.indicatorId).toBeUndefined();
    expect(restored.userSelectedSymbolId).toBe(382);
  });

  test("removes the indicator's code option along with it", async (): Promise<void> => {
    changeEncodingContents.value = {
      payloads: [{ label: "others", composition: [2115, ";", 99, ":", -1], userSelectedSymbolId: 2115, modifierInfo: [] }],
      caretPosition: 0
    };
    renderCell(ActionRemoveIndicatorCell, TEST_CELL_ID, testCell.options);
    fireEvent.click(await screen.findByRole("button", {name: testCell.options.label}));
    expect(changeEncodingContents.value.payloads[0].composition).toEqual([2115]);
  });

  test("removes only the classifier indicator and leaves specifier indicators intact across repeated clicks", async (): Promise<void> => {
    // "let us, let's": modifier 401, classifier 960 with action indicator 81, specifier 513 with plural indicator 99.
    changeEncodingContents.value = {
      payloads: [{
        label: "let us",
        composition: [401, "/", 960, ";", 81, "/", 513, ";", 99, "/", 10],
        userSelectedSymbolId: 1930,
        modifierInfo: []
      }],
      caretPosition: 0
    };
    renderCell(ActionRemoveIndicatorCell, TEST_CELL_ID, testCell.options);
    const removeIndicatorButton = await screen.findByRole("button", { name: testCell.options.label });
    expect(removeIndicatorButton).toHaveAttribute("aria-disabled", "false");

    // First click removes only the classifier's indicator.
    fireEvent.click(removeIndicatorButton);
    expect(changeEncodingContents.value.payloads[0].composition).toStrictEqual(
      [401, "/", 960, "/", 513, ";", 99, "/", 10]
    );
    expect(removeIndicatorButton).toHaveAttribute("aria-disabled", "true");

    // Second click must not remove the specifier's indicator.
    fireEvent.click(removeIndicatorButton);
    expect(changeEncodingContents.value.payloads[0].composition).toStrictEqual(
      [401, "/", 960, "/", 513, ";", 99, "/", 10]
    );
    expect(mockedSpeakUnavailable).toHaveBeenCalledWith(testCell.options.label);
  });

  test("is unavailable when only a specifier carries an indicator", async (): Promise<void> => {
    // "museum": classifier 392 has no indicator; specifier 651 carries plural indicator 99.
    changeEncodingContents.value = {
      payloads: [{
        label: "museum",
        composition: [392, "/", 651, ";", 99, "/", 955],
        userSelectedSymbolId: 2045,
        modifierInfo: []
      }],
      caretPosition: 0
    };
    renderCell(ActionRemoveIndicatorCell, TEST_CELL_ID, testCell.options);
    const removeIndicatorButton = await screen.findByRole("button", { name: testCell.options.label });
    expect(removeIndicatorButton).toHaveAttribute("aria-disabled", "true");

    fireEvent.click(removeIndicatorButton);
    expect(changeEncodingContents.value.payloads[0].composition).toStrictEqual([392, "/", 651, ";", 99, "/", 955]);
  });

  test("removes a double-semicolon separator along with the classifier indicator", async (): Promise<void> => {
    changeEncodingContents.value = {
      payloads: [{ label: "came", composition: [1440, ";;", 92], userSelectedSymbolId: 1440, modifierInfo: [] }],
      caretPosition: 0
    };
    renderCell(ActionRemoveIndicatorCell, TEST_CELL_ID, testCell.options);
    fireEvent.click(await screen.findByRole("button", { name: testCell.options.label }));
    expect(changeEncodingContents.value.payloads[0].composition).toEqual([1440]);
  });

  test("keeps the modifiers, joined to the base label", async (): Promise<void> => {
    changeEncodingContents.value = {
      payloads: [blissWordIndicatorThenModifier],
      caretPosition: 0
    };
    renderCell(ActionRemoveIndicatorCell, TEST_CELL_ID, testCell.options);
    const removeIndicatorButton = await screen.findByRole("button", {name: testCell.options.label});
    expect(removeIndicatorButton).toHaveAttribute("aria-disabled", "false");

    fireEvent.click(removeIndicatorButton);

    const restored = changeEncodingContents.value.payloads[0];
    expect(restored.label).toBe("big help");
    expect(restored.baseLabel).toBe("help");
    expect(restored.indicatorId).toBeUndefined();
  });

  test("clicking while unavailable leaves the input untouched and is announced", async (): Promise<void> => {
    changeEncodingContents.value = {
      payloads: [{ label: "building", composition: 392 }],
      caretPosition: 0
    };
    const before = JSON.stringify(changeEncodingContents.value);

    renderCell(ActionRemoveIndicatorCell, TEST_CELL_ID, testCell.options);

    const button = await screen.findByRole("button", { name: testCell.options.label });
    expect(button).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button);

    expect(JSON.stringify(changeEncodingContents.value)).toBe(before);
    // The button keeps `aria-disabled` rather than `disabled`, so it can be focused and
    // activated. Speech is the main feedback channel and must not go silent.
    expect(mockedSpeakUnavailable).toHaveBeenCalledWith(testCell.options.label);
  });

  // Removing the indicator restores `baseLabel`, which is the user's own text, so the mark goes.
  test("clears the AI mark when the indicator is removed", async (): Promise<void> => {
    changeEncodingContents.value = {
      payloads: [{ ...blissWordWithIndicatorAndBaseLabel, isAiLabel: true }],
      caretPosition: 0
    };
    renderCell(ActionRemoveIndicatorCell, TEST_CELL_ID, testCell.options);
    const removeIndicatorButton = await screen.findByRole("button", { name: testCell.options.label });
    fireEvent.click(removeIndicatorButton);

    const restored = changeEncodingContents.value.payloads[0];
    expect(restored.label).toBe("help");
    expect(restored.isAiLabel).toBeFalsy();
  });

  // The guard holds the edit to ask whether it may discard the user's sentences. Naming the new
  // label would name a word that is nowhere in the message.
  test("an edit the guard holds is announced with the old label", async (): Promise<void> => {
    changeEncodingContents.value = { payloads: [blissWordWithIndicatorAndBaseLabel], caretPosition: 0 };
    renderCell(ActionRemoveIndicatorCell, TEST_CELL_ID, testCell.options);
    const button = await screen.findByRole("button", { name: testCell.options.label });
    setEditGuard(() => true);
    fireEvent.click(button);

    expect(mockedAnnounceIfEnabled).toHaveBeenCalledWith(`helper, ${testCell.options.label}`);
    expect(changeEncodingContents.value.payloads[0].label).toBe("helper");
  });
});
