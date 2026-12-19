import { ApiError } from "../lib/errors";
import { detailMessage } from "../api/httpClient";

/** One FastAPI/Pydantic validation error. */
export interface FieldError {
  loc: (string | number)[];
  msg: string;
  type: string;
}

/** 422 with FastAPI's `detail: [{loc, msg, type}]` so `errorMessage()` renders it like the real server. */
export function unprocessable(errors: FieldError[]): ApiError {
  return new ApiError(422, detailMessage(errors, "Validation error"), errors);
}

export const fieldError = (loc: (string | number)[], msg: string, type = "value_error"): FieldError => ({ loc, msg, type });

/** Reads and validates query params the way the backend's FastAPI signatures do; call `done()` last. */
export class QueryReader {
  private errors: FieldError[] = [];
  constructor(private readonly q: Record<string, string>) {}

  str(name: string): string | undefined {
    const v = this.q[name];
    return v === undefined || v === "" ? undefined : v;
  }

  int(name: string, opts: { def: number; min?: number; max?: number }): number {
    const raw = this.q[name];
    if (raw === undefined || raw === "") return opts.def;
    if (!/^[+-]?\d+$/.test(raw.trim())) {
      this.errors.push(fieldError(["query", name], "Input should be a valid integer, unable to parse string as an integer", "int_parsing"));
      return opts.def;
    }
    const n = Number(raw);
    if (opts.min !== undefined && n < opts.min) {
      this.errors.push(fieldError(["query", name], `Input should be greater than or equal to ${opts.min}`, "greater_than_equal"));
    } else if (opts.max !== undefined && n > opts.max) {
      this.errors.push(fieldError(["query", name], `Input should be less than or equal to ${opts.max}`, "less_than_equal"));
    }
    return n;
  }

  decimal(name: string): number | undefined {
    const raw = this.q[name];
    if (raw === undefined || raw === "") return undefined;
    if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(raw.trim())) {
      this.errors.push(fieldError(["query", name], "Input should be a valid decimal", "decimal_parsing"));
      return undefined;
    }
    return Number(raw);
  }

  bool(name: string): boolean | undefined {
    const raw = this.q[name];
    if (raw === undefined || raw === "") return undefined;
    const v = raw.trim().toLowerCase();
    if (["true", "1", "yes", "y", "on", "t"].includes(v)) return true;
    if (["false", "0", "no", "n", "off", "f"].includes(v)) return false;
    this.errors.push(fieldError(["query", name], "Input should be a valid boolean, unable to interpret input", "bool_parsing"));
    return undefined;
  }

  oneOf<T extends string>(name: string, allowed: readonly T[], def: T): T {
    const raw = this.q[name];
    if (raw === undefined || raw === "") return def;
    if ((allowed as readonly string[]).includes(raw)) return raw as T;
    const quoted = allowed.map((a) => `'${a}'`);
    const list = quoted.length > 1 ? `${quoted.slice(0, -1).join(", ")} or ${quoted[quoted.length - 1]}` : quoted[0];
    this.errors.push(fieldError(["query", name], `Input should be ${list}`, "literal_error"));
    return def;
  }

  done(): void {
    if (this.errors.length) throw unprocessable(this.errors);
  }
}

/** The JSON body as an object, or a 422 like FastAPI's when it is missing or not an object. */
export function bodyObject(body: unknown): Record<string, unknown> {
  if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  throw unprocessable([fieldError(["body"], "Input should be a valid dictionary or object to extract fields from", "model_attributes_type")]);
}

export const missing = (field: string): FieldError => fieldError(["body", field], "Field required", "missing");
export const wrongType = (field: string, what: string): FieldError => fieldError(["body", field], `Input should be a valid ${what}`, "type_error");
