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

const { put } = vi.hoisted(() => ({
  put: vi.fn(async () => ({ url: "https://blob.example/photo.jpg" })),
}));

vi.mock("next-auth", async () => (await import("./routeTestUtils")).nextAuthModule);
vi.mock("@/lib/auth", async () => (await import("./routeTestUtils")).authModule);
vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);
vi.mock("@vercel/blob", () => ({ put }));

import { GET as listRecipes, POST as createRecipe } from "@/app/api/cookbook/route";
import {
  DELETE as deleteRecipe,
  GET as getRecipe,
  PUT as updateRecipe,
} from "@/app/api/cookbook/[id]/route";
import { POST as uploadPhoto } from "@/app/api/cookbook/upload/route";

const URL = "/api/cookbook";
const ID_URL = "/api/cookbook/r1";
const UPLOAD_URL = "/api/cookbook/upload";
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const macros = { calories: 500, protein: 30, carbs: 40, fat: 20 };
const valid = {
  title: "Chili",
  ingredients: [{ name: "beans", amount: 1, unit: "can" }],
  steps: [{ text: "Simmer", timerSeconds: 600, timerLabel: "Sauce" }],
  servings: 2,
  macros,
};

const STEP_ERROR = "each of steps must be { text ≤ 500 chars, timerSeconds? whole 5–21600, timerLabel? ≤ 40 chars }";

const asNext = (request: Request) => new NextRequest(request);
const idParams = () => ({ params: Promise.resolve({ id: "r1" }) });

function uploadRequest(file?: File): NextRequest {
  const form = new FormData();
  if (file) form.append("file", file);
  return asNext(new Request(`http://localhost${UPLOAD_URL}`, { method: "POST", body: form }));
}

function expectNoUpload() {
  expect(put).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  signInAs("user@example.com");
});

describe("cookbook: no session → 401", () => {
  const calls: [string, () => Promise<Response>][] = [
    ["GET /cookbook", () => listRecipes(asNext(getRequest(URL)))],
    ["POST /cookbook", () => createRecipe(asNext(jsonRequest(URL, "POST", valid)))],
    ["GET /cookbook/[id]", () => getRecipe(asNext(getRequest(ID_URL)), idParams())],
    ["PUT /cookbook/[id]", () => updateRecipe(asNext(jsonRequest(ID_URL, "PUT", valid)), idParams())],
    ["DELETE /cookbook/[id]", () => deleteRecipe(asNext(getRequest(ID_URL)), idParams())],
    ["POST /cookbook/upload", () => uploadPhoto(uploadRequest(new File(["x"], "a.jpg", { type: "image/jpeg" })))],
  ];

  for (const [route, call] of calls) {
    for (const [label, session] of signedOutSessions) {
      it(`${route} with ${label}`, async () => {
        setSession(session);
        const res = await call();
        expect(res.status).toBe(401);
        expectNoDataAccess();
        expectNoUpload();
      });
    }

    it(`${route} keeps its 401 body`, async () => {
      setSession(null);
      const res = await call();
      expect(await res.json()).toEqual({ error: "Unauthorized" });
    });
  }
});

describe("cookbook: POST invalid body → 400", () => {
  const bodies: [string, unknown, string][] = [
    ["missing title", { ...valid, title: undefined }, "title is required"],
    ["blank title", { ...valid, title: "   " }, "title is required"],
    ["numeric title", { ...valid, title: 7 }, "title is required"],
    ["ingredients not an array", { ...valid, ingredients: "beans" }, "ingredients must be an array"],
    ["steps not an array", { ...valid, steps: "Simmer" }, "steps must be an array"],
    ["servings 0", { ...valid, servings: 0 }, "servings must be a positive number"],
    ["servings as string", { ...valid, servings: "2" }, "servings must be a positive number"],
    ["missing macros", { ...valid, macros: undefined }, "macros must include calories, protein, carbs, and fat, each a number ≥ 0"],
    ["macros missing fat", { ...valid, macros: { ...macros, fat: undefined } }, "macros must include calories, protein, carbs, and fat, each a number ≥ 0"],
    ["negative ingredient amount", { ...valid, ingredients: [{ name: "beans", amount: -1, unit: "can" }] }, "each of ingredients must be { name, amount ≥ 0, unit }"],
    ["title over 200 characters", { ...valid, title: "x".repeat(201) }, "title must be at most 200 characters"],
    ["tags not an array", { ...valid, tags: "dinner" }, "tags must be an array"],
    ["step as plain text (old format)", { ...valid, steps: ["Simmer"] }, STEP_ERROR],
    ["step timer over 6 hours", { ...valid, steps: [{ text: "Smoke", timerSeconds: 21601 }] }, STEP_ERROR],
    ["step text over 500 characters", { ...valid, steps: [{ text: "x".repeat(501) }] }, STEP_ERROR],
  ];

  for (const [label, body, message] of bodies) {
    it(label, async () => {
      const res = await createRecipe(asNext(jsonRequest(URL, "POST", body)));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe(message);
      expectNoDataAccess();
    });
  }
});

describe("cookbook: PUT invalid body → 400", () => {
  it("no known fields (only userId)", async () => {
    const res = await updateRecipe(
      asNext(jsonRequest(ID_URL, "PUT", { userId: "someone-else@example.com" })),
      idParams()
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("No valid fields to update");
    expectNoDataAccess();
  });

  it("an invalid known field", async () => {
    const res = await updateRecipe(asNext(jsonRequest(ID_URL, "PUT", { servings: 0 })), idParams());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("servings must be a positive number");
    expectNoDataAccess();
  });

  it("a step with a timer label over 40 characters", async () => {
    const steps = [{ text: "Bake", timerSeconds: 1500, timerLabel: "x".repeat(41) }];
    const res = await updateRecipe(asNext(jsonRequest(ID_URL, "PUT", { steps })), idParams());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(STEP_ERROR);
    expectNoDataAccess();
  });

  it("savedToCookbook that is not true or false", async () => {
    const res = await updateRecipe(asNext(jsonRequest(ID_URL, "PUT", { savedToCookbook: "yes" })), idParams());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("savedToCookbook must be true or false");
    expectNoDataAccess();
  });

  it("lastCooked that is not a valid date", async () => {
    const res = await updateRecipe(asNext(jsonRequest(ID_URL, "PUT", { lastCooked: "2026-13-01" })), idParams());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("lastCooked must be an ISO date");
    expectNoDataAccess();
  });
});

describe("cookbook: unparseable JSON → 400", () => {
  const writes: [string, (text: string) => Promise<Response>][] = [
    ["POST", (text) => createRecipe(asNext(rawRequest(URL, "POST", text)))],
    ["PUT", (text) => updateRecipe(asNext(rawRequest(ID_URL, "PUT", text)), idParams())],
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

describe("cookbook: upload invalid file → 400", () => {
  const cases: [string, () => NextRequest, string][] = [
    ["no file", () => uploadRequest(), "No file provided"],
    [
      "not an image",
      () => uploadRequest(new File(["x"], "a.pdf", { type: "application/pdf" })),
      "File must be an image (jpeg, png, webp, heic)",
    ],
    [
      "over 10 MB",
      () => uploadRequest(new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], "a.jpg", { type: "image/jpeg" })),
      "File must be under 10 MB",
    ],
    [
      "SVG (can carry script)",
      () => uploadRequest(new File(["<svg/>"], "a.svg", { type: "image/svg+xml" })),
      "File must be an image (jpeg, png, webp, heic)",
    ],
    ["empty type", () => uploadRequest(new File(["x"], "a.jpg", { type: "" })), "File must be an image (jpeg, png, webp, heic)"],
    [
      "type naming an object property",
      () => uploadRequest(new File(["x"], "a.jpg", { type: "constructor" })),
      "File must be an image (jpeg, png, webp, heic)",
    ],
    ["JSON instead of form data", () => asNext(jsonRequest(UPLOAD_URL, "POST", {})), "Body must be multipart form data"],
  ];

  for (const [label, request, message] of cases) {
    it(label, async () => {
      const res = await uploadPhoto(request());
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe(message);
      expectNoUpload();
    });
  }
});

describe("cookbook: upload names the stored file from its type", () => {
  const cases: [string, File, string][] = [
    ["HTML name sent as JPEG", new File(["x"], "evil.html", { type: "image/jpeg" }), "jpg"],
    ["no extension, PNG", new File(["x"], "photo", { type: "image/png" }), "png"],
    ["upper-case JPEG name", new File(["x"], "IMG.JPEG", { type: "image/jpeg" }), "jpg"],
    ["HEIF", new File(["x"], "a.heif", { type: "image/heif" }), "heif"],
    ["exactly 10 MB", new File([new Uint8Array(MAX_UPLOAD_BYTES)], "a.webp", { type: "image/webp" }), "webp"],
  ];

  for (const [label, file, ext] of cases) {
    it(label, async () => {
      const res = await uploadPhoto(uploadRequest(file));
      expect(res.status).toBe(201);
      expect(put).toHaveBeenCalledWith(
        expect.stringMatching(new RegExp(`^cookbook/user@example\\.com/\\d+\\.${ext}$`)),
        expect.any(File),
        { access: "public" }
      );
    });
  }
});

describe("cookbook: valid requests are scoped to the signed-in user", () => {
  it("GET /cookbook passes the user and filters", async () => {
    const res = await listRecipes(asNext(getRequest(`${URL}?search=chi&tag=dinner&favorites=true`)));
    expect(res.status).toBe(200);
    expect(data.recipes.getRecipes).toHaveBeenCalledWith("user@example.com", {
      search: "chi",
      tag: "dinner",
      favoritesOnly: true,
    });
  });

  it.each(["all", "mine", "generated"])("GET /cookbook?view=%s passes the view", async (view) => {
    const res = await listRecipes(asNext(getRequest(`${URL}?view=${view}`)));
    expect(res.status).toBe(200);
    expect(data.recipes.getRecipes).toHaveBeenCalledWith("user@example.com", {
      search: undefined,
      tag: undefined,
      favoritesOnly: false,
      view,
    });
  });

  it("GET /cookbook with an unknown view → 400", async () => {
    const res = await listRecipes(asNext(getRequest(`${URL}?view=everything`)));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("view must be one of all, mine, generated");
    expectNoDataAccess();
  });

  it("POST stores the recipe for the signed-in user, ignoring a body userId", async () => {
    const res = await createRecipe(
      asNext(jsonRequest(URL, "POST", { ...valid, title: " Chili ", userId: "someone-else@example.com" }))
    );
    expect(res.status).toBe(201);
    expect(data.recipes.createRecipe).toHaveBeenCalledWith({
      ...valid,
      userId: "user@example.com",
      title: "Chili",
      tags: [],
      notes: undefined,
      photoUrl: undefined,
      isFavorite: false,
    });
  });

  it("GET /cookbook/[id] reads with the signed-in user", async () => {
    data.recipes.getRecipe.mockResolvedValueOnce({ title: "Chili" });
    const res = await getRecipe(asNext(getRequest(ID_URL)), idParams());
    expect(res.status).toBe(200);
    expect(data.recipes.getRecipe).toHaveBeenCalledWith("user@example.com", "r1");
  });

  it("PUT updates only known fields for the signed-in user", async () => {
    data.recipes.updateRecipe.mockResolvedValueOnce({ title: "New" });
    const res = await updateRecipe(
      asNext(jsonRequest(ID_URL, "PUT", { title: "New", userId: "someone-else@example.com" })),
      idParams()
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ title: "New" });
    expect(data.recipes.updateRecipe).toHaveBeenCalledWith("user@example.com", "r1", { title: "New" });
  });

  it("PUT a recipe that isn't the user's (nothing matched) → 404", async () => {
    data.recipes.updateRecipe.mockResolvedValueOnce(null);
    const res = await updateRecipe(asNext(jsonRequest(ID_URL, "PUT", { title: "New" })), idParams());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found" });
  });

  it("PUT stores structured steps as sent", async () => {
    const steps = [{ text: "Chop" }, { text: "Bake", timerSeconds: 1500, timerLabel: "Oven" }];
    data.recipes.updateRecipe.mockResolvedValueOnce({ title: "Chili", steps });
    const res = await updateRecipe(asNext(jsonRequest(ID_URL, "PUT", { steps })), idParams());
    expect(res.status).toBe(200);
    expect(data.recipes.updateRecipe).toHaveBeenCalledWith("user@example.com", "r1", { steps });
  });

  it("PUT stores lastCooked as a Date (Mark as cooked)", async () => {
    const cookedAt = "2026-12-18T19:30:00.000Z";
    data.recipes.updateRecipe.mockResolvedValueOnce({ title: "Chili", lastCooked: cookedAt });
    const res = await updateRecipe(asNext(jsonRequest(ID_URL, "PUT", { lastCooked: cookedAt })), idParams());
    expect(res.status).toBe(200);
    expect(data.recipes.updateRecipe).toHaveBeenCalledWith("user@example.com", "r1", {
      lastCooked: new Date(cookedAt),
    });
  });

  it("PUT saves a generated recipe to the cookbook (Save to my cookbook)", async () => {
    data.recipes.updateRecipe.mockResolvedValueOnce({ title: "Curry", savedToCookbook: true });
    const res = await updateRecipe(asNext(jsonRequest(ID_URL, "PUT", { savedToCookbook: true })), idParams());
    expect(res.status).toBe(200);
    expect(data.recipes.updateRecipe).toHaveBeenCalledWith("user@example.com", "r1", { savedToCookbook: true });
  });

  it("DELETE deletes with the signed-in user", async () => {
    data.recipes.deleteRecipe.mockResolvedValueOnce({ deletedCount: 1 });
    const res = await deleteRecipe(asNext(getRequest(ID_URL)), idParams());
    expect(res.status).toBe(200);
    expect(data.recipes.deleteRecipe).toHaveBeenCalledWith("user@example.com", "r1");
  });

  it("upload stores the photo under the signed-in user's folder", async () => {
    const res = await uploadPhoto(uploadRequest(new File(["x"], "a.jpg", { type: "image/jpeg" })));
    expect(res.status).toBe(201);
    expect(put).toHaveBeenCalledWith(
      expect.stringMatching(/^cookbook\/user@example\.com\/\d+\.jpg$/),
      expect.any(File),
      { access: "public" }
    );
  });
});
