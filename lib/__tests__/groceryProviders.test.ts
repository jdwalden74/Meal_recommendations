import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  groceryProviders,
  instacartProvider,
  plainListProvider,
} from "@/lib/grocery/providers";
import type { ShoppingListItem } from "@/lib/interfaces";

// Instacart is never called for real: `fetch` is stubbed.

const KEY = "keys.test-key";
const LINK = "https://customers.dev.instacart.tools/store/shopping_lists/123";

const item = (amount: number, unit: string, name: string): ShoppingListItem => ({ name, amount, unit, checked: false });

const fetchMock = vi.fn();

function linkResponse(body: unknown = { products_link_url: LINK }, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

/** The JSON body of the one request sent to Instacart. */
function sentBody() {
  return JSON.parse(fetchMock.mock.calls[0][1].body);
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("INSTACART_API_KEY", KEY);
  vi.stubEnv("INSTACART_API_URL", "");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("groceryProviders", () => {
  it("offers only the plain list when INSTACART_API_KEY is not set", () => {
    vi.stubEnv("INSTACART_API_KEY", "");
    expect(groceryProviders().map((p) => p.id)).toEqual(["plain_list"]);
  });

  it("adds Instacart after the plain list once the key is set", () => {
    expect(groceryProviders().map((p) => p.id)).toEqual(["plain_list", "instacart"]);
  });
});

describe("plainListProvider", () => {
  it("shows the basket as a list without calling anything", async () => {
    expect(await plainListProvider.prepare("Week of Dec 28", [item(2, "cup", "flour")])).toEqual({ kind: "list" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("instacartProvider", () => {
  it("posts the title and items to the development server with the key, and returns the link", async () => {
    fetchMock.mockResolvedValueOnce(linkResponse());

    const result = await instacartProvider.prepare("Week of Dec 28", [item(2, "cup", "flour")]);

    expect(result).toEqual({ kind: "redirect", url: LINK });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://connect.dev.instacart.tools/idp/v1/products/products_link");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe(`Bearer ${KEY}`);
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(sentBody().title).toBe("Week of Dec 28");
  });

  it("uses INSTACART_API_URL when it is set", async () => {
    vi.stubEnv("INSTACART_API_URL", "https://connect.instacart.com");
    fetchMock.mockResolvedValueOnce(linkResponse());

    await instacartProvider.prepare("List", [item(1, "lb", "rice")]);

    expect(fetchMock.mock.calls[0][0]).toBe("https://connect.instacart.com/idp/v1/products/products_link");
  });

  it.each([
    ["teaspoons", item(1.5, "tsp", "cumin"), { display_text: "1.5 tsp cumin", line_item_measurements: [{ quantity: 1.5, unit: "teaspoon" }] }],
    ["tablespoons", item(3, "tbsp", "olive oil"), { display_text: "3 tbsp olive oil", line_item_measurements: [{ quantity: 3, unit: "tablespoon" }] }],
    ["cups", item(2, "cup", "flour"), { display_text: "2 cup flour", line_item_measurements: [{ quantity: 2, unit: "cup" }] }],
    ["ounces", item(8, "oz", "cheddar"), { display_text: "8 oz cheddar", line_item_measurements: [{ quantity: 8, unit: "ounce" }] }],
    ["pounds", item(1.25, "lb", "chicken"), { display_text: "1.25 lb chicken", line_item_measurements: [{ quantity: 1.25, unit: "pound" }] }],
    ["cans", item(2, "can", "black beans"), { display_text: "2 can black beans", line_item_measurements: [{ quantity: 2, unit: "can" }] }],
    ["a plain count as each", item(3, "", "eggs"), { display_text: "3 eggs", line_item_measurements: [{ quantity: 3, unit: "each" }] }],
    ["a unit Instacart doesn't list by name only", item(4, "clove", "garlic"), { display_text: "4 clove garlic" }],
    ["a unit named like an object property by name only", item(1, "constructor", "tofu"), { display_text: "1 constructor tofu" }],
    ["an unknown amount by name only", item(0, "", "cilantro"), {}],
  ])("sends %s", async (_case, basketItem, expected) => {
    fetchMock.mockResolvedValueOnce(linkResponse());

    await instacartProvider.prepare("List", [basketItem]);

    expect(sentBody().line_items).toEqual([{ name: basketItem.name, ...expected }]);
  });

  it("refuses to call Instacart without a key", async () => {
    vi.stubEnv("INSTACART_API_KEY", "");

    await expect(instacartProvider.prepare("List", [])).rejects.toThrow("INSTACART_API_KEY is not set.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws with Instacart's status when the request fails", async () => {
    fetchMock.mockResolvedValueOnce(new Response("unauthorized", { status: 401 }));

    await expect(instacartProvider.prepare("List", [])).rejects.toThrow("Instacart returned 401: unauthorized");
  });

  it("throws when the response has no link", async () => {
    fetchMock.mockResolvedValueOnce(linkResponse({}));

    await expect(instacartProvider.prepare("List", [])).rejects.toThrow("Instacart returned no products_link_url.");
  });
});
