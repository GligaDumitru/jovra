import mongoose from "mongoose";
import "server-only";

import { env } from "@/lib/env";

// Every query filter is sanitized: an object whose keys start with "$" (an
// operator such as { $ne: null }, which matches anything that is not null)
// is turned into a literal equality match, so a value a caller sent can
// never act as an operator. Filters that need a real operator wrap it in
// mongoose.trusted(), or they silently match nothing. Set at module load,
// not in connectToDatabase: every file that queries a model imports this
// module, and Mongoose reads the option when each query runs.
mongoose.set("sanitizeFilter", true);

type MongooseCache = {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
};

declare global {
  var mongooseCache: MongooseCache | undefined;
}

const cache: MongooseCache = global.mongooseCache ?? {
  conn: null,
  promise: null,
};
global.mongooseCache = cache;

// How long a query waits for a reachable server before it fails, for every
// query in the app. The driver's default is 30 seconds, which leaves a
// visitor staring at a blank page for the length of an outage.
const SERVER_SELECTION_TIMEOUT_MS = 5000;

// Pool settings (spec 0009, AC-10). A serverless instance serves only a
// few requests at once, so 10 connections is plenty, and fewer per
// instance leaves room on the Atlas connection limit when many instances
// are up. Idle connections close after a minute instead of staying open
// for the life of the instance.
const MAX_POOL_SIZE = 10;
const MAX_IDLE_TIME_MS = 60_000;

export async function connectToDatabase() {
  if (cache.conn) {
    return cache.conn;
  }

  cache.promise ??= mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
    maxPoolSize: MAX_POOL_SIZE,
    maxIdleTimeMS: MAX_IDLE_TIME_MS,
    // A query sent before the connection is open fails at once instead of
    // waiting in Mongoose's queue, so a forgotten connectToDatabase() shows
    // up as an error, not as a request that hangs.
    // src/lib/db.connect-guard.test.ts makes sure every query awaits it.
    bufferCommands: false,
    // The app never builds or changes an index at startup, in any
    // environment: a new TTL index deletes data the moment it exists, and
    // local development shares its database with production (jovra_preprod),
    // so a dev server building one would change production with nobody
    // looking. A failed build (two definitions under one name, as archivedAt
    // once had) would also surface on whatever request connected first.
    // Index changes go through scripts/db/resume-indexes.ts, run by hand;
    // the e2e database gets its indexes from e2e/global-setup.ts, which
    // runs syncIndexes on the models before the suite starts.
    autoIndex: false,
  });

  const attempt = cache.promise;
  try {
    cache.conn = await attempt;
  } catch (error) {
    // Forget the failed attempt, or this instance would keep answering with
    // it long after the database is back. Only this one: another caller may
    // have started a new attempt already.
    if (cache.promise === attempt) {
      cache.promise = null;
    }
    throw error;
  }
  return cache.conn;
}

// Whether an error means MongoDB could not be reached, as opposed to a query
// or a setting that is wrong. Kept narrow, so a bug never looks like an
// outage.
export function isDatabaseUnreachable(error: unknown): error is Error {
  if (
    // Mongoose replaces the driver's error with its own on the first
    // connection; later queries throw the driver's.
    error instanceof mongoose.Error.MongooseServerSelectionError ||
    error instanceof mongoose.mongo.MongoServerSelectionError ||
    error instanceof mongoose.mongo.MongoNetworkError
  ) {
    return true;
  }

  // A mongodb+srv address is looked up in DNS first, and the driver passes
  // a failed lookup on as Node's own error (syscall "querySrv" or "queryTxt").
  return (
    error instanceof Error &&
    "syscall" in error &&
    typeof error.syscall === "string" &&
    error.syscall.startsWith("query")
  );
}
