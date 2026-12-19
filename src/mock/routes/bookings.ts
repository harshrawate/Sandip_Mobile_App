import type { Booking, BookingStatus } from "../../api/types";
import { ApiError } from "../../lib/errors";
import { STAFF, type Router } from "../router";
import { QueryReader, bodyObject, fieldError, unprocessable, wrongType } from "../validation";

const STATUSES = ["new", "contacted", "visited", "closed"] as const;

/** Mirrors the admin side of backend/app/routers/bookings.py. */
export function registerBookingRoutes(r: Router): void {
  r.register(
    "GET",
    "/api/admin/bookings",
    (ctx) => {
      const rd = new QueryReader(ctx.query);
      const status = rd.str("status") === undefined ? undefined : rd.oneOf("status", STATUSES, "new");
      const limit = rd.int("limit", { def: 20, min: 1, max: 100 });
      const offset = rd.int("offset", { def: 0, min: 0 });
      rd.done();
      const rows = ctx.db.bookings
        .filter((b) => status === undefined || b.status === status)
        .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.id - a.id));
      ctx.setTotal(rows.length);
      return rows.slice(offset, offset + limit);
    },
    { roles: STAFF },
  );

  r.register(
    "PATCH",
    "/api/admin/bookings/:id",
    ({ db, params, body, user }): Booking => {
      const id = Number(params.id);
      if (!Number.isInteger(id)) throw unprocessable([fieldError(["path", "booking_id"], "Input should be a valid integer, unable to parse string as an integer", "int_parsing")]);
      const b = bodyObject(body);
      const errors = [];
      let status: BookingStatus | undefined;
      if (b.status !== undefined && b.status !== null) {
        if (typeof b.status === "string" && (STATUSES as readonly string[]).includes(b.status)) status = b.status as BookingStatus;
        else errors.push(fieldError(["body", "status"], "Input should be 'new', 'contacted', 'visited' or 'closed'", "enum"));
      }
      let note: string | undefined;
      if (b.note !== undefined && b.note !== null) {
        if (typeof b.note !== "string") errors.push(wrongType("note", "string"));
        else if (b.note.length > 2000) errors.push(fieldError(["body", "note"], "String should have at most 2000 characters", "string_too_long"));
        else note = b.note;
      }
      if (errors.length) throw unprocessable(errors);
      const booking = db.bookings.find((x) => x.id === id);
      if (!booking) throw new ApiError(404, "Booking not found");
      if (status !== undefined) booking.status = status;
      if (note !== undefined) booking.note = note;
      booking.handled_by = user?.id ?? null;
      return booking;
    },
    { roles: STAFF },
  );
}
