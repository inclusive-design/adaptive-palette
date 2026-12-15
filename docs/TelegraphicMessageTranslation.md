# Telegraphic Message Translation

An AAC user builds a message in the input area one Bliss symbol at a time. The resulting text
may be telegraphic: keywords only and omitting articles, tense markers, or prepositions.
For example: "brother birthday next Wednesday".

This feature sends that message to a local Ollama model, which generates complete, natural-sounding
sentences. The generated sentences are presented as large, selectable buttons. When the user selects
a sentence, it is spoken aloud and the selection is saved for future model tuning.

The user always controls what is communicated. Generated sentences are suggestions only. Nothing is
spoken until the user picks a sentence or submits their own text.

## Configuration

All settings are defined in the `telegraphicTranslation` section of `public/config.json`.

Prompts are configured through the configuration file. There are no hardcoded prompt defaults for
this feature in the application, so the contents in this config section always reflect the prompts
currently in use.

| Field | Meaning |
| --- | --- |
| `model` | Name of the Ollama model to use. |
| `numSentences` | Number of sentence suggestions to generate. |
| `systemPrompt` | System prompt template sent to the model. |
| `userPrompt` | User prompt template sent to the model. |

### Prompts

The system prompt (English; the Swedish one is under `sv` in `config.json`):

```text
You are a communication assistant for someone using a Bliss-symbol AAC device. The user builds
messages one symbol at a time, so their input is telegraphic: content words only, usually with no
articles, no tense markers, and no prepositions.

Rewrite the user's telegraphic message as {{numSentences}} complete English sentences. Each one must
be a plausible reading of what the user meant.

Rules:
- Write in the first person, as the user speaking aloud to another person.
- Preserve the meaning of every content word.
- Do not invent facts, names, times, places, or feelings the user did not give. What you know about
  the user counts as given: use it to fill in names and details.
- When the message is ambiguous, vary the readings: different tense, different politeness, or a
  different sentence type (statement, question, request).
- Keep each sentence short and natural to say out loud.
- Order them most likely first.
- Output exactly {{numSentences}} lines. Each line is one numbered sentence, like "1. ...". No
  preamble, no commentary, no blank lines.
```

The user prompt:

```text
Telegraphic message: {{telegraphicMessage}}
Message attributes: {{attributes}}
What you know about the user: {{aboutMe}}
```

`{{attributes}}` carries what the user set on the [message attributes](MessageAttributes.md)
palette, for example `Intent: question; Feeling: angry`. `{{aboutMe}}` carries the user's [About Me](AboutMe.md)
facts, for example `Family: has a dog named Rex`. Either line is dropped
when there is nothing to fill it with.

### Swedish replies

In Swedish the model writes two lines per sentence: the numbered sentence, then a line starting with
`>` that lists the sentence's words as `word=base form`, separated by ` | `. A tag after the base form
marks the form: `+past`, `+future`, `+imperative`, `+plural`. If the words line is missing or
malformed, the sentence is shown without its Bliss row. A sentence recalled from history in Swedish
has no Bliss row either, since it has no words line.

## Model selection

The model named in `model` setting is used when Ollama reports it as available. If that name is not
in the available list, the first available model is used instead, and the mismatch is logged
to the console.

If Ollama reports no models at all, the feature is unavailable.

The app loads this model when it opens, each time a message starts and each time the prompt changes (settings, UI
language, message attributes or About Me), and has it read the Make Sentence prompt with an empty message.
Ollama keeps a reusable copy of what it read, so the first Make Sentence waits neither for the
load nor for reading the whole prompt, only its end. Ollama unloads a model after 5 minutes without a request to it.
On a computer without a GPU, loading it takes up to about 17 s, and reading the whole prompt about 17 s in English
and 36 s in Swedish; a request sent meanwhile waits. Once the prompt is read, reading it again at the next message
takes about a second. Nothing is loaded when the model is not installed. Nothing is loaded either while a message
is being composed and word prediction asks a model: that request loads its model itself, and a preload would hold
it up. With Ollama running one request at a time, as on a computer without a GPU, each word prediction then also
replaces the copy of the Make Sentence prompt, so Make Sentence reads its whole prompt.

Every request asks Ollama to read the prompt 80 tokens at a time, instead of its default of 512. Ollama can then
stop a cancelled word prediction within one batch when Make Sentence is pressed, and reuse the start of a prompt it
read for an earlier request, such as the system prompt. All requests use the same value, since a different one
makes Ollama load the model again.

## Interaction

The `Sentence` button starts this feature. It becomes available when the input area has text.

When no model is available, or `telegraphicTranslation` is missing from `public/config.json`, the
`Sentence` button is hidden and the rest of the input area spreads over its column. Its cell in
`public/palette-sets/standardBlissChart/palettes/input_area.json` carries `requiresModel` and
`requiresConfig`, which
[`Palette.ts`](devDoc/Palettes.md) acts on.

When the input is empty or a request is in progress, the button is marked with `aria-disabled`
instead of the native `disabled` attribute. This keeps the button focusable for keyboard, switch,
and eye-gaze users, while still communicating that it is unavailable to assistive technologies.
The click is inactive in these states.

The **Speak** button next to the typing area's text field is marked `aria-disabled` for the same reason,
while the field is empty or holds only spaces. Pressing it then announces that it is unavailable instead
of speaking.

Pressing **Make Sentences** first looks the message up in the message log (see [Saved Data](#saved-data)). If
the message has been translated before, its most recently recorded sentence appears immediately, with no
model query. It waits to be tapped like any other sentence, and nothing is recorded until it is. With
`numSentences` at `1` that is the whole interaction. With `numSentences` above `1`, the model is asked
for the rest, which are appended below the recalled sentence. A returned sentence identical to the
recalled one is dropped, so the list can end up shorter than `numSentences`.

The sentences appear in a layer over the vocabulary, so nothing else on the screen moves. The top
bar, the input area, the word suggestions and the command bar stay usable. The vocabulary cells
under the layer are inert: Tab, switch scanning and screen readers skip them. The layer is a
`role="group"` labelled by its "Choose a sentence" title.

From top to bottom, the layer holds:

1. A header: "Choose a sentence", the status line, and **Edit message**.
2. One slot per sentence asked for. Each sentence fills its slot as soon as the model has written it; one that has
   not arrived yet leaves its slot empty.
   `numSentences` is at most 3. A sentence whose Bliss row does not fit its slot shows its text
   only, cut off after 2 lines; a screen reader still reads all of it.
3. The typing area: a text field, **Speak** and **✓ Done**. Typing does not wait for the model.

The sentence area can be in one of four states:

1. **Idle**
   - The layer is closed. This is the state before any message has been sent for translation, and
     after **✓ Done**, **Edit message** or **Delete all**.

2. **Working**
   - Announces `⏳ Making sentences…` in a live region, or `⏳ Making more sentences…` when a recalled
     sentence is already showing.
   - Shows any recalled sentence in the first slot.
   - Shows each of the model's sentences as soon as it is written, below the ones already there. In a language
     whose Bliss row comes from the model's words line, the sentence shows as text first and its Bliss row
     appears when the words line arrives.

3. **Choices**
   - Displays one button per sentence: a recalled one first if there is one, followed by the model's
     suggestions in order.

4. **Error**
   - Announces `⚠ Could not make sentences. Try again.`
   - On another palette, the error is announced only. It shows in the layer's header when the
     user goes back to the palette where **Make Sentences** was pressed, unless **Home** or
     **Back** closed the layer. Then it is not shown again, and **Make Sentences** asks the model
     again.
   - The sentences already shown and the typing area stay usable.

**Edit message** closes the layer and keeps the message and its attributes. **✓ Done** closes it and
clears them.

The layer shows only on the palette where **Make Sentences** was pressed. The user can leave through the
controls it does not cover, such as **Back**, **Home**, "add indicator" or **Msg Style**, and use
every cell of the other palette. The sentences are kept until the message changes:

1. **Back** on the open layer closes it and stays on the palette.
2. **Home** closes it and goes to the home chart. The layer does not show there.
3. Going back to the palette from another one, after "add indicator" for example, shows the
   layer again, unless **Home** or **Back** closed it.
4. **Make Sentences** shows the kept sentences again on the current palette, without asking the model
   again. This works while they are still being made too. After a change to the language, the
   attributes or the number of sentences, or after a failed request, it asks the model again.
5. Changing the message drops them without asking, because they are not on screen.

Requesting a sentence also records the message for [word prediction](WordPrediction.md), since asking for
a sentence means the message is finished.

A live region is in the document at all times and contains an empty string when there is nothing to
announce. Updates are written into the existing region so screen readers can announce status changes.

Focus moves to the first sentence option once per message, not on every update, so a second wave of
sentences filled in after a recall does not drag the user back to the top of the list. Focus never moves
away from the text field while it holds focus.

Tapping a sentence, speaking typed text, and **✓ Done** each stop a fill request still running — the
user has said what they wanted, so a query for more suggestions is no longer needed.

When clicking a sentence:

- Speaks the sentence.
- Saves it as the preferred sentence for the current message.
- Keeps the list visible so the sentence can be replayed or a different option can be selected.

The **✓ Done** button clears both the generated choices and the current message.

If the user enters text in the custom input field and submits it, that text is spoken and saved as the
preferred sentence.

If the input area is modified while a query is in progress or while sentences are displayed on the screen,
a modal dialog titled "Change your message?" will appear. Because the new input invalidates the current translation
results, the user will be asked if they want to proceed. The edit is held back before it is ever applied, so
the message on screen never changes: applying it would start word prediction on a message the user has not
agreed to, and leave that query running beside the sentence query. "Change anyway" aborts the active query, clears the existing
sentences and applies the edit. "Keep sentences", Escape and the dialog's ✕ all drop the edit and leave
the query and the sentences as is. Word prediction reports nothing and runs no query of its own
while the question is on screen, because the message it watches has not changed. Keeping the sentences leaves
the suggestion row exactly as it was -- the same words, no status line, and no new query -- because the message
never changed.

If a recalled sentence is shown on the screen with an error message from a failed request, it counts as a
displayed sentence. But when there is no sentence on screen, for example, when an error occurred, or the user
chose "speak" or moved on before the sentence appeared, the state is cleared without asking the user anything
because there is nothing to discard.

A modifier or indicator label may wait for a model's answer. Make Sentences waits for every pending label, so
sentences are never made from, or shown with, one. Any other edit to the message while it waits cancels it. An
answer the discard question's guard drops stays cached and goes in with the next change to the message. See
[LabelLookup.md](LabelLookup.md).

Sentences the model made are marked apart from a sentence recalled from the message log, unless
the `markAiSuggestions` setting is off: a warm fill, italic text, and an "AI" badge in the
button's corner. The badge is hidden from screen readers, and the button names itself
"AI suggestion, `<sentence>`" instead. A recalled sentence is left plain, because the user
approved it themselves, and so is anything they type.

## Bliss sentence rows

Each sentence choice is drawn as a row of Bliss symbols, each labelled with the words it covers,
so a user who reads Bliss rather than English can choose between the candidates. The row carries the
words themselves; the sentence is not repeated below it. `showBlissSentence` in `config.json` turns the row
off, leaving the plain sentence.

The row is `aria-hidden`, so the button's accessible name comes from its `aria-label`: the plain
sentence, unchanged by any of this.

The row is built on the client with no extra model call. How a sentence is parsed, split into spans and
looked up in the Bliss vocabulary is described in [Bliss Sentences](devDoc/BlissSentences.md).

## Response Parsing

The model response is split into lines. Blank lines are ignored, and leading list markers such as
`1.`, `2.`, and `3.` are removed from each line.

The number of parsed sentences does not need to match `numSentences`. Any usable sentences are shown
to the user, even if fewer or more than requested are returned. When a sentence has already been recalled
for the message, only enough of the parsed sentences to reach `numSentences` are kept, and one identical
to the recalled sentence is dropped — see [Interaction](#interaction).

If no usable sentences can be extracted from the response, the request is treated as a failure and
the feature enters the **Error** state.

## Saved Data

Translations are stored in the shared **Message Log**, described in
[WordPrediction.md](WordPrediction.md). Pressing **Make Sentences** records the message itself; choosing a
sentence adds the translation to that record:

- Model name
- All generated sentence candidates
- Preferred sentence
- Selection method:
  - "chosen": Chosen from generated options
  - "typed": Entered manually by the user

All generated candidates are retained, including those not selected. Comparing the preferred sentence
with the alternatives provides useful training data for future model tuning. Saving a sentence for a
message that already has candidates on record adds to them rather than replacing them.

**The most recently spoken sentence becomes the preferred sentence for that message.** A repeated
message is recorded each time it is said, and the translation attaches to its most recent record.

Every message is stored, and nothing is ever removed -- see [Storage.md](devDoc/Storage.md). What a
sentence can be recalled from is narrower: `findLatestTranslation()` only looks at the newest
`maxRecalledRecords` messages, the top-level setting in `public/config.json` that caps every log
the application keeps. Setting it to `0` keeps the feature but stores and recalls nothing.
A sentence is saved with its language and is only recalled in that language; one saved
without a language is taken as English.

Data can currently be inspected through browser developer tools. No in-application export is provided.

## Edge Cases

| Situation | Behaviour |
| --- | --- |
| Ollama is not running or no models are installed | The top bar shows the short notice "AI off: Ollama isn't running". The **Make Sentences** button is not shown. |
| `config.telegraphicTranslation` is missing or invalid | The top bar shows the short notice "Sentences off: check config.json" and the **Make Sentences** button is not shown. No fallback configuration is applied. |
| Configured model is unavailable | The first available model is used and a warning is logged to the console. |
| Message has a past translation | Its most recently spoken sentence is shown first, with no query. Remaining sentences are requested only when `numSentences` is above `1`. |
| Model repeats the recalled sentence | The repeat is dropped; the list can end up shorter than `numSentences`. |
| Empty message | The **Make Sentences** button is marked `aria-disabled` and cannot be activated. |
| Text field empty | The **Speak** button is marked `aria-disabled` and announces it is unavailable when pressed. |
| **Done** or **Delete all** pressed while choices are visible | The message and generated choices are cleared. Any saved preference remains. |
| **Edit message** pressed while choices are visible | The choices are closed. The message and its attributes are kept. |
| Message edited while sentences are visible | Warn user this action will discard existing sentences because they no longer match the current message. This includes a recalled sentence still on screen under a failed request's error report. |
| Message edited while a request is in progress | Warn user this action will abort the current query because responded sentences no longer match the current message. |
| Request fails or times out | The feature enters the **Error** state: the error line replaces the progress line and the typing area stays on screen, along with any recalled sentence. The message remains available so the user can retry. |
| Model returns fewer or more sentences than requested | All usable returned sentences are displayed, unless a sentence was recalled for the message — see above. |
| Model returns no usable sentences | The feature enters the **Error** state. |
| The store cannot be written | An error is logged to the console. Speech and UI behaviour are unaffected. |
| Speech synthesis is unavailable | No speech is produced, but sentence selection and data storage continue to work. |
