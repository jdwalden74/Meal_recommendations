import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashSecretToken } from "@/lib/secretToken";

// The data layer is mocked: no MongoDB.

const lists = vi.hoisted(() => ({ requestApproval: vi.fn() }));

vi.mock("@/lib/datalayer", () => ({
  ShoppingListData: function ShoppingListData() {
    return lists;
  },
}));

import { issueApprovalToken } from "@/lib/grocery/approval";

const NOW = new Date("2027-01-03T09:00:00Z");
const USER = "user@example.com";
const LIST_ID = "64b7f0c2a1b2c3d4e5f60718";

beforeEach(() => {
  lists.requestApproval.mockReset();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("issueApprovalToken", () => {
  it("stores only the token's hash, expiring 48 hours from now, and returns the token", async () => {
    lists.requestApproval.mockResolvedValueOnce({ _id: LIST_ID });

    const token = await issueApprovalToken(USER, LIST_ID);

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(lists.requestApproval).toHaveBeenCalledWith(
      USER,
      LIST_ID,
      hashSecretToken(token!),
      new Date("2027-01-05T09:00:00Z")
    );
  });

  it("gives a different token each time", async () => {
    lists.requestApproval.mockResolvedValue({ _id: LIST_ID });

    expect(await issueApprovalToken(USER, LIST_ID)).not.toBe(await issueApprovalToken(USER, LIST_ID));
  });

  it("returns null when the list isn't the user's or was already sent", async () => {
    lists.requestApproval.mockResolvedValueOnce(null);

    expect(await issueApprovalToken(USER, LIST_ID)).toBeNull();
  });
});
