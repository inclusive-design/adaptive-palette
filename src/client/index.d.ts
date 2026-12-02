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

import type { Language, LabelType, StringKey } from "./i18n/I18n";

// Symbol composition can be either a symbol ID defined in bliss_symbol_explanations.json,
// for example 1433, or an array of symbol IDs and/or strings that represent the composition
// of a symbol, for example [1433, "/", 1234].
export type SymbolCompositionType = number | (string|number)[];

export type BlissSymbolEntry = {
  id: number,
  bciAvId?: number,
  gloss: string,
  // The Swedish gloss from BCI-AV. Missing on some entries; read it through `glossFor()`.
  glossSv?: string,
  pos?: string,
  explanation?: string,
  isCharacter: boolean,
  // present only on the 41 indicator symbols
  isIndicator?: boolean,
  composition?: SymbolCompositionType
};

export type BlissSymbolInfoType = {
  label: string,
  composition: SymbolCompositionType
}

// A word cell, or a word in the message, shows a Bliss symbol or a picture: one of the two.
// `picture` is a path `PaletteStore` has resolved and checked.
export type PictureOrSymbolInfoType = {
  label: string,
  composition?: SymbolCompositionType,
  picture?: string
};
export type LayoutInfoType = {
  columnStart: number,
  columnSpan: number,
  rowStart: number,
  rowSpan: number,
  // When true the palette leaves the cell out unless a model is available, and closes the row
  // up over the column it would have taken.
  requiresModel?: boolean,
  // The `config.json` section the cell's feature needs. The palette leaves the cell out, and
  // closes the row up, when that section is missing.
  requiresConfig?: keyof AdaptivePaletteConfigType,
  // When true, and the palette holding the cell is included by the screen palette, the screen
  // draws the cell over every row below that include, across all columns. See `Palette.ts`.
  layer?: boolean,
  // `true`: the cell is shown only while a word is being built with Compose new word. `false`: only while
  // none is. Absent: always. Two cells may share a grid position when one is `true` and the other
  // `false`.
  buildingWord?: boolean,
  // The language of the cell's `label`. Set by `Palette.ts` when it picks the label; not
  // written in the palette JSON.
  labelLanguage?: Language,
  // The cell's `label` as the palette JSON gives it, in every language it has. Set by
  // `Palette.ts`, like `labelLanguage`, for a cell that must follow a change of language.
  labels?: LabelType
};

export type BranchToInfoType = {
  branchTo: string,
  ariaControls?: string,
  // The palette edits the symbol at the caret, so the button is unavailable without one.
  needsCaretSymbol?: boolean,
  // The palette cannot change a word being built, so the button is unavailable meanwhile.
  unavailableWhileBuildingWord?: boolean
};

// `backgroundColor` and `textColor` are CSS colours for the cell's background, and for its label
// and Bliss symbol.
export type CellColorsType = {
  backgroundColor?: string,
  textColor?: string
};

export type BlissSymbolCellType = LayoutInfoType & BranchToInfoType & PictureOrSymbolInfoType & CellColorsType;

export type JsonPaletteType = {
  name: string,
  // The language of the palette's plain-string labels. Defaults to "en".
  language?: Language,
  // A cell's `label` in the JSON may be a `LabelType` (`i18n/I18n.ts`). `Palette.ts` turns it
  // into the string the cell types below declare.
  cells: {
    [key: string]: {
      type: string,
      options: BlissSymbolCellType | ContentEncodingType | ContentLabelType | AttributeCellType |
        PaletteIncludeType
    }
  }
};

export type ContentEncodingType = LayoutInfoType;

export type ContentSentenceChoicesType = LayoutInfoType;

export type ContentPredictedWordsType = LayoutInfoType;

export type PaletteIncludeType = LayoutInfoType & {
  // The name of the palette drawn in this cell's span.
  palette: string
};

export type PaletteFileMapType = {
  [paletteName: string]: string
}

export type PaletteSetType = {
  formatVersion: number,
  // The name of the palette shown at start-up.
  startPalette: string,
  // Palette names mapped to their files, relative to the palette set file.
  palettes: PaletteFileMapType
};

// Extra information in a content payload structure when the symbol has
// modifiers
export type ModifierInfoType = {
  modifierId: SymbolCompositionType,
  modifierGloss: string,
  isPrepended: boolean
};

/*
 * Symbol input area has associated content and caret position. Either or both
 * can change.
 */
export type SymbolEncodingType = PictureOrSymbolInfoType & {
  // Dictionary id of the originally selected symbol. Only set when the symbol is
  // selected from the dictionary and not when it is a composed symbol. It's
  // used to key every relabel, of modifiers as well as indicators, and to look up the table label for an indicator.
  userSelectedSymbolId?: number,   
  modifierInfo?: ModifierInfoType[],
  // id of the indicator currently applied
  indicatorId?: number,
  // The label before any modifier or indicator. Set by the first modifier or indicator edit and
  // kept after that: `labelFor()` works the label out from it and the symbol's parts.
  baseLabel?: string,
  // True when the label is a model's answer. Absent and `false` mean the same thing, so test it
  // for truthiness, not against `false`.
  isAiLabel?: boolean,
  // True when `baseLabel` is a model's answer, such as a new word's name the model suggested.
  // Set with `baseLabel`, so the label keeps its AI mark while a modifier or indicator wraps it.
  isAiBaseLabel?: boolean,
  // Set while the label waits for a model's answer: the key of that query. The label meanwhile
  // is the modifiers' text joined to the inner label. Never saved.
  pendingLabel?: string,
  // A space between two words inside a new word's combine markers. It has no symbol.
  isSpace?: boolean,
  // A comma added automatically inside a new word's combine markers. Turning the marker off removes it.
  isAutoComma?: boolean,
  // A word built with Compose new word. Only such a word can be saved to a palette.
  isComposedWord?: boolean
}

// A prompt in `config.json`: one text for every language, or one per language.
export type PromptType = string | Partial<Record<Language, string>>;

export type LabelLookupConfigType = {
  useModelQueryFallback: boolean,
  model: string,
  systemPrompt: PromptType,
  userPrompt: PromptType
};

export type TelegraphicTranslationConfigType = {
  model: string,
  numSentences: number,
  systemPrompt: PromptType,
  userPrompt: PromptType,
  // Whether a row of Bliss symbols is drawn above each sentence choice. Defaults to `true`.
  showBlissSentence: boolean
};

export type WordPredictionConfigType = {
  show: boolean,
  numSuggestions: number,
  // Whether a model is asked for suggestions on top of the ones found in the message history.
  enableModelQuery: boolean,
  model: string,
  systemPrompt: PromptType,
  userPrompt: PromptType
};

export type AboutMeConfigType = {
  model: string,
  systemPrompt: PromptType,
  userPrompt: PromptType,
  // How many messages each "Suggest updates" run reads, oldest first, after the last one read.
  messagesPerRun: number
};

// The names a model offers in the dialog that names a new word.
export type WordNamingConfigType = {
  model: string,
  systemPrompt: PromptType,
  userPrompt: PromptType
};

/*
 * Which step of the word-to-symbol ladder found a symbol for a word the model suggested, or
 * "dropped" when no step did. Counted to report how often model words go unused.
 */
export type ResolutionRungType = "history" | "exactGloss" | "wordInGloss" | "dropped";

/*
 * The model's contribution to the suggestion row. `contextKey` is the message the words were
 * asked for: a reply is only shown while it still matches the message on screen.
 */
export type ModelWordsStateType =
  | { status: "idle" }
  // The words that have arrived so far, if any, while the model is still writing.
  | { status: "working", contextKey: string, payloads?: SymbolEncodingType[] }
  | { status: "ready", contextKey: string, payloads: SymbolEncodingType[] };

/*
 * Whether an optional symbol-entry feature is offered on the palette page.
 */
export type FeatureVisibilityConfigType = {
  show: boolean
};

/*
 * Two-switch row–column scanning. The keys are `KeyboardEvent.code` values: one moves the
 * highlight, the other selects what it is on.
 */
export type SwitchScanningConfigType = {
  enabled: boolean,
  moveKey: string,
  selectKey: string
};

export type AdaptivePaletteConfigType = {
  // The UI language. `?lang=` in the page URL overrides it at start-up.
  language: Language,
  // The palette set opened when the page URL has no `?set=`. Defaults to `standardBlissChart`;
  // the desktop packaging script sets it for a bundle made for one user.
  paletteSet: string,
  // How many of the newest stored messages are read back for word prediction and for
  // recalling a sentence. Nothing is ever deleted; this caps what is read, not what is kept.
  // Zero turns the history off: nothing is read and nothing is written.
  maxRecalledRecords: number,
  // Whether each symbol and command label is spoken as the user inputs. When off, the Speak
  // button is the only routine speech; failures still announce.
  announceSymbolOnInput: boolean,
  // Whether suggestions that came from a model are marked as such, visibly and to a screen
  // reader. Defaults to `true`.
  markAiSuggestions: boolean,
  // Whether the backquote (`) key goes back one palette. It can be turned off because a
  // one-key shortcut is easy to press by accident with a switch, a head pointer or a
  // tremor. Defaults to `true`.
  backquoteGoesBack: boolean,
  // Two-switch scanning. Off by default; the keys are set in config.json only.
  switchScanning: SwitchScanningConfigType,
  labelLookup: LabelLookupConfigType,
  telegraphicTranslation?: TelegraphicTranslationConfigType,
  aboutMe?: AboutMeConfigType,
  wordNaming?: WordNamingConfigType,
  symbolSearch: FeatureVisibilityConfigType,
  svgBuilderString: FeatureVisibilityConfigType,
  wordPrediction: WordPredictionConfigType
};

export type ContentSignalDataType = {
  payloads: SymbolEncodingType[],
  caretPosition: number
};

/*
 * A word being built with Compose new word. While one is, `changeEncodingContents` holds its parts, and
 * `message` holds the message it goes into, after `message.caretPosition`.
 */
export type WordBuildType = {
  message: ContentSignalDataType,
  // Whether the combine marker is on: a marker at each end, and a space between the words.
  combine: boolean
};

// One slot in a Bliss sentence row: the span it covers, and the symbol found for it.
// No payload means the span is rendered as text.
export type BlissSentenceSlotType = {
  text: string,
  payload?: SymbolEncodingType
};

/*
 * Match structure when searching the BCI AV for symbols
 */
export type MatchType = {
  id: number,
  bciAvId?: number,
  label: string,
  composition?: SymbolCompositionType
}

/**
 * The sentence-translation area below the input palette. One shape rather than a union,
 * because a sentence recalled from the message log can be on screen while the query for the
 * rest is still running, and a sentence typed in any state has to be recorded against the
 * message and the model.
 * - `idle` renders nothing.
 * - `working` renders the progress line; `sentences` holds the recalled sentence when there
 *   is one, in which case the line says more sentences are coming.
 * - `error` renders the failure line, keeping any sentence already on screen.
 * - `ready` renders the sentences with nothing pending.
 */
export type SentenceCompletionsStateType = {
  status: "idle" | "working" | "ready" | "error",
  sentences: string[],
  // The sentence recalled from the message log, when one was found for this message. Every
  // other sentence in `sentences` came from the model.
  recalledSentence: string | null,
  model: string,
  telegraphicMessage: string,
  // The language the sentences were asked for in. Absent means the UI language.
  language?: Language,
  // Each sentence's words, as the model gave them, for a language `compromise` cannot parse.
  words?: Map<string, SentenceSpanType[]>,
  // The message to show for the `error` status. Absent means `sentenceCannotComplete`.
  errorKey?: StringKey
};

/**
 * One run of words treated as a unit, and the key it is looked up under. The key differs from
 * the text because the Bliss dictionary glosses actions with a "to" prefix and nouns in the
 * singular: the span "want to" is looked up as "to want", and "apples" as "apple".
 */
export type SentenceSpanType = {
  text: string,
  key: string,
  // The Bliss indicator to overlay, if the span calls for one.
  indicatorId?: number,
  // A punctuation mark rather than a word: resolved by mark, never by gloss.
  isPunctuation?: boolean
};

/*
 * One attribute the user has set on the message being composed. `category` is the palette row
 * it came from ("Intent", "Tone", "Feeling", "Priority"); `label` is the attribute itself.
 * `composition` travels with it so the chip row can draw the symbol without going back to the
 * palette JSON.
 */
export type MessageAttributeType = {
  category: string,
  // In every language the palette gives; `attributeLabel()` picks the current one.
  label: LabelType,
  composition: SymbolCompositionType
};

// The options an `ActionAttributeCell` carries in the palette JSON.
export type AttributeCellType = BlissSymbolInfoType & LayoutInfoType & {
  category: string
};

// The options a `ContentLabel` carries in the palette JSON. The Grid 3 import gives a rest cell its colours.
export type ContentLabelType = LayoutInfoType & CellColorsType & {
  label: string
};

// A cell that led to a grid removed for privacy. See `cells/ContentRemoved.ts`.
export type ContentRemovedType = ContentLabelType & CellColorsType;

/*
 * What an About Me fact is about. The dialog and the prompt list categories in the order of
 * `FACT_CATEGORIES` in `features/about-me/AboutMeState.ts`.
 */
export type FactCategoryType = "Family" | "Background" | "Preferences" | "Communication style" | "Other";

/*
 * One thing known about the user: typed in by the user ("manual"), or suggested by a model
 * reading their messages and then accepted ("suggested").
 */
export type AboutMeFactType = {
  id: string,
  category: FactCategoryType,
  text: string,
  source: "manual" | "suggested",
  // ISO timestamp
  addedAt: string
};

/*
 * A suggestion the user turned down, or a learnt fact they deleted. Kept so the model does
 * not suggest it again, and shown in the About Me dialog, where it can be added back.
 */
export type DismissedFactType = {
  category: FactCategoryType,
  text: string
};

// The last message "Suggest updates" sent to the model: its storage id, which the next run
// reads after, and its timestamp, which the dialog shows.
export type LearntUpToType = {
  id: number,
  timestamp: string
};

export type AboutMeType = {
  facts: AboutMeFactType[],
  dismissed: DismissedFactType[],
  // Suggestions the user has not accepted or rejected yet.
  pending: DismissedFactType[],
  // Absent until the first successful "Suggest updates".
  learntUpTo?: LearntUpToType
};

/*
 * A word saved to a palette with "Save new word". `paletteSet` is the set's folder, so a palette
 * with the same name in another set does not show it.
 */
export type SavedWordType = {
  id: string,
  paletteSet: string,
  palette: string,
  label: string,
  composition: SymbolCompositionType
};
