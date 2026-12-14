import { beforeEach, describe, expect, it, vi } from "vitest";
import { data, getRequest, jsonRequest, rawRequest, unparseableBodies } from "./routeTestUtils";

vi.mock("@/lib/datalayer", async () => (await import("./routeTestUtils")).datalayerModule);

import { GET, POST } from "@/app/api/login/route";

// This route has no session check (a question for James), so there are no 401 tests.

const URL = "/api/login";
const valid = { fname: "Ada", lname: "Lovelace", email: "Ada@Example.com" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("login: GET", () => {
  it.each([
    ["no email param", URL],
    ["blank email param", `${URL}?email=%20%20`],
  ])("%s → 400 without a lookup", async (_label, url) => {
    const res = await GET(getRequest(url));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Query param 'email' is required." });
    expect(data.users.getUser).not.toHaveBeenCalled();
  });

  it("unknown email → 404", async () => {
    const res = await GET(getRequest(`${URL}?email=nobody@example.com`));
    expect(res.status).toBe(404);
    expect(data.users.getUser).toHaveBeenCalledWith("nobody@example.com");
  });

  it("known email → the user record", async () => {
    const user = { fname: "Ada", lname: "Lovelace", email: "ada@example.com" };
    data.users.getUser.mockResolvedValueOnce(user);

    const res = await GET(getRequest(`${URL}?email=ada@example.com`));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(user);
  });
});

describe("login: POST invalid body → 400", () => {
  const bodies: [string, unknown, string][] = [
    ["missing fname", { ...valid, fname: undefined }, "Missing or invalid fields: fname."],
    ["blank lname", { ...valid, lname: "" }, "Missing or invalid fields: lname."],
    ["email not a string", { ...valid, email: 42 }, "Missing or invalid fields: email."],
    ["every field missing", {}, "Missing or invalid fields: fname, lname, email."],
    ["malformed email", { ...valid, email: "ada@example" }, "Provided email address is not valid."],
  ];

  it.each(bodies)("%s", async (_label, body, error) => {
    const res = await POST(jsonRequest(URL, "POST", body));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(data.users.getUser).not.toHaveBeenCalled();
    expect(data.users.createUser).not.toHaveBeenCalled();
  });

  it.each(unparseableBodies)("%s", async (_label, text, error) => {
    const res = await POST(rawRequest(URL, "POST", text));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(data.users.createUser).not.toHaveBeenCalled();
  });
});

describe("login: POST valid body", () => {
  it("existing email → 409 without creating", async () => {
    data.users.getUser.mockResolvedValueOnce({ email: "ada@example.com" });

    const res = await POST(jsonRequest(URL, "POST", valid));

    expect(res.status).toBe(409);
    expect(data.users.createUser).not.toHaveBeenCalled();
  });

  it("new email → 201, with names trimmed, email lowercased and unknown fields dropped", async () => {
    const body = { fname: " Ada ", lname: "Lovelace ", email: "Ada@Example.com", isAdmin: true };

    const res = await POST(jsonRequest(URL, "POST", body));

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ insertedId: "user-1" });
    expect(data.users.getUser).toHaveBeenCalledWith("ada@example.com");
    expect(data.users.createUser).toHaveBeenCalledWith({ fname: "Ada", lname: "Lovelace", email: "ada@example.com" });
  });
});
