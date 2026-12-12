---
name: datalayer-change
description: How to add or change a MongoDB data-layer method or class in lib/datalayer.ts, with mocked-Mongo tests that prove every query is filtered by userId. Use for any new collection, query, insert, update or delete.
---

# Data layer changes

All MongoDB access goes through classes in `lib/datalayer.ts` that extend `DataLayer` (which gives
`getDb()`). Types go in `lib/interfaces.ts`. Tests are in `lib/__tests__/datalayer.test.ts`, which
replaces `lib/db.ts` with an in-memory mock, so no test touches a real database.

## Rules

- **Every query is scoped to the user.** Every `find`, `findOne`, `insertOne`, `updateOne`,
  `findOneAndUpdate` and `deleteOne`/`deleteMany` filter includes `userId`, and the method takes
  `userId` as its first argument. The only exception is the `UserData` class itself.
- **`userId` comes from the caller (the session), never from the document body.** When a method
  takes a document, set `userId` from the argument after spreading the input, so a `userId` inside
  the input can't override it.
- **Server-set fields** (`createdAt`, `updatedAt`, `ratedAt`…) are set in the method, not taken from
  input.
- **By id:** `{ userId, _id: new ObjectId(id) }`. Never `_id` alone.
- Keep public method signatures stable; other code and tests depend on them.

## Tests: required for every new or changed method (James, 2026-12-12)

Add a `describe("<Class>.<method>")` block in `lib/__tests__/datalayer.test.ts` using its existing
helpers (`coll(name)`, `ALICE`, `BOB`, `ID`, fake timers set to `NOW`):

1. **Exact filter:** assert the exact filter object sent to Mongo, e.g.
   `expect(coll("recipes").findOne).toHaveBeenCalledWith({ userId: ALICE, _id: new ObjectId(ID) })`.
2. **Exact update / document:** for writes, assert the exact `$set` / inserted document, including
   server-set timestamps (`NOW`).
3. **Cross-user isolation:** show that the same call for `BOB` targets a different filter, and that
   a `userId: BOB` smuggled into ALICE's input doesn't change the filter or the stored `userId`.
4. **Edge cases the method handles** (not found → `null`, empty results, upsert creating vs.
   updating).

Mock return values with `coll(name).findOne.mockResolvedValueOnce(...)` etc. If the method uses a
collection method the mock doesn't have yet, add it to `makeCollection()` in the test file.

## Before finishing

Run the `check` skill.
