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
import { cleanup, render, screen } from "@testing-library/preact";
import { html } from "htm/preact";

import type { JsonPaletteType } from "../index.d";
import { initAdaptivePaletteGlobals } from "../core/InitGlobals";
import { setTestConfig } from "../testUtils/TestConfig";
import { adaptivePaletteGlobals, wordBuildSignal } from "../state/GlobalData";
import { languageSignal } from "../i18n/I18n";
import { mockedAnnounceIfEnabled } from "../testUtils/SpeechUtilsMock";
import { Palette } from "./Palette";

vi.mock("../utils/SpeechUtils");

describe("Palette", (): void => {

  // The test palette defines three cells, but they collectively define a
  // palette of four rows and six columns.
  const testPalette = {
    "name": "Test Palette",
    "cells": {
      "firstCell": {
        "type": "ActionCodeCell",
        "options": {
          "label": "First Cell",
          "composition": [
            652,
            "/",
            646
          ],   // IDsfor bciAvIds 17720, 17697
          "rowStart": 3,
          "rowSpan": 1,
          "columnStart": 3,
          "columnSpan": 1
        }
      },
      "secondCell": {
        "type": "ActionCodeCell",
        "options": {
          "label": "Second Cell",
          "composition": 823,
          "rowStart": 3,
          "rowSpan": 1,
          "columnStart": 4,
          "columnSpan": 1
        }
      },
      "thirdCell": {
        "type": "ActionCodeCell",
        "options": {
          "label": "Third Cell",
          "composition": [
            1028,
            "/",
            106
          ],   // IDsfor bciAvIds 25554, 12335
          "rowStart": 3,
          "rowSpan": 1,
          "columnStart": 5,
          "columnSpan": 1
        }
      }
    }
  };
  const NUM_CELLS = Object.keys(testPalette.cells).length;

  beforeAll(async (): Promise<void> => {
    await initAdaptivePaletteGlobals();
  });

  test("Render palette", async(): Promise<void> => {

    // render() the palette and then wait until its first cell is available to
    // ensure that the entire palette is in the DOM.
    render(html`<${Palette} json=${testPalette}/>`);
    const firstCell = await screen.findByText("First Cell");
    expect(firstCell).toBeInTheDocument();

    const paletteElement = document.querySelector("div.paletteContainer") as HTMLElement;
    if (!paletteElement) {
      throw new Error("Palette element with class 'paletteContainer' not found in the DOM");
    }

    expect(paletteElement).toBeVisible();
    expect(paletteElement).toBeValid();
    // The labels are English, so a screen reader reads them so.
    expect(paletteElement.lang).toBe("en");

    // There should be 6 columns in the grid and NUM_CELLS children.
    expect(paletteElement.style["grid-template-columns" as keyof typeof paletteElement.style]).toBe("repeat(5, minmax(0px, 1fr))");
    expect(paletteElement.childNodes.length).toBe(NUM_CELLS);
  });

  // Both flags mark a cell whose feature may be unavailable: the command bar's "Msg Style"
  // button and the input area's "Make Sentences" button carry them in the palette JSON.
  describe("a cell whose feature can be unavailable", (): void => {

    // The flagged cell sits between the other two, so its column is the one that has to
    // collapse for the row to close up.
    const paletteFlagging = (flags: object): JsonPaletteType => ({
      "name": "Feature Palette",
      "cells": {
        "plainCell": {
          "type": "ActionCodeCell",
          "options": {
            "label": "Plain Cell", "composition": 823,
            "rowStart": 1, "rowSpan": 1, "columnStart": 1, "columnSpan": 1
          }
        },
        "featureCell": {
          "type": "ActionCodeCell",
          "options": {
            "label": "Feature Cell", "composition": 823, ...flags,
            "rowStart": 1, "rowSpan": 1, "columnStart": 2, "columnSpan": 1
          }
        },
        "lastCell": {
          "type": "ActionCodeCell",
          "options": {
            "label": "Last Cell", "composition": 823,
            "rowStart": 1, "rowSpan": 1, "columnStart": 3, "columnSpan": 1
          }
        }
      }
    });

    const gridColumns = (container: Element): string => {
      const paletteElement = container.querySelector("div.paletteContainer") as HTMLElement;
      return paletteElement.style["grid-template-columns" as keyof typeof paletteElement.style] as string;
    };

    afterEach((): void => {
      adaptivePaletteGlobals.models = [];
      wordBuildSignal.value = null;
    });

    test("flagged `buildingWord: true` is shown only while a word is being built", async (): Promise<void> => {
      const { container } = render(html`<${Palette} json=${paletteFlagging({ buildingWord: true })}/>`);
      await screen.findByText("Last Cell");
      expect(screen.queryByText("Feature Cell")).toBeNull();
      expect(gridColumns(container)).toBe("minmax(0px, 1fr) 0fr minmax(0px, 1fr)");

      wordBuildSignal.value = { message: { payloads: [], caretPosition: -1 }, combine: false };

      expect(await screen.findByText("Feature Cell")).toBeInTheDocument();
    });

    test("flagged `buildingWord: false` is left out while a word is being built", async (): Promise<void> => {
      wordBuildSignal.value = { message: { payloads: [], caretPosition: -1 }, combine: false };
      render(html`<${Palette} json=${paletteFlagging({ buildingWord: false })}/>`);
      await screen.findByText("Last Cell");
      expect(screen.queryByText("Feature Cell")).toBeNull();
    });

    test("flagged `requiresModel` is left out with no model, and its column collapses", async (): Promise<void> => {
      adaptivePaletteGlobals.models = [];

      const { container } = render(html`<${Palette} json=${paletteFlagging({ requiresModel: true })}/>`);
      await screen.findByText("Last Cell");

      expect(screen.queryByText("Feature Cell")).toBeNull();
      expect(gridColumns(container)).toBe("minmax(0px, 1fr) 0fr minmax(0px, 1fr)");
    });

    test("flagged `requiresModel` is rendered as usual when a model is available", async (): Promise<void> => {
      adaptivePaletteGlobals.models = ["phony-model:12b"];

      const { container } = render(html`<${Palette} json=${paletteFlagging({ requiresModel: true })}/>`);

      expect(await screen.findByText("Feature Cell")).toBeInTheDocument();
      expect(gridColumns(container)).toBe("repeat(3, minmax(0px, 1fr))");
    });

    test("flagged `requiresConfig` is left out when its config section is missing", async (): Promise<void> => {
      adaptivePaletteGlobals.models = ["phony-model:12b"];
      // The default config has no `telegraphicTranslation` section.
      setTestConfig();

      const palette = paletteFlagging({ requiresConfig: "telegraphicTranslation" });
      const { container } = render(html`<${Palette} json=${palette}/>`);
      await screen.findByText("Last Cell");

      expect(screen.queryByText("Feature Cell")).toBeNull();
      expect(gridColumns(container)).toBe("minmax(0px, 1fr) 0fr minmax(0px, 1fr)");
    });
  });

  describe("a PaletteInclude cell", (): void => {

    const symbolCell = (label: string, rowStart: number, columnStart: number): object => ({
      type: "ActionCodeCell",
      options: { label, composition: 823, rowStart, rowSpan: 1, columnStart, columnSpan: 1 }
    });

    const includeCell = (options: object): object => ({
      type: "PaletteInclude",
      options: { rowStart: 1, rowSpan: 1, columnStart: 1, columnSpan: 1, ...options }
    });

    // Two symbols side by side.
    const pair = {
      name: "Pair",
      cells: { "left": symbolCell("Left", 1, 1), "right": symbolCell("Right", 1, 2) }
    };

    const outerColumns = (container: Element): string => {
      const paletteElement = container.querySelector("div.paletteContainer") as HTMLElement;
      return paletteElement.style["grid-template-columns" as keyof typeof paletteElement.style] as string;
    };

    const buttonFor = (label: string): HTMLElement => screen.getByText(label).closest("button") as HTMLElement;

    beforeEach((): void => {
      adaptivePaletteGlobals.paletteStore.addPalette(pair as JsonPaletteType);
    });

    afterEach((): void => {
      vi.restoreAllMocks();
    });

    test("nested: the included palette is drawn inside the span, with its own columns", async (): Promise<void> => {
      const screenPalette = {
        name: "Screen",
        cells: {
          "pair": includeCell({ palette: "Pair", columnSpan: 3 }),
          "below": symbolCell("Below", 2, 1)
        }
      };

      const { container } = render(html`<${Palette} json=${screenPalette}/>`);
      await screen.findByText("Right");

      const wrapper = container.querySelector(".paletteInclude") as HTMLElement;
      expect(wrapper.style.gridColumnEnd).toBe("span 3");
      const inner = wrapper.querySelector("[data-palettename='Pair']") as HTMLElement;
      expect(inner.style["grid-template-columns" as keyof typeof inner.style]).toBe("repeat(2, minmax(0px, 1fr))");
      expect(outerColumns(container)).toBe("repeat(3, minmax(0px, 1fr))");
    });

    // Draws a screen holding `include` beside an "After" cell, and checks the include drew nothing.
    const expectIncludeRejected = async (include: object): Promise<void> => {
      const consoleError = vi.spyOn(console, "error").mockImplementation((): void => {});
      const screenPalette = {
        name: "Screen",
        cells: { "include": includeCell(include), "after": symbolCell("After", 1, 3) }
      };
      // In the store, so that a screen including itself gets past the lookup to the cycle check.
      adaptivePaletteGlobals.paletteStore.addPalette(screenPalette as JsonPaletteType);

      render(html`<${Palette} json=${screenPalette}/>`);
      await screen.findByText("After");

      expect(screen.queryByText("Left")).toBeNull();
      expect(document.querySelector(".paletteInclude")).toBeNull();
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("PaletteInclude \"include\""));
    };

    test("draws nothing and logs an error when the palette is not loaded", async (): Promise<void> => {
      await expectIncludeRejected({ palette: "Nowhere" });
    });

    test("draws nothing and logs an error when the palette includes itself", async (): Promise<void> => {
      await expectIncludeRejected({ palette: "Screen" });
    });

    test("catches a cycle when the palette is stored under a key that differs from its name", async (): Promise<void> => {
      const consoleError = vi.spyOn(console, "error").mockImplementation((): void => {});
      // Stored under "Alias", named "Other", and including itself by its store key.
      const aliased = {
        name: "Other",
        cells: { "self": includeCell({ palette: "Alias" }), "after": symbolCell("After", 1, 3) }
      };
      adaptivePaletteGlobals.paletteStore.addPalette(aliased as JsonPaletteType, "Alias");

      render(html`<${Palette} json=${aliased}/>`);

      expect(await screen.findByText("After")).toBeInTheDocument();
      expect(document.querySelector(".paletteInclude")).toBeNull();
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("would be drawn inside itself"));
    });

    test("logs an error when a palette includes itself through another palette", async (): Promise<void> => {
      const consoleError = vi.spyOn(console, "error").mockImplementation((): void => {});
      const screenPalette = {
        name: "Screen",
        cells: { "loop": includeCell({ palette: "Loop", columnSpan: 2 }), "after": symbolCell("After", 1, 3) }
      };
      // Screen nests Loop, Loop nests Mid, Mid includes Screen: the chain has to carry through each level.
      const loopPalette = {
        name: "Loop",
        cells: { "mid": includeCell({ palette: "Mid" }) }
      };
      const midPalette = {
        name: "Mid",
        cells: { "back": includeCell({ palette: "Screen" }) }
      };
      adaptivePaletteGlobals.paletteStore.addPalette(screenPalette as JsonPaletteType);
      adaptivePaletteGlobals.paletteStore.addPalette(loopPalette as JsonPaletteType);
      adaptivePaletteGlobals.paletteStore.addPalette(midPalette as JsonPaletteType);

      render(html`<${Palette} json=${screenPalette}/>`);

      expect(await screen.findByText("After")).toBeInTheDocument();
      expect(consoleError).toHaveBeenCalledWith(expect.stringMatching(/^PaletteInclude "back": .* drawn inside itself/));
    });

    test("a cell keeps its element when the next palette has a cell with the same id", async (): Promise<void> => {
      // "shared" is the second cell here and the first in `second`: only a key matches them up.
      const first = {
        name: "First", cells: { "one": symbolCell("One", 1, 1), "shared": symbolCell("Shared", 1, 2) }
      };
      const second = {
        name: "Second", cells: { "shared": symbolCell("Shared", 1, 2), "two": symbolCell("Two", 1, 1) }
      };

      const { rerender } = render(html`<${Palette} json=${first}/>`);
      await screen.findByText("Shared");
      const sharedBefore = buttonFor("Shared");

      rerender(html`<${Palette} json=${second}/>`);
      await screen.findByText("Two");

      expect(buttonFor("Shared")).toBe(sharedBefore);
    });
  });

  describe("the screen palette", (): void => {

    const symbolCell = (label: string, rowStart: number): object => ({
      type: "ActionCodeCell",
      options: { label, composition: 823, rowStart, rowSpan: 1, columnStart: 1, columnSpan: 3 }
    });

    // A header like the Standard Header: a band, and the sentence cell below it, marked `layer`.
    const header = {
      name: "Header",
      cells: {
        "top": { type: "ActionCodeCell", options: { label: "Top", composition: 823, rowStart: 1, rowSpan: 1, columnStart: 1, columnSpan: 1 } },
        "sentence-choices": { type: "ContentSentenceChoices", options: { layer: true, rowStart: 2, rowSpan: 1, columnStart: 1, columnSpan: 1 } }
      }
    };

    // The header across 3 columns, and `rows` vocabulary rows below it.
    const screenPalette = (rows: number): JsonPaletteType => ({
      name: "Screen",
      cells: {
        "header": { type: "PaletteInclude", options: { palette: "Header", rowStart: 1, rowSpan: 1, columnStart: 1, columnSpan: 3 } },
        ...Object.fromEntries(Array.from({ length: rows }, (unused, index) => [`cell${index}`, symbolCell(`Cell ${index}`, index + 2)]))
      }
    });

    const paletteNamed = (container: Element, name: string): HTMLElement =>
      container.querySelector(`[data-palettename='${name}']`) as HTMLElement;

    beforeEach((): void => {
      adaptivePaletteGlobals.paletteStore.addPalette(header);
    });

    afterEach((): void => {
      vi.restoreAllMocks();
    });

    test("a row holding only an include fits its content; the other rows share the rest", async (): Promise<void> => {
      const { container } = render(html`<${Palette} json=${screenPalette(2)} isScreen=${true} />`);
      await screen.findByText("Cell 1");

      expect(paletteNamed(container, "Screen").style.gridTemplateRows).toBe("auto minmax(0px, 1fr) minmax(0px, 1fr)");
      // A palette drawn inside it keeps rows sized by their content.
      expect(paletteNamed(container, "Header").style.gridTemplateRows).toBe("");
    });

    test("12 rows fit a short screen without scrolling", async (): Promise<void> => {
      // Room for the 153px header and 12 rows at a button's 12px minimum, far short of the
      // rows' natural height.
      const { container } = render(html`
        <div style="height: 400px;">
          <${Palette} json=${screenPalette(12)} isScreen=${true} />
        </div>
      `);
      await screen.findByText("Cell 11");

      const palette = paletteNamed(container, "Screen");
      expect(palette.scrollHeight).toBeLessThanOrEqual(palette.clientHeight);
      expect(palette.getBoundingClientRect().height).toBeLessThanOrEqual(400);
    });

    test("draws the header's sentence cell over every row below the header", async (): Promise<void> => {
      const { container } = render(html`<${Palette} json=${screenPalette(2)} isScreen=${true} />`);
      await screen.findByText("Cell 1");

      const layer = container.querySelector(".sentenceChoices") as HTMLElement;
      expect(layer.parentElement).toBe(paletteNamed(container, "Screen"));
      expect(layer.style.gridRowStart).toBe("2");
      expect(layer.style.gridRowEnd).toBe("span 2");
      expect(layer.style.gridColumnEnd).toBe("span 3");
      expect(paletteNamed(container, "Header").querySelector(".sentenceChoices")).toBeNull();
    });

    test("a palette that is not the screen draws the header's sentence cell in place", async (): Promise<void> => {
      const { container } = render(html`<${Palette} json=${screenPalette(2)} />`);
      await screen.findByText("Cell 1");

      const layer = container.querySelector(".sentenceChoices") as HTMLElement;
      expect(layer.parentElement).toBe(paletteNamed(container, "Header"));
    });

    test("a header over two rows: both fit their content, and the layer starts below them", async (): Promise<void> => {
      const palette = {
        name: "Screen",
        cells: {
          "header": { type: "PaletteInclude", options: { palette: "Header", rowStart: 1, rowSpan: 2, columnStart: 1, columnSpan: 3 } },
          "cell0": symbolCell("Cell 0", 3),
          "cell1": symbolCell("Cell 1", 4)
        }
      } as JsonPaletteType;
      const { container } = render(html`<${Palette} json=${palette} isScreen=${true} />`);
      await screen.findByText("Cell 1");

      expect(paletteNamed(container, "Screen").style.gridTemplateRows).toBe("auto auto minmax(0px, 1fr) minmax(0px, 1fr)");
      const layer = container.querySelector(".sentenceChoices") as HTMLElement;
      expect(layer.style.gridRowStart).toBe("3");
      expect(layer.style.gridRowEnd).toBe("span 2");
    });

    test("draws the sentence cell in place when no rows are below the header", async (): Promise<void> => {
      const { container } = render(html`<${Palette} json=${screenPalette(0)} isScreen=${true} />`);
      await screen.findByText("Top");

      const layer = container.querySelector(".sentenceChoices") as HTMLElement;
      expect(layer.parentElement).toBe(paletteNamed(container, "Header"));
    });

    describe("a long label", (): void => {

      const LONG_LABEL = "Var snäll att ändra knappen på kontakten så jag kan tända och släcka själv, " +
        "och gör det innan kvällen kommer";
      // A small picture, so the test loads no file.
      const PICTURE = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/>";

      // The header across 3 columns; below it, a long label with a picture next to a short label,
      // then a row of short labels.
      const longLabelPalette = (): JsonPaletteType => ({
        name: "Screen",
        cells: {
          "header": { type: "PaletteInclude", options: { palette: "Header", rowStart: 1, rowSpan: 1, columnStart: 1, columnSpan: 3 } },
          "long": { type: "ActionCodeCell", options: { label: LONG_LABEL, picture: PICTURE, rowStart: 2, rowSpan: 1, columnStart: 1, columnSpan: 1 } },
          "short": { type: "ActionCodeCell", options: { label: "Hej", composition: 823, rowStart: 2, rowSpan: 1, columnStart: 2, columnSpan: 1 } },
          "below": { type: "ActionCodeCell", options: { label: "Nej", composition: 823, rowStart: 3, rowSpan: 1, columnStart: 1, columnSpan: 1 } }
        }
      });

      const labelOf = (container: Element, id: string): HTMLElement =>
        container.querySelector(`[id='${id}'] > div`) as HTMLElement;
      const fontSizeOf = (element: Element): number => parseFloat(getComputedStyle(element).fontSize);

      test("shrinks until the whole label fits, and the picture keeps 20% of the cell", async (): Promise<void> => {
        const { container } = render(html`
          <div style="height: 600px; width: 600px;">
            <${Palette} json=${longLabelPalette()} isScreen=${true} />
          </div>
        `);
        await screen.findByText("Hej");

        const longLabel = labelOf(container, "long");
        const shortLabel = labelOf(container, "short");
        expect(longLabel.scrollHeight).toBeLessThanOrEqual(longLabel.clientHeight);
        expect(fontSizeOf(longLabel)).toBeLessThan(fontSizeOf(shortLabel));
        expect(shortLabel.style.getPropertyValue("--labelScale")).toBe("1");

        const cell = container.querySelector("[id='long']") as HTMLElement;
        const picture = cell.querySelector("img.cellPicture") as HTMLElement;
        // The cell's content box: its height less 4px of padding on each side.
        const contentHeight = cell.clientHeight - 8;
        expect(picture.getBoundingClientRect().height).toBeGreaterThanOrEqual(0.2 * contentHeight - 1);
      });

      test("grows again when the cell grows", async (): Promise<void> => {
        const { container } = render(html`
          <div id="sizer" style="height: 600px; width: 600px;">
            <${Palette} json=${longLabelPalette()} isScreen=${true} />
          </div>
        `);
        await screen.findByText("Hej");
        const longLabel = labelOf(container, "long");
        const smallSize = fontSizeOf(longLabel);

        const sizer = container.querySelector("#sizer") as HTMLElement;
        sizer.style.height = "1200px";
        sizer.style.width = "1200px";

        await vi.waitFor((): void => {
          expect(fontSizeOf(longLabel)).toBeGreaterThan(smallSize);
        });
        expect(longLabel.scrollHeight).toBeLessThanOrEqual(longLabel.clientHeight);
      });

      test("is not fitted outside the screen palette", async (): Promise<void> => {
        const { container } = render(html`
          <div style="height: 300px; width: 300px;">
            <${Palette} json=${longLabelPalette()} />
          </div>
        `);
        await screen.findByText("Hej");

        expect(labelOf(container, "long").style.getPropertyValue("--labelScale")).toBe("");
      });
    });
  });

  describe("labels in more than one language", (): void => {
    const breadPalette = (label: unknown, language?: string) => ({
      name: "Bread", language,
      cells: {
        bread: {
          type: "ActionCodeCell",
          options: { label, composition: 180, rowStart: 1, rowSpan: 1, columnStart: 1, columnSpan: 1 }
        }
      }
    });

    afterEach((): void => {
      cleanup();
      languageSignal.value = "en";
    });

    test("shows the label in the UI language and marks the palette with it", async (): Promise<void> => {
      languageSignal.value = "sv";
      render(html`<${Palette} json=${breadPalette({ en: "bread", sv: "bröd" })} />`);
      const button = await screen.findByRole("button", { name: "bröd" });
      expect(button.closest(".paletteContainer")?.getAttribute("lang")).toBe("sv");
    });

    test("relabels when the UI language changes", async (): Promise<void> => {
      render(html`<${Palette} json=${breadPalette({ en: "bread", sv: "bröd" })} />`);
      await screen.findByRole("button", { name: "bread" });
      languageSignal.value = "sv";
      expect(await screen.findByRole("button", { name: "bröd" })).toBeVisible();
    });

    test("a palette in its own language keeps its labels, and speaks them in that language", async (): Promise<void> => {
      render(html`<${Palette} json=${breadPalette("bröd", "sv")} />`);
      const button = await screen.findByRole("button", { name: "bröd" });
      expect(button.closest(".paletteContainer")?.getAttribute("lang")).toBe("sv");
      button.click();
      expect(mockedAnnounceIfEnabled).toHaveBeenCalledWith("bröd", "sv");
    });

    test("a palette language the app does not know falls back to English", async (): Promise<void> => {
      render(html`<${Palette} json=${breadPalette("pain", "fr")} />`);
      const button = await screen.findByRole("button", { name: "pain" });
      expect(button.closest(".paletteContainer")?.getAttribute("lang")).toBe("en");
      button.click();
      expect(mockedAnnounceIfEnabled).toHaveBeenCalledWith("pain", "en");
    });
  });
});
