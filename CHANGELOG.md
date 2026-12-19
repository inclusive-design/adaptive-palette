# Changelog

## [0.6.0](https://github.com/inclusive-design/adaptive-palette/compare/v0.5.1...v0.6.0) (2026-12-19)


### Features

* build windows package on mac, and fix the error display when making sentences fails ([#352](https://github.com/inclusive-design/adaptive-palette/issues/352)) ([71d8a87](https://github.com/inclusive-design/adaptive-palette/commit/71d8a879d6d5f55a28f5d6a88033036fde6b448e))

## [0.5.1](https://github.com/inclusive-design/adaptive-palette/compare/v0.5.0...v0.5.1) (2026-12-02)

### Features

#### Performance

* Model responses are faster: the model loads when the app opens or a message starts, the Make Sentence prompt is read at load, and each sentence and predicted word shows as soon as it arrives ([#340](https://github.com/inclusive-design/adaptive-palette/issues/340)) ([fc816b1](https://github.com/inclusive-design/adaptive-palette/commit/fc816b12e5b829153da510e224dab4a08cd29959)).

#### Response Time Test

* The Response Time Test now covers more scenarios ([#340](https://github.com/inclusive-design/adaptive-palette/issues/340)) ([fc816b1](https://github.com/inclusive-design/adaptive-palette/commit/fc816b12e5b829153da510e224dab4a08cd29959)).

### Documentation

* The deployment guide has been updated ([#338](https://github.com/inclusive-design/adaptive-palette/issues/338)) ([92b0239](https://github.com/inclusive-design/adaptive-palette/commit/92b0239f6c435287af760a0480ba83026b9d5c21)).

## [0.5.0](https://github.com/inclusive-design/adaptive-palette/compare/v0.4.1...v0.5.0) (2026-11-26)

### Features

#### Response Time Test

* A Response Time Test, downloaded from the releases page for Windows or macOS, measures how fast the AI model makes sentences on a computer before the app is installed ([#335](https://github.com/inclusive-design/adaptive-palette/issues/335)) ([8880eb4](https://github.com/inclusive-design/adaptive-palette/commit/8880eb469e863b58eb8c250515b986a78e1ea6af)).

#### Performance

* Bliss symbols are now drawn once and cached, so they are not repainted on every render ([#333](https://github.com/inclusive-design/adaptive-palette/issues/333)) ([0efa8b5](https://github.com/inclusive-design/adaptive-palette/commit/0efa8b502cbe341d35dc08099068706e644b0408)).

### Infrastructure

* Command buttons now share one cell component and stylesheet ([#327](https://github.com/inclusive-design/adaptive-palette/issues/327)) ([9c2b107](https://github.com/inclusive-design/adaptive-palette/commit/9c2b10744404fa2e5c9bdd15e45aa46eccf7485e)).
* Code has been cleaned up: unused apps, demos and scripts removed, and dependencies tidied ([#325](https://github.com/inclusive-design/adaptive-palette/issues/325)) ([3b5dcba](https://github.com/inclusive-design/adaptive-palette/commit/3b5dcbab80715d643ba9a37242926ec2d35e60c0)).
* Misused effect hooks (`useEffect`, `useLayoutEffect`) have been replaced ([#322](https://github.com/inclusive-design/adaptive-palette/issues/322)) ([b01c3c0](https://github.com/inclusive-design/adaptive-palette/commit/b01c3c0dd6bb0b843e5825895ae6ef4aef074e4b)).

### Documentation

* The deployment guide has been updated ([#320](https://github.com/inclusive-design/adaptive-palette/issues/320)) ([134e31c](https://github.com/inclusive-design/adaptive-palette/commit/134e31c0ea1176738d8e68103a918f399c16c272)).

## [0.4.1](https://github.com/inclusive-design/adaptive-palette/compare/v0.4.0...v0.4.1) (2026-11-13)

### Features

#### Grid 3 Import

* A Grid 3 user's vocabulary can now be imported on its own, placed under the standard header layout ([#319](https://github.com/inclusive-design/adaptive-palette/issues/319)) ([7f96dfa](https://github.com/inclusive-design/adaptive-palette/commit/7f96dfa825845e6faf9254193e2de8b0019988ac)).

### Bug Fixes

* First-run setup problems found on a Windows install have been fixed, and the setup now names the missing model ([#317](https://github.com/inclusive-design/adaptive-palette/issues/317)) ([01cdbfc](https://github.com/inclusive-design/adaptive-palette/commit/01cdbfc3511d83e1b0bba542e3af12abb2775770)).
* Imported palettes no longer scroll vertically, and pictures and cell text now shrink to fit their cells ([#319](https://github.com/inclusive-design/adaptive-palette/issues/319)) ([7f96dfa](https://github.com/inclusive-design/adaptive-palette/commit/7f96dfa825845e6faf9254193e2de8b0019988ac)).

## [0.4.0](https://github.com/inclusive-design/adaptive-palette/compare/v0.3.0...v0.4.0) (2026-11-12)

### Features

#### Bliss Words

* Users can now compose new Bliss words and name them, with names suggested by the model ([#294](https://github.com/inclusive-design/adaptive-palette/issues/294)) ([dce48fa](https://github.com/inclusive-design/adaptive-palette/commit/dce48fa1feba37839ce112576fc4df2f616f7e03)).
* Turning the combine marker on or off now adds or removes commas between words ([#314](https://github.com/inclusive-design/adaptive-palette/issues/314)) ([a0ac86e](https://github.com/inclusive-design/adaptive-palette/commit/a0ac86e1e2efcf5b021628e8aab540437fcd8c03)).

#### Labels

* A symbol is now relabeled by the model after its modifiers or indicator change ([#302](https://github.com/inclusive-design/adaptive-palette/issues/302)) ([572204a](https://github.com/inclusive-design/adaptive-palette/commit/572204ab772a4b9dab18e69044f90ccebc68a820)).

#### Grid 3 Import

* Grid 3 gridsets can now be imported, and the desktop app can be packaged with a user's own palette set ([#289](https://github.com/inclusive-design/adaptive-palette/issues/289)) ([b13372c](https://github.com/inclusive-design/adaptive-palette/commit/b13372c16af6032d7a0159bda5b005479b3dc760)).
* Personal data can now be cleaned from Grid 3 exports, and word list items can be imported ([#309](https://github.com/inclusive-design/adaptive-palette/issues/309)) ([1c5bc89](https://github.com/inclusive-design/adaptive-palette/commit/1c5bc89472f3fc00d83e19138f3d3e255b28095a)).

#### Palettes & Layout

* The caret now stays in view in the input area ([#298](https://github.com/inclusive-design/adaptive-palette/issues/298)) ([67957c6](https://github.com/inclusive-design/adaptive-palette/commit/67957c66bb975f7879737934e1edd59d828dadab)).
* The most-used indicators and modifiers now come first in their palettes ([#300](https://github.com/inclusive-design/adaptive-palette/issues/300)) ([b36dd07](https://github.com/inclusive-design/adaptive-palette/commit/b36dd07772d824337e4ccd5f656817f81fad850f)).

### Bug Fixes

* Command buttons now look consistent, and symbols and labels grow with cell sizes ([#282](https://github.com/inclusive-design/adaptive-palette/issues/282)) ([f3c780e](https://github.com/inclusive-design/adaptive-palette/commit/f3c780eb4f248e62ae238af372d4856b81af15ee)).

### Infrastructure

* Code has been cleaned up: stale comments and unused code removed, and files in `cells/` that are not cells moved to `components/` ([#311](https://github.com/inclusive-design/adaptive-palette/issues/311)) ([487f2c3](https://github.com/inclusive-design/adaptive-palette/commit/487f2c32f7886a0ddeee07c836d9fcff53665d82)) ([#312](https://github.com/inclusive-design/adaptive-palette/issues/312)) ([cd5efa3](https://github.com/inclusive-design/adaptive-palette/commit/cd5efa36484162f6bca57b7ad1a5add869befb06)).
## [0.3.0](https://github.com/inclusive-design/adaptive-palette/compare/v0.2.1...v0.3.0) (2026-10-22)

### Features

#### Language Support

* The UI can now be shown in English or Swedish, chosen from a new language setting ([#255](https://github.com/inclusive-design/adaptive-palette/issues/255)) ([d602bef](https://github.com/inclusive-design/adaptive-palette/commit/d602bef0de1890865f32cbc3730afe9ccf9045ee)).
* Bliss symbol explanations and palette labels now include Swedish glosses ([#256](https://github.com/inclusive-design/adaptive-palette/issues/256)) ([714bf21](https://github.com/inclusive-design/adaptive-palette/commit/714bf2153d013e222736550b39e325c2cb9162aa)).
* Model features (sentence translation, word prediction, label lookup) now work in Swedish ([#258](https://github.com/inclusive-design/adaptive-palette/issues/258)) ([9ef6e3d](https://github.com/inclusive-design/adaptive-palette/commit/9ef6e3d2b56834be0ca1206e637eba39eeead3aa)).

#### Palettes & Layout

* Palettes now use a flexible layout, where each palette is a whole screen and can include other palettes ([#228](https://github.com/inclusive-design/adaptive-palette/issues/228)) ([e6b62fb](https://github.com/inclusive-design/adaptive-palette/commit/e6b62fbba0d8504cc4498fd4a83fa512d5634224)).
* The whole interface now fits on one screen without scrolling ([#272](https://github.com/inclusive-design/adaptive-palette/issues/272)) ([e929c7c](https://github.com/inclusive-design/adaptive-palette/commit/e929c7c08c3521bd3d6aa452bb121e1c8c8db2d4)).
* An indicator palette makes all grammatical indicators available ([#260](https://github.com/inclusive-design/adaptive-palette/issues/260)) ([2afb5d2](https://github.com/inclusive-design/adaptive-palette/commit/2afb5d29fddc3c0036d591d47f74064087e2c56e)).
* A modifier palette has been added, backed by a new `modifiers.json` data file ([#262](https://github.com/inclusive-design/adaptive-palette/issues/262)) ([90b85a6](https://github.com/inclusive-design/adaptive-palette/commit/90b85a62d8fad84ded166f26d85a56cb4e3e96cc)) ([#267](https://github.com/inclusive-design/adaptive-palette/issues/267)) ([2de1785](https://github.com/inclusive-design/adaptive-palette/commit/2de1785ceedb3430327089d9b38616bc81aa19b7)).
* Action and folder cells can now display pictures ([#274](https://github.com/inclusive-design/adaptive-palette/issues/274)) ([8035125](https://github.com/inclusive-design/adaptive-palette/commit/8035125b4cc8dd45b5970e5aa9548aedd854e9a7)).

#### AI-involved Features

* The app can now learn about the user over time: "About Me" facts are suggested from past messages, accepted or rejected by the user, and used to personalize sentence translation and word prediction ([#238](https://github.com/inclusive-design/adaptive-palette/issues/238)) ([d1434cc](https://github.com/inclusive-design/adaptive-palette/commit/d1434cc4cade9ab417605114a5466d12af2a8730)).

#### Accessibility

* Keyboard, pointer and touch access has been verified and fixed across the interface ([#242](https://github.com/inclusive-design/adaptive-palette/issues/242)) ([feec621](https://github.com/inclusive-design/adaptive-palette/commit/feec62177dd828328b8c74448814df0b13996feb)).
* Two-switch row scanning is now supported ([#246](https://github.com/inclusive-design/adaptive-palette/issues/246)) ([93dc348](https://github.com/inclusive-design/adaptive-palette/commit/93dc34829b7c1f31026cf4ad4270215bc48fcc7c)).
* The "exit row" item in switch scanning has been moved to the last item in each row ([#251](https://github.com/inclusive-design/adaptive-palette/issues/251)) ([7940270](https://github.com/inclusive-design/adaptive-palette/commit/7940270538ade0d75fb4938f42d3294a47b0f3c6)).

### Bug Fixes

* The public website no longer saves user data in the browser ([#233](https://github.com/inclusive-design/adaptive-palette/issues/233)) ([f64a4c6](https://github.com/inclusive-design/adaptive-palette/commit/f64a4c6057d354e91fc96f9797a95566307ad9e3)).
* Settings can now be changed on the public website ([#249](https://github.com/inclusive-design/adaptive-palette/issues/249)) ([01d7b1d](https://github.com/inclusive-design/adaptive-palette/commit/01d7b1d8914cb405a7eda980dcbfa665710b3e14)).
* The symbols used for "undo" and "modifier" have been corrected ([#269](https://github.com/inclusive-design/adaptive-palette/issues/269)) ([93fd264](https://github.com/inclusive-design/adaptive-palette/commit/93fd264317b2de112d372254e3ab1101d2843039)).
* The Home and Back buttons now treat the sentence layer as a place to go back to ([#276](https://github.com/inclusive-design/adaptive-palette/issues/276)) ([6c660d7](https://github.com/inclusive-design/adaptive-palette/commit/6c660d71a662d0dd4bc5ad99ee23b4150fa35cc7)).

### Infrastructure

* Documentation has been updated to explain the desktop version and the public website, and to cover recent changes ([#235](https://github.com/inclusive-design/adaptive-palette/issues/235)) ([963fde8](https://github.com/inclusive-design/adaptive-palette/commit/963fde8d425ad0152dd064c1d5fe5371e51d3db6)) ([#268](https://github.com/inclusive-design/adaptive-palette/issues/268)) ([083c5ea](https://github.com/inclusive-design/adaptive-palette/commit/083c5ea8ccbd4d03e8bb765febf6a9e0414a6a13)) ([#279](https://github.com/inclusive-design/adaptive-palette/issues/279)) ([6117f28](https://github.com/inclusive-design/adaptive-palette/commit/6117f2812025389252a49f2866bdc66a727840f9)).
* Node.js has been updated to 24.21 and `actions/setup-node` to v7.1.0 ([#226](https://github.com/inclusive-design/adaptive-palette/issues/226)) ([b1d34eb](https://github.com/inclusive-design/adaptive-palette/commit/b1d34eb621da9103f86cf71bae0b91d93c0436f3)) ([#264](https://github.com/inclusive-design/adaptive-palette/issues/264)) ([959a742](https://github.com/inclusive-design/adaptive-palette/commit/959a7427376c62bcc50f55c6267a7affa070c8b2)).

## [0.2.1](https://github.com/inclusive-design/adaptive-palette/compare/v0.2.0...v0.2.1) (2026-09-11)

### Bug Fixes

* Support Intel and Apple Silicon Macs running macOS, and ensure first-time setup runs only for local installations (resolves [#223](https://github.com/inclusive-design/adaptive-palette/issues/223)) ([#224](https://github.com/inclusive-design/adaptive-palette/issues/224)) ([d817b60](https://github.com/inclusive-design/adaptive-palette/commit/d817b60cba51ae726c202fa92018b000fe7f600f))

## [0.2.0](https://github.com/inclusive-design/adaptive-palette/compare/v0.1.0...v0.2.0) (2026-09-04)

### Features

#### Settings & Configuration

* Users can now modify application settings directly from the `config.json` file ([#191](https://github.com/inclusive-design/adaptive-palette/issues/191)) ([e2fc3e7](https://github.com/inclusive-design/adaptive-palette/commit/e2fc3e744d9ba7cf190ef58b4ebde63aefecd27e)).
* A configuration option has been added to toggle Text-to-Speech (TTS) announcements for individual symbols during input ([#185](https://github.com/inclusive-design/adaptive-palette/issues/185)) ([70c0feb](https://github.com/inclusive-design/adaptive-palette/commit/70c0feb0720151fb05ce0a0970cd04a370aafc3e)).

#### AI-involved Features

* A new model has been integrated to provide improved next-word suggestions during sentence construction ([#183](https://github.com/inclusive-design/adaptive-palette/issues/183)) ([d7148d0](https://github.com/inclusive-design/adaptive-palette/commit/d7148d0f333eb84fbd0561b2a8775e658e179c87)).
* Word prediction now utilizes user history to offer more personalized and accurate suggestions ([#177](https://github.com/inclusive-design/adaptive-palette/issues/177)) ([6fe0a1c](https://github.com/inclusive-design/adaptive-palette/commit/6fe0a1c90fb7d2825c15a81c3bb78fb906f2540d)).
* The "telegraphic translation" feature has been improved by allowing users to recall previously saved translations ([#194](https://github.com/inclusive-design/adaptive-palette/issues/194)) ([506cfd7](https://github.com/inclusive-design/adaptive-palette/commit/506cfd7bb9a0c8c852f6775dae10eef6e275829f)).
* The process for translating a telegraphic message into a full sentence has been simplified for better usability ([#163](https://github.com/inclusive-design/adaptive-palette/issues/163)) ([fc50a91](https://github.com/inclusive-design/adaptive-palette/commit/fc50a91a19461b6bccc9ecfeb65725e6ae53cb9f)).
* AI-suggested labels, words, and sentences are now visually distinguished from user inputs to provide clearer context ([#204](https://github.com/inclusive-design/adaptive-palette/issues/204)) ([ead7ea6](https://github.com/inclusive-design/adaptive-palette/commit/ead7ea6630c5365c805de1251c674d92bcaa5140)).
* The AI "thinking" state is now disabled by default ([#150](https://github.com/inclusive-design/adaptive-palette/issues/150)) ([90a0b73](https://github.com/inclusive-design/adaptive-palette/commit/90a0b7364bbdda20302b5ac80fbea294835b8f06)).

#### Bliss Symbol Rendering & UI

* Bliss symbols are now displayed alongside English sentences to improve multimodal reading comprehension ([#202](https://github.com/inclusive-design/adaptive-palette/issues/202)) ([e4fe2d6](https://github.com/inclusive-design/adaptive-palette/commit/e4fe2d6870d91998971ce9f9af29442ac8db0a57)).
* Symbol labels now dynamically update when a grammatical indicator is applied ([#155](https://github.com/inclusive-design/adaptive-palette/issues/155)) ([98abe67](https://github.com/inclusive-design/adaptive-palette/commit/98abe678b72e7eb99fcb610b83a1c2c04ab11755)).
* Message-level attribute tagging is now supported to provide additional context to composed messages ([#206](https://github.com/inclusive-design/adaptive-palette/issues/206)) ([23d48aa](https://github.com/inclusive-design/adaptive-palette/commit/23d48aa0d70664a260b4273b6e39bb68dd4c5831)).
* The "SVG builder string" and "search by vocabulary" features have been moved out of the main view and into dedicated modal dialogs for a cleaner interface ([#169](https://github.com/inclusive-design/adaptive-palette/issues/169)) ([54b2dd3](https://github.com/inclusive-design/adaptive-palette/commit/54b2dd3681da721b849dceb0c7b669da2a3fda1d)).
* General layout changes have been implemented to improve the overall user interface ([#175](https://github.com/inclusive-design/adaptive-palette/issues/175)) ([0eef263](https://github.com/inclusive-design/adaptive-palette/commit/0eef2632747167a6ebc61ca362ba8c1cc220cdd0)).

#### Data Management

* A "clear all saved data" button has been added to allow users to easily reset their application state ([#181](https://github.com/inclusive-design/adaptive-palette/issues/181)) ([058a78b](https://github.com/inclusive-design/adaptive-palette/commit/058a78b0da9ee651bb57921982b3781de3f75c76)).

#### Accessibility

* The standard `window.confirm()` dialog has been replaced with a fully accessible modal dialog ([#195](https://github.com/inclusive-design/adaptive-palette/issues/195)) ([826d922](https://github.com/inclusive-design/adaptive-palette/commit/826d9221eeeb1bbb37cbcefb120a3fcfa578d2e7)).

### Bug Fixes

* Edits to the user message are now properly guarded to prevent unintended modifications ([#197](https://github.com/inclusive-design/adaptive-palette/issues/197)) ([5702b12](https://github.com/inclusive-design/adaptive-palette/commit/5702b12f01af025f7214673d9eb8b4a32e1944b9)).

### Infrastructure

* Local storage has been replaced with IndexedDB to handle larger data payloads and improve application performance ([#212](https://github.com/inclusive-design/adaptive-palette/issues/212)) ([44eb7bd](https://github.com/inclusive-design/adaptive-palette/commit/44eb7bdbc0196f1f694f947ca26867019611185f)).
* The deployment process has been automated and fully implemented ([#216](https://github.com/inclusive-design/adaptive-palette/issues/216)) ([503790a](https://github.com/inclusive-design/adaptive-palette/commit/503790a2848f32e813ecf6f41d8a928ed745b116)).
* The application dependency for BCI-AV has been updated to the newly released version ([#210](https://github.com/inclusive-design/adaptive-palette/issues/210)) ([82671bb](https://github.com/inclusive-design/adaptive-palette/commit/82671bba1ec0822fb677e0fce7eb0610b960939d)).
* The `bliss_symbol_explanations.json` file has been updated and a new ID system has been implemented ([#126](https://github.com/inclusive-design/adaptive-palette/issues/126)) ([d973c57](https://github.com/inclusive-design/adaptive-palette/commit/d973c57d82020314b858e53a726a40b7e020302e)).
* General codebase refactoring and restructuring has been completed to improve long-term maintainability ([#188](https://github.com/inclusive-design/adaptive-palette/issues/188)) ([99c2567](https://github.com/inclusive-design/adaptive-palette/commit/99c25674f977fee12a3c0061b63742600b752322)).
* The automated test suite has been cleaned up and improved ([#189](https://github.com/inclusive-design/adaptive-palette/issues/189)) ([68979a2](https://github.com/inclusive-design/adaptive-palette/commit/68979a2ab0630f9cc314880798152c56937c3ca7)).
* Documentation for label lookups has been improved, and variable names have been adjusted for better code clarity ([#165](https://github.com/inclusive-design/adaptive-palette/issues/165)) ([6bcddd9](https://github.com/inclusive-design/adaptive-palette/commit/6bcddd9f8715408efa9938833eb570b9e2186eb8)).
* The legacy BMW palette has been safely removed from the codebase ([#145](https://github.com/inclusive-design/adaptive-palette/issues/145)) ([2511528](https://github.com/inclusive-design/adaptive-palette/commit/2511528274c1e110f393dae5f2ae6ac5f37e6e49)).

## 0.1.0 (2026-05-25)

### Features

#### Palette System

* Palettes are defined in JSON files with a CSS grid layout, where each cell specifies its position using
  `columnStart`, `columnSpan`, `rowStart`, and `rowSpan` properties.
* A cell type registry maps string keys to Preact components, allowing palette JSON files to reference components by
  name.
* Users can navigate between multiple palettes using a breadcrumb stack that supports a back button and layered
  navigation history.
* Palette JSON files are loaded lazily on demand as users navigate, reducing initial load time.
* A top-level "palette of palettes" allows users to choose from multiple available palettes.
* Branch-to-palette cells display a folded-corner visual style to indicate they link to another palette.

#### Bliss Symbol Rendering

* A shared `BlissSymbol` component combines an SVG graphic with a text label for consistent symbol display across the
  palette.
* Bliss symbols are rendered as SVGs using the `bliss-svg-builder` npm package.
* The Blissary BCI-AV ID map is loaded dynamically from a remote source rather than bundled as a submodule.
* SVG elements include proper ARIA markup, and the label of a selected Bliss symbol is announced to assistive
  technologies.

#### Symbol Encoding Area

* Users can compose Bliss symbol messages in a dedicated encoding area that displays selected symbols.
* An animated blinking insertion caret shows the current edit position within the encoding area.
* Users can move the caret and edit the symbol at its position, including adding, removing, or replacing modifiers and
  indicators.
* A symbol can be inserted at the beginning of the encoding area, and the entire area can be cleared with a dedicated
  button.

#### Modifiers & Indicators

* A modifiers palette allows users to add pre* and post-modifiers to the last symbol in the encoding area, with a
  button to remove the most recently added modifier.
* An indicators palette supports adding, removing, and replacing grammatical indicators on symbols.
* The Bliss symbols shown on the "remove indicator" and "remove modifier" buttons correctly use the imperative
  indicator form.

#### Keyboard & Navigation

* The symbol encoding area supports full keyboard navigation, including moving the caret forward and backward, and
  jumping to the start or end of the input.
* A voice keyboard cursor navigation mode allows users to move the cursor via speech input.
* A global "go back" keystroke listener allows users to navigate back from any palette.
* Palette navigation keystrokes continue to work correctly even when the symbol input area has focus.

#### Symbol Search

* Users can search for Bliss symbols by gloss (text description); results are displayed as a navigable palette.
* Users can search by BCI-AV ID, with the matching symbol shown as the first result.
* A separate dialog allows users to enter SVG builder strings directly to find or compose a symbol.
* The search text field is cleared when the user clicks the clear button, and dialogs can be shown or hidden as
  needed.

#### Ollama Model Integration (optional)

* The palette can connect to a locally running Ollama model instance to provide AI-assisted communication support.
* A dynamic sentence completions palette presents AI-generated continuations based on the current encoding area
  content.
* Users can configure the system prompt used for Ollama queries through an in-app dialog.
* Ollama responses support both streaming output and multiple completion candidates.

#### RAG Support (optional)

* An optional Retrieval-Augmented Generation (RAG) pipeline uses LangChain, a FAISS vector store, HuggingFace
  embeddings, and Ollama to answer questions from loaded documents.
* A script (`scripts/loadDocIntoVectorDb.js`) is provided to load documents into the vector database.
* RAG is disabled by default and can be enabled via `config/config.ts`.

#### Palette Generator App

* A standalone webapp (`apps/palette-generator`) is included for generating palette JSON definition files.

#### Accessibility

* `role="status"` is applied to search result and dialog status messages so assistive technologies announce updates
  automatically.
* The encoding display area carries `role="textbox"` to be correctly identified as an editable region by screen
  readers.
* Colour contrast has been improved for symbol cells and sentence completion buttons.
* Partial support for dark and high-contrast colour schemes has been added; light mode is enforced for now while full
  dark mode support is in progress.
* Labels, placeholder text, and static text across dialogs and search result views have been improved for clarity.

### Bug Fixes

* The column count calculation for the gloss search results palette was incorrect and has been corrected.
* Palette navigation keystrokes were being blocked when the symbol input area had focus; this has been resolved.
* The Bliss symbols assigned to the "remove indicator" and "remove modifier" buttons were incorrect and have been
  fixed.
* Command cells were using the wrong indicator symbol; they now correctly use the imperative form (BCI-AV ID 24670).
* The caret could previously move past the leftmost symbol; it is now constrained to valid positions.
* Deleting a symbol was incorrectly allowed when the caret was at the insertion start position; this is now blocked.
* The vector store on the server is now loaded as a singleton to avoid redundant model downloads.
* Dark mode is explicitly disabled while the full colour scheme implementation is in progress.

### Infrastructure

* The test runner has been migrated from Jest to Vitest, resolving long-standing compatibility issues.
* Renovate bot has been added to automate dependency update pull requests.
* A TypeScript strict type checking job has been added to CI, and all reported type errors have been resolved.
* Release-please has been configured for automated release management.
* `bliss-svg-builder` has been upgraded from alpha to rc.1.
* TypeScript, Vite, and ESLint have been upgraded to their latest versions.
* `npm-run-all` has been replaced with the actively maintained `npm-run-all2` package.

### Miscellaneous Chores

* release 0.1.0 ([#123](https://github.com/inclusive-design/adaptive-palette/issues/123)) ([2e34874](https://github.com/inclusive-design/adaptive-palette/commit/2e34874e898a2704e41004b50df74e16eb9d2148))
