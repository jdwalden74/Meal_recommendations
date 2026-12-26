import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  data,
  expectNoDataAccess,
  getRequest,
  jsonRequest,
  rawRequest,
  setSession,
  signInAs,
  signedOutSessions,
  unparseableBodies,
} from "./routeTestUtils";

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);

import { GET as getLists, POST as createList } from "@/app/api/shopping-list/route";
import { DELETE as deleteList, PUT as updateList } from "@/app/api/shopping-list/[id]/route";

const URL = "/api/shopping-list";
const ID_URL = "/api/shopping-list/l1";
const item = { name: "beans", amount: 1, unit: "can", checked: false };

const asNext = (request: Request) => new NextRequest(request);
const idParams = () => ({ params: Promise.resolve({ id: "l1" }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  signInAs("user@example.com");
});

describe("shopping-list: no session → 401", () => {
  const calls: [string, () => Promise<Response>][] = [
    ["GET /shopping-list", () => getLists()],
    ["POST /shopping-list", () => createList(asNext(jsonRequest(URL, "POST", { name: "Week" })))],
    ["PUT /shopping-list/[id]", () => updateList(asNext(jsonRequest(ID_URL, "PUT", { name: "Week" })), idParams())],
    ["DELETE /shopping-list/[id]", () => deleteList(asNext(getRequest(ID_URL)), idParams())],
  ];

  for (const [route, call] of calls) {
    for (const [label, session] of signedOutSessions) {
      it(`${route} with ${label}`, async () => {
        setSession(session);
        const res = await call();
        expect(res.status).toBe(401);
        expectNoDataAccess();
      });
    }

    it(`${route} keeps its 401 body`, async () => {
      setSession(null);
      const res = await call();
      expect(await res.json()).toEqual({ error: "Unauthorized" });
    });
  }
});

describe("shopping-list: invalid body → 400", () => {
  const cases: [string, () => Promise<Response>, string][] = [
    ["POST missing name", () => createList(asNext(jsonRequest(URL, "POST", {}))), "name is required"],
    ["POST blank name", () => createList(asNext(jsonRequest(URL, "POST", { name: "  " }))), "name is required"],
    ["POST numeric name", () => createList(asNext(jsonRequest(URL, "POST", { name: 7 }))), "name is required"],
    [
      "PUT with no known fields",
      () => updateList(asNext(jsonRequest(ID_URL, "PUT", { items: "beans", userId: "x" })), idParams()),
      "No valid fields to update",
    ],
    [
      "POST item without checked",
      () => createList(asNext(jsonRequest(URL, "POST", { name: "Week", items: [{ name: "beans", amount: 1, unit: "can" }] }))),
      "each of items must be { name, amount ≥ 0, unit, checked }",
    ],
    ["PUT blank name", () => updateList(asNext(jsonRequest(ID_URL, "PUT", { name: "  " })), idParams()), "name is required"],
  ];

  for (const [label, call, message] of cases) {
    it(label, async () => {
      const res = await call();
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe(message);
      expectNoDataAccess();
    });
  }
});

describe("shopping-list: unparseable JSON → 400", () => {
  const writes: [string, (text: string) => Promise<Response>][] = [
    ["POST", (text) => createList(asNext(rawRequest(URL, "POST", text)))],
    ["PUT", (text) => updateList(asNext(rawRequest(ID_URL, "PUT", text)), idParams())],
  ];
  for (const [method, write] of writes) {
    for (const [label, text, message] of unparseableBodies) {
      it(`${method} with ${label}`, async () => {
        const res = await write(text);
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe(message);
        expectNoDataAccess();
      });
    }
  }
});

describe("shopping-list: valid requests are scoped to the signed-in user", () => {
  it("GET reads the signed-in user's lists", async () => {
    const res = await getLists();
    expect(res.status).toBe(200);
    expect(data.lists.getLists).toHaveBeenCalledWith("user@example.com");
  });

  it("POST creates the list for the signed-in user, ignoring a body userId", async () => {
    const res = await createList(
      asNext(jsonRequest(URL, "POST", { name: " Week ", items: [item], userId: "someone-else@example.com" }))
    );
    expect(res.status).toBe(201);
    expect(data.lists.createList).toHaveBeenCalledWith({
      userId: "user@example.com",
      name: "Week",
      items: [item],
    });
  });

  it("POST with recipeId reads the recipe as the signed-in user and copies its ingredients", async () => {
    data.recipes.getRecipe.mockResolvedValueOnce({
      ingredients: [{ name: "beans", amount: 1, unit: "can" }],
    });
    const res = await createList(asNext(jsonRequest(URL, "POST", { name: "Chili", recipeId: "r1" })));
    expect(res.status).toBe(201);
    expect(data.recipes.getRecipe).toHaveBeenCalledWith("user@example.com", "r1");
    expect(data.lists.createList).toHaveBeenCalledWith({
      userId: "user@example.com",
      name: "Chili",
      items: [{ ...item, recipeId: "r1" }],
    });
  });

  it("PUT updates only name and items for the signed-in user", async () => {
    data.lists.updateList.mockResolvedValueOnce({ name: "Week" });
    const res = await updateList(
      asNext(jsonRequest(ID_URL, "PUT", { name: " Week ", items: [item], userId: "someone-else@example.com" })),
      idParams()
    );
    expect(res.status).toBe(200);
    expect(data.lists.updateList).toHaveBeenCalledWith("user@example.com", "l1", {
      name: "Week",
      items: [item],
    });
    expect(await res.json()).toEqual({ name: "Week" });
  });

  it("PUT a list that isn't the user's (nothing matched) → 404", async () => {
    data.lists.updateList.mockResolvedValueOnce(null);
    const res = await updateList(asNext(jsonRequest(ID_URL, "PUT", { name: "Week" })), idParams());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found" });
  });

  it("DELETE deletes with the signed-in user", async () => {
    data.lists.deleteList.mockResolvedValueOnce({ deletedCount: 1 });
    const res = await deleteList(asNext(getRequest(ID_URL)), idParams());
    expect(res.status).toBe(200);
    expect(data.lists.deleteList).toHaveBeenCalledWith("user@example.com", "l1");
  });
});
