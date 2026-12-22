// Runs against a real PostgreSQL test database: repositories, services and constraints together.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { closeDb } from "@/lib/db/client";
import { toFailure } from "@/lib/errors";
import type { Role, Viewer } from "@/lib/domain/types";
import { returnedQuantities } from "@/lib/repositories/orders";
import { listQueue } from "@/lib/repositories/returns";
import { openWithLookupCode } from "@/lib/services/auth";
import { getOrderForViewer } from "@/lib/services/orders";
import { addNote, changeStatus, createReturn, deleteReturn, getCustomerView, inspect, getStaffView, sendBack, updateReturn } from "@/lib/services/returns";
import { setWindowDays } from "@/lib/services/settings";
import { seed } from "../scripts/db.mjs";
import { testUrl } from "./test-db";

const user = (id: number, role: Role): Viewer => ({ kind: "user", user: { id, role, name: role, email: `${role}@example.com` } });
const ayse = user(1, "customer");
const mehmet = user(2, "customer");
const support = user(4, "support");
const warehouse = user(5, "warehouse");
const admin = user(6, "admin");

const bowls = (quantity: number, orderId = 1901, orderLineId = 3) => ({
  orderId,
  outcome: "refund",
  reasonCategory: "damaged",
  reason: "Cracked on arrival",
  lines: [{ orderLineId, quantity }],
});

beforeEach(() => seed(testUrl));
afterAll(closeDb);

describe("repositories", () => {
  it("pages the queue newest first", async () => {
    const first = await listQueue({ page: 1, pageSize: 5 });
    const second = await listQueue({ page: 2, pageSize: 5 });
    expect(first.total).toBe(9);
    expect(first.items).toHaveLength(5);
    expect(second.items).toHaveLength(4);
    expect(second.items.map((i) => i.id)).not.toContain(first.items[0]?.id);
  });

  it("searches the queue by order number or customer name", async () => {
    const find = async (search: string) => (await listQueue({ page: 1, pageSize: 20, search })).items;
    expect((await find("#1801")).map((i) => i.orderId)).toEqual([1801]);
    const byName = await find("elif");
    expect(byName.length).toBeGreaterThan(0);
    expect(byName.every((i) => i.customerName === "Elif Yilmaz")).toBe(true);
    expect(await find("nobody")).toEqual([]);
  });

  it("adds up returned quantities and skips rejected requests, also after closing", async () => {
    const { id } = await createReturn(ayse, bowls(2));
    expect((await returnedQuantities(1901)).get(3)).toBe(2);
    await changeStatus(support, id, { to: "Rejected" });
    expect((await returnedQuantities(1901)).get(3)).toBeUndefined();
    await changeStatus(support, id, { to: "Closed" });
    expect((await returnedQuantities(1901)).get(3)).toBeUndefined();
  });
});

describe("creating a return", () => {
  it("refuses more than ordered minus already returned", async () => {
    const { id } = await createReturn(ayse, bowls(1));
    await changeStatus(support, id, { to: "Approved" });
    await expect(createReturn(ayse, bowls(2))).rejects.toMatchObject({ status: 400 });
  });

  it("lets only one of two simultaneous requests take the last items", async () => {
    const results = await Promise.allSettled([createReturn(ayse, bowls(2)), createReturn(ayse, bowls(2))]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("allows one waiting request per order, and a new one after the decision", async () => {
    const { id } = await createReturn(ayse, bowls(1));
    await expect(createReturn(ayse, bowls(1))).rejects.toMatchObject({ status: 409 });
    await changeStatus(support, id, { to: "Approved" });
    await expect(createReturn(ayse, bowls(1))).resolves.toHaveProperty("id");
  });

  it("refuses a line from another order (R1)", async () => {
    await expect(createReturn(ayse, bowls(1, 1901, 8))).rejects.toMatchObject({ status: 400 });
  });

  it("refuses another customer's order", async () => {
    await expect(createReturn(mehmet, bowls(1))).rejects.toMatchObject({ status: 403 });
    await expect(getOrderForViewer(mehmet, 1901)).rejects.toMatchObject({ status: 403 });
  });

  it("refuses an order outside the window until the admin widens it", async () => {
    const late = bowls(1, 1842, 1);
    await expect(createReturn(ayse, late)).rejects.toMatchObject({ status: 409 });
    await setWindowDays(admin, { days: "45" });
    await expect(createReturn(ayse, late)).resolves.toHaveProperty("id");
  });

  it("checks the lookup code", async () => {
    await expect(openWithLookupCode({ orderId: "1901", lookupCode: "nope" })).rejects.toMatchObject({ status: 401 });
    await expect(openWithLookupCode({ orderId: "1901", lookupCode: "olive-1901" })).resolves.toHaveProperty("token");
  });
});

describe("hostile input", () => {
  it("refuses text the database cannot store", async () => {
    for (const reason of ["abc\u0000defgh", "abc\ud800defgh"]) {
      await expect(createReturn(ayse, { ...bowls(1), reason })).rejects.toMatchObject({ status: 400 });
    }
  });

  it("stops the sixth guess of a lookup code", async () => {
    const guess = () => openWithLookupCode({ orderId: "1902", lookupCode: "guess" });
    for (let i = 0; i < 5; i++) await expect(guess()).rejects.toMatchObject({ status: 401 });
    await expect(guess()).rejects.toMatchObject({ status: 429 });
  });

  it("answers 409, not 500, when a database rule is broken", () => {
    expect(toFailure({ code: "P2002" })).toMatchObject({ status: 409 });
    expect(toFailure({ code: "P2003" })).toMatchObject({ status: 409 });
  });
});

describe("editing a request", () => {
  it("replaces the items while the request waits", async () => {
    const { id } = await createReturn(ayse, bowls(1));
    await updateReturn(ayse, id, { ...bowls(2), reason: "Both are cracked" });
    const view = await getStaffView(support, id);
    expect(view.reason).toBe("Both are cracked");
    expect(view.lines.map((l) => l.quantity)).toEqual([2]);
    expect(view.history.map((h) => h.to)).toEqual(["Requested", "Requested"]);
    expect((await getCustomerView(ayse, id)).history.map((h) => h.status)).toEqual(["Requested"]);
    await expect(updateReturn(ayse, id, bowls(3))).rejects.toMatchObject({ status: 400 });
  });

  it("is only for the owner, and only before a decision", async () => {
    const { id } = await createReturn(ayse, bowls(1));
    await expect(updateReturn(mehmet, id, bowls(2))).rejects.toMatchObject({ status: 403 });
    await expect(updateReturn(support, id, bowls(2))).rejects.toMatchObject({ status: 403 });
    await changeStatus(support, id, { to: "Approved" });
    await expect(updateReturn(ayse, id, bowls(2))).rejects.toMatchObject({ status: 409 });
  });

  it("refuses a decision made on a page from before the edit", async () => {
    const { id } = await createReturn(ayse, bowls(1));
    await updateReturn(ayse, id, bowls(2));
    await expect(changeStatus(support, id, { to: "Approved", seen: 1 })).rejects.toMatchObject({ status: 409 });
    await changeStatus(support, id, { to: "Approved", seen: 2 });
  });
});

describe("deleting a request", () => {
  it("is only for the owner, only before a decision, and frees the items", async () => {
    const { id } = await createReturn(ayse, bowls(2));
    await addNote(support, id, { text: "Called" });
    await expect(deleteReturn(mehmet, id)).rejects.toMatchObject({ status: 403 });
    await expect(deleteReturn(support, id)).rejects.toMatchObject({ status: 403 });
    await deleteReturn(ayse, id);
    await expect(getCustomerView(ayse, id)).rejects.toMatchObject({ status: 404 });
    const again = await createReturn(ayse, bowls(2));
    await changeStatus(support, again.id, { to: "Approved" });
    await expect(deleteReturn(ayse, again.id)).rejects.toMatchObject({ status: 409 });
  });
});

describe("sending items back", () => {
  const parcel = { carrier: "Cargo company", trackingNumber: "TR-12345" };

  it("is for the owner of an approved return, with a usable tracking number", async () => {
    const { id } = await createReturn(ayse, bowls(1));
    await expect(sendBack(ayse, id, parcel)).rejects.toMatchObject({ status: 409 });
    await changeStatus(support, id, { to: "Approved" });
    await expect(sendBack(mehmet, id, parcel)).rejects.toMatchObject({ status: 403 });
    await expect(sendBack(ayse, id, { ...parcel, trackingNumber: "<b>" })).rejects.toMatchObject({ status: 400 });
    await sendBack(ayse, id, parcel);
    expect((await getCustomerView(ayse, id)).shipment).toMatchObject(parcel);
    expect(await getStaffView(warehouse, id)).toMatchObject(parcel);
  });
});

describe("undoing a mistaken approval", () => {
  it("is only for the admin, needs a reason and goes back to Requested", async () => {
    const { id } = await createReturn(ayse, bowls(1));
    await changeStatus(support, id, { to: "Approved" });
    await expect(changeStatus(support, id, { to: "Requested", reason: "Mistake" })).rejects.toMatchObject({ status: 403 });
    await expect(changeStatus(admin, id, { to: "Requested" })).rejects.toMatchObject({ status: 400 });
    await changeStatus(admin, id, { to: "Requested", reason: "SECRET wrong button" });
    expect((await getStaffView(admin, id)).status).toBe("Requested");
    expect(JSON.stringify(await getCustomerView(ayse, id))).not.toContain("SECRET");
  });

  it("is refused once the items have arrived, or while another request waits", async () => {
    const { id } = await createReturn(ayse, bowls(1));
    await changeStatus(support, id, { to: "Approved" });
    const next = await createReturn(ayse, bowls(1));
    await expect(changeStatus(admin, id, { to: "Requested", reason: "Mistake" })).rejects.toMatchObject({ status: 409 });
    await changeStatus(support, next.id, { to: "Rejected" });
    await changeStatus(warehouse, id, { to: "Received" });
    await expect(changeStatus(admin, id, { to: "Requested", reason: "Mistake" })).rejects.toMatchObject({ status: 409 });
  });
});

describe("processing a return", () => {
  it("walks the whole path and refuses Inspected before Received", async () => {
    const { id } = await createReturn(ayse, bowls(1));
    await changeStatus(support, id, { to: "Approved" });
    const [line] = (await getStaffView(warehouse, id)).lines;
    const results = [{ returnLineId: line?.id, result: "resellable" }];
    await expect(inspect(warehouse, id, { results })).rejects.toMatchObject({ status: 409 });
    await changeStatus(warehouse, id, { to: "Received" });
    await inspect(warehouse, id, { results });
    await changeStatus(support, id, { to: "Closed" });

    const view = await getCustomerView(ayse, id);
    expect(view.history.map((h) => h.status)).toEqual(["Requested", "Approved", "Received", "Inspected", "Closed"]);
  });

  it("never gives notes or the escalation note to the customer (FR-15)", async () => {
    const { id } = await createReturn(ayse, {
      ...bowls(1, 1842, 1),
      special: true,
      explanation: "The parcel arrived two weeks late.",
    });
    await addNote(support, id, { text: "SECRET-NOTE" });
    await expect(changeStatus(support, id, { to: "Escalated" })).rejects.toMatchObject({ status: 400 });
    await changeStatus(support, id, { to: "Escalated", reason: "SECRET-ESCALATION" });
    await expect(changeStatus(support, id, { to: "Approved", reason: "x" })).rejects.toMatchObject({ status: 403 });

    expect(JSON.stringify(await getCustomerView(ayse, id))).not.toContain("SECRET");
    await changeStatus(admin, id, { to: "Approved", reason: "Courier confirmed the delay." });

    const view = await getCustomerView(ayse, id);
    expect(view.decision).toMatchObject({ decision: "approved", reason: "Courier confirmed the delay." });
    expect(JSON.stringify(view)).not.toContain("SECRET");
    // the approval is a permission for this order, so a normal return is now accepted
    await expect(createReturn(ayse, bowls(1, 1842, 2))).resolves.toHaveProperty("id");
  });
});

describe("data model", () => {
  const query = async (sql: string) => {
    const client = new pg.Client({ connectionString: testUrl });
    await client.connect();
    try {
      return await client.query(sql);
    } finally {
      await client.end();
    }
  };

  it("keeps the current status equal to the last history row", async () => {
    const { id } = await createReturn(ayse, bowls(1));
    await changeStatus(support, id, { to: "Approved" });
    await changeStatus(warehouse, id, { to: "Received" });
    const mismatches = await query(`
      SELECT r.id FROM return_requests r
      WHERE r.status <> (SELECT h.to_status FROM status_history h WHERE h.return_id = r.id ORDER BY h.id DESC LIMIT 1)`);
    expect(mismatches.rowCount).toBe(0);
  });

  it("stores the moment of rejection and refuses a Rejected request without it", async () => {
    const { id } = await createReturn(ayse, bowls(1));
    await changeStatus(support, id, { to: "Rejected" });
    const saved = await query(`SELECT rejected_at FROM return_requests WHERE id = ${id}`);
    expect(saved.rows[0].rejected_at).not.toBeNull();
    await expect(query(`UPDATE return_requests SET rejected_at = NULL WHERE id = ${id}`)).rejects.toMatchObject({ code: "23514" });
  });

  it("does not keep lookup codes as plain text", async () => {
    const saved = await query("SELECT lookup_code_hash FROM orders WHERE id = 1901");
    expect(saved.rows[0].lookup_code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(saved.rows[0].lookup_code_hash).not.toContain("OLIVE");
  });
});

describe("database constraints", () => {
  it("rejects a return line that mixes two orders even without the application", async () => {
    const client = new pg.Client({ connectionString: testUrl });
    await client.connect();
    await expect(
      client.query("INSERT INTO return_lines (return_id, order_id, order_line_id, quantity) VALUES (1, 1801, 3, 1)"),
    ).rejects.toMatchObject({ code: "23503" });
    await client.end();
  });
});
