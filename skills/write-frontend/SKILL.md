---
name: write-frontend
description: Write or change the CasaMatch app in web/ (Preact, TypeScript, plain CSS). Use for any work under web/src — a new screen, button, gesture, style, call to the API — and before splitting or reviewing a component there.
---

# Write frontend code

The app is Preact 11 with TypeScript and no state library. The rules below are
React's own, cut down to what this app needs. `web/README.md` says what each
part does on the screen.

## Where code goes

| Folder        | Holds                                                                   | Never holds                           |
| ------------- | ----------------------------------------------------------------------- | ------------------------------------- |
| `model/`      | Types, and pure functions on them: words, prices, distances             | Preact, `fetch`, the DOM              |
| `source/`     | The HTTP API. `api.ts` is its shape, `toDeckCard.ts` turns it into ours | Anything drawn                        |
| `state/`      | Hooks that own the state of the app, one subject each                   | Markup                                |
| `ui/`         | Pieces used by more than one screen, and their hooks                    | Calls to `source`                     |
| `screens/`    | One file for each screen; its own pieces in `screens/<name>/`           | Rules about homes: those are `model/` |
| `fx/`, `pwa/` | Sounds and confetti; install and notifications                          |                                       |

`App.tsx` only puts state and screens together. New state goes in a hook of
`state/`, not there.

## Rules

1. **One thing per function.** When a component asks for data, follows a finger
   and draws three sections, it is five functions. Aim for 60 lines and split
   before 100. A function that only puts pieces together may be longer.
2. **Split by meaning, not by length.** A piece has a name a user or a designer
   would say (`VoteButtons`, `PriceHistory`) and takes few props. If it needs ten,
   the cut is in the wrong place.
3. **Keep the least state.** What can be worked out from props or state is a plain
   `const`, not another `useState`. Each piece of state has one owner: the closest
   parent of everybody who reads it.
4. **Effects are for the world outside**: listeners, timers, the network, focus.
   Not for deriving a value, and not for what a click does, which goes in its
   handler. Every effect undoes what it did.
5. **Logic with state or effects is a hook** with the name of its purpose
   (`usePhotoGestures`), never of its moment (`useMount`). Hooks run at the top of
   a component or hook, never in a condition or a loop.
6. **Drawing is pure.** The same props and state give the same markup; nothing is
   written, sent or timed while drawing.
7. **Lists have a `key` that belongs to the item**, not its index, unless the list
   never changes order.
8. **Compose, do not configure.** Two looks are two components or a child, not a
   pile of booleans. Three buttons alike are a list and a `map`.
9. **Name the numbers.** `DOUBLE_TAP = 300`, with its unit when it is not obvious.
   No `any`; `!` only where the line above proves it.
10. **Comments say why**, in one line. What the code does is in the names.
11. **Nothing is optimised on a guess.** `useCallback` and `useMemo` are for an
    effect that depends on them or a cost that was measured. What moves with a
    finger changes a CSS variable, not state (`ui/swipe/`).

## Work that repeats

Before adding a timer, a poll or a job at every scan, on either side, write next
to it how much one run costs and why it cannot run less often. Prefer, in order:
work done when something changes, work done when somebody asks and then kept, and
only last a timer. A timer stops while the page is hidden.

## Preact, not React

`class`, not `className`, on elements. `onInput` for text. `ref` arrives as a
prop: there is no `forwardRef`. Import from `preact/hooks`. No new package
without asking: the first load has a budget, and the build fails above it.

## Every screen

A button is a `<button type="button">` with a name a screen reader can say. What
changes by itself is said in the `role="status"` line (`say`, `warn`). A layer on
top is a `Dialog`, and the phone's "back" closes it. Nothing moves for who asks
for reduced motion. Try a long name, no photo, one item, no item, and a server
that answers with an error.

## Steps

1. Find the closest thing already there and do it the same way.
   Done when: you can name the file you are copying the shape from.
2. Put each part in its folder, pure functions first, with a `*.check.ts` for each
   new rule in `model/` or `source/`.
   Done when: no function you touched is over 100 lines without being only markup
   or only composition.
3. In `web/`: `npm run typecheck`, `npm test`, `npm run format:check`,
   `npm run build`.
   Done when: all four pass.
4. Look at it in a browser, 390 and 1280 pixels wide, and go through it with the
   keyboard.
   Done when: you have seen it, not only built it.

**Tidying up** changes no markup, text, class, style or request. Do it in a commit
of its own, and compare the built app before and after with the same gestures.

## Sources

[Thinking in React](https://react.dev/learn/thinking-in-react),
[Managing state](https://react.dev/learn/managing-state),
[You might not need an Effect](https://react.dev/learn/you-might-not-need-an-effect),
[Reusing logic with custom hooks](https://react.dev/learn/reusing-logic-with-custom-hooks),
[Preact: differences to React](https://preactjs.com/guide/v11/differences-to-react/).
