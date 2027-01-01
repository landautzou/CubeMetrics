// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const [ANN, BEN] = ["00000000-0000-0000-0000-00000000000a", "00000000-0000-0000-0000-00000000000b"];
const SOLVE = JSON.stringify({ ms: 1000 });

// What a Supabase project has before schema.sql runs, as far as the schema uses it.
const SUPABASE = `
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create role anon; create role authenticated;
  grant usage on schema auth, public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  insert into auth.users values ('${ANN}'), ('${BEN}');
`;

let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  const schema = readFileSync(join(import.meta.dirname, "../../supabase/schema.sql"), "utf8");
  await db.exec(SUPABASE);
  await db.exec(schema);
  await db.exec(schema);
}, 60_000);
afterAll(() => db.close());

async function as<T>(who: string | null, sql: string, values: unknown[] = []): Promise<T[]> {
  await db.exec(`set role ${who ? "authenticated" : "anon"}; set request.jwt.claim.sub = '${who ?? ""}'`);
  try {
    return (await db.query<T>(sql, values)).rows;
  } finally {
    await db.exec("reset role");
  }
}

const save = (who: string | null, key: string, more = "") =>
  as<{ seq: string }>(
    who,
    `insert into solves (key, device, solve) values ($1, 'd', $2)
     on conflict (user_id, key) do update set solve = excluded.solve ${more} returning seq`,
    [key, SOLVE],
  );

describe("the account tables", () => {
  it("show each person only their own rows, and nothing to someone who is not signed in", async () => {
    await save(ANN, "one");
    await save(BEN, "one");
    expect(await as(ANN, "select user_id from solves")).toEqual([{ user_id: ANN }]);
    await expect(as(null, "select * from solves")).rejects.toThrow(/permission denied/);
    await expect(save(null, "two")).rejects.toThrow(/permission denied/);
  });

  it("refuse a row written in someone else's name, and one handed over later", async () => {
    const forged = `insert into solves (user_id, key, device, solve) values ('${BEN}', 'forged', 'd', '{}')`;
    await expect(as(ANN, forged)).rejects.toThrow(/row-level security/);
    await expect(as(ANN, `update solves set user_id = '${BEN}' where key = 'one'`)).rejects.toThrow(
      /row-level security/,
    );
    expect(await as(ANN, `update solves set key = 'taken' where user_id = '${BEN}' returning key`)).toEqual([]);
    await expect(as(ANN, "insert into documents (name, data) values ('notes', '{}')")).rejects.toThrow(/check/);
  });

  it("number every write higher than the last, whatever number was sent", async () => {
    const [first] = await save(ANN, "first");
    const [second] = await save(ANN, "second");
    const [again] = await save(ANN, "first", ", seq = 0");
    expect(Number(second!.seq)).toBeGreaterThan(Number(first!.seq));
    expect(Number(again!.seq)).toBeGreaterThan(Number(second!.seq));
  });

  it("keep a deleted solve as an empty row, and refuse one that is half deleted", async () => {
    await as(ANN, "update solves set deleted = true, solve = null, analysis = null where key = 'first'");
    expect(await as(ANN, "select deleted, solve from solves where key = 'first'")).toEqual([
      { deleted: true, solve: null },
    ]);
    await expect(as(ANN, "update solves set deleted = true where key = 'second'")).rejects.toThrow(/check/);
  });

  it("take rows the way the project's web interface sends them, where an empty field is JSON null", async () => {
    const send = (rows: object[]) =>
      as(
        ANN,
        `insert into solves (key, device, deleted, solve, analysis)
         select * from json_to_recordset($1::json) as r(key text, device text, deleted bool, solve jsonb, analysis jsonb)
         on conflict (user_id, key) do update set key = excluded.key, device = excluded.device,
           deleted = excluded.deleted, solve = excluded.solve, analysis = excluded.analysis`,
        [JSON.stringify(rows)],
      );
    await send([{ key: "sent", device: "d", deleted: false, solve: { ms: 1 }, analysis: null }]);
    await send([{ key: "sent", device: "e", deleted: true, solve: null, analysis: null }]);
    expect(await as(ANN, "select device, deleted, solve from solves where key = 'sent'")).toEqual([
      { device: "e", deleted: true, solve: null },
    ]);
  });

  it("refuse a row far larger than a solve", async () => {
    const huge = JSON.stringify({ noise: Array.from({ length: 40_000 }, (_, i) => (i * 7919) % 100_003) });
    await expect(as(ANN, "insert into solves (key, device, solve) values ('huge', 'd', $1)", [huge])).rejects.toThrow(
      /check/,
    );
  });

  it("delete a person's account and all their rows on request, and nobody else's", async () => {
    await as(ANN, "insert into documents (name, data) values ('settings', '{}')");
    await expect(as(null, "select delete_my_data()")).rejects.toThrow(/permission denied/);
    await as(ANN, "select delete_my_data()");
    const left = await db.query("select user_id from solves union all select user_id from documents");
    expect(left.rows).toEqual([{ user_id: BEN }]);
    expect((await db.query("select id from auth.users")).rows).toEqual([{ id: BEN }]);
  });
});
