# Design system

Decided in DEC-024. The tokens live in `src/index.css`; `src/test/contrast.test.ts` checks them.

## What the site is for

One question: **which customers are worth a retention offer?** Every page either answers it (Home, Decide, Customer) or shows why the answer can be trusted (Evidence, Data and method, About).

## Rules

1. **Say it in a sentence first.** A page opens with the answer in words, then the figure behind it, then the detail.
2. **Two data colours, one meaning each.** Petrol (`primary`) is the group we contact and anything interactive. Rust (`risk`) is customers who left. Everything else is a neutral. No colour is the only carrier of a meaning.
3. **Rules and space, not boxes.** Sections are separated by a thin line. A box is used only for something the visitor operates.
4. **Type.** Headings in a serif already on the visitor's computer (Charter, Sitka or Cambria); text in the system typeface. No font is downloaded. Figures in tables and results use equal-width digits.
5. **Assumptions sit beside results.** The success rate is never shown without saying it was not measured.
6. **Every chart has words and numbers.** `Figure` takes a one-sentence reading and the data as a table.
7. **No decoration:** no emoji, count-up numbers, entrance animation or gradient. Movement is limited to colour changes on hover.
8. **Light first**, following the system preference until the visitor chooses.

## Layout

Usable from 320 px. The menu folds behind a button below 1024 px; the theme button stays beside it, one touch away. Text columns stop at about 68 characters. `e2e/layout.spec.ts` fails if any page is wider than the screen at 320, 375, 768, 1024 or 1440 px.

## States

| State | What the visitor sees |
|---|---|
| Results loading | Grey placeholder and the words "Loading the results" |
| Page arrived, app not ready | The finished page with its starting answer; its inputs and buttons are off, so nothing typed is lost |
| Shared link, app not ready | "Working out the answer for this link", never the answer to other inputs |
| Results missing | What failed and a button to try again |
| Scoring service asleep | After four seconds: that it is waking and can take about a minute |
| Scoring service unreachable | That it could not be reached, a retry button, and the recorded customers, which need no service |
| Input not usable | What is wrong, under that input; the last answer is withdrawn, not kept |
| "Your data" on an iPhone or iPad | That it needs a computer, before anything is downloaded |
| "Your data" at work | What is being done now, and a "Stop" button |
| "Your data", a choice changed | The result of the old choices is withdrawn; new amounts are worked out at once |
| "Your data", a file of current customers | Its own progress, "Stop" and errors, next to its file button; "Stop" keeps the trained model |
| "Your data", cells the model does not know | Per column: how many customers and an example, above the download button |
| "Your data", offers do not pay | That there is no list to make, instead of a file button |

## Addresses

The four inputs live in the address (`?value=&cost=&success=&budget=`), only when they differ from the shipped values. A copied link therefore shows the same answer. Old `/dashboard/...` addresses lead to the page that replaced them.
