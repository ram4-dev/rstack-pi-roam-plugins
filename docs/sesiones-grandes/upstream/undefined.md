# A change lost over an `undefined` property

**Do not post this.** What we hit is fixed in 1.12.0:
[79ebc061](https://github.com/earendil-works/pi/commit/79ebc061f9777c9253bdb07da4dff97832f118f2), 2026-12-24, "a kind
added while a page is open reaches it". The commit explains the cause: `kindView` listed a kind without an interface with
`implements: undefined`, "which is no JSON", and Chord's diff threw on it.

So for the maintainers the wrong part was the value, not the diff. `jsonCost` still throws on `undefined`
(`packages/chord/src/delta/diff.ts:496`, v1.12.0 and `main`):

```js
import { diffRevisions } from "@earendil-works/chord/delta";
diffRevisions({}, { a: { b: undefined } });
// TypeError: Cannot convert undefined or null to object
```

What may still be worth raising one day, as a question and not as this bug: when the delivery of a change fails, the
watchers never get it, and the next change can close their links (`PathError: unresolvable path`). We saw that on 1.10.0
through `kindView`. We have no case of it on 1.12.0, so there is nothing to report now.

For Pi Roam 1.10.0 and 1.11.0, updating to 1.12.0 is the fix.
