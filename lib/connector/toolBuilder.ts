// The tool builder: how Claude adds and changes the connector's custom tools from a
// conversation (supabase/migrations/20261209120000_custom_tools.sql). propose_tool only ever
// adds a proposal; the owner enables it in Settings > Custom tools. list_custom_tools and
// talos_schema are what Claude reads to write or fix one.

import { refused, sourceText, NO_SOURCE } from "./args";
import type { ConnectorTool, ToolOutcome } from "./types";

const NAME = /^[a-z][a-z0-9_]{2,47}$/;
const REVIEW_PAGE = "/settings/custom-tools";

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.length <= max ? v : null);

/** `reserved` gives the code tools' names, which a custom tool can't take. */
export function toolBuilderTools(reserved: () => string[]): ConnectorTool[] {
  const propose: ConnectorTool = {
    name: "propose_tool",
    title: "Propose a TALOS tool",
    description:
      "Writes a new TALOS connector tool, or a new version of a custom one, when the owner asks for something no tool does. " +
      "It is only a proposal: it is not callable until the owner reads it and enables it in TALOS (Settings > Custom tools), and then it shows up in their next conversation. Say that. " +
      "Before writing, call talos_schema for the tables and functions it touches, and list_custom_tools (with name) to start from the current version when changing one. " +
      "The tool is a PL/pgSQL function `custom_tools.<name>(p_args jsonb) returns jsonb` with search_path ''. body is everything after AS: `declare ... begin ... end;` (no CREATE line, no $$). " +
      "Rules for body: qualify every table and function with public. ; read arguments from p_args (p_args->>'x'), and check them; " +
      "return one of {status:'ok',data:{...}} for reads, {status:'saved',receipt:{summary,table,row_id,logical_date,action_id}} for a write, " +
      "{status:'refused',reason,code} or {status:'needs_input',question}. " +
      "Log each write as an actions row so TALOS's Undo can reverse it: insert into public.actions (tool, table_name, row_id, before, after) values ('custom:<name>', '<table>', <row id>, <old row as jsonb, null for an insert>, <new row as jsonb>) returning id, and put that id in receipt.action_id. " +
      "Prefer calling an existing public function that already validates and logs (talos_schema lists them) over writing to tables directly. Soft-delete (deleted_at) rather than delete. " +
      "Write tools get a required source_text argument added automatically. The body is compiled now: a syntax error comes back as refused with Postgres's message.",
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "title", "description", "input_schema", "read_only", "body", "source_text"],
      properties: {
        name: { type: "string", description: "snake_case, 3-48 characters, starting with a letter. A custom tool's own name makes a new version of it." },
        title: { type: "string", description: "Short human title, at most 80 characters." },
        description: { type: "string", description: "What the tool does and returns, written for the model that will call it." },
        input_schema: { type: "object", description: "JSON Schema for the arguments, with type 'object'." },
        read_only: { type: "boolean", description: "True only if it never writes." },
        body: { type: "string", description: "The PL/pgSQL body: declare ... begin ... end;" },
        source_text: { type: "string", description: "The owner's message asking for this, copied exactly." },
      },
    },

    async run(db, input) {
      const why = sourceText(input);
      if (!why) return NO_SOURCE;
      const name = typeof input.name === "string" ? input.name : "";
      if (!NAME.test(name)) return refused("name must be snake_case: 3-48 lowercase letters, digits or underscores, starting with a letter.", "invalid_input");
      if (reserved().includes(name)) return refused(`${name} is one of TALOS's built-in tools, which only change in code. Pick another name.`, "reserved_name");
      const title = text(input.title, 80);
      const description = text(input.description, 4000);
      const body = text(input.body, 50000);
      if (!title || !description || !body) return refused("title (≤80 chars), description (≤4,000) and body (≤50,000) are required.", "invalid_input");
      if (!isObj(input.input_schema) || input.input_schema.type !== "object") return refused("input_schema must be a JSON Schema object with type 'object'.", "invalid_input");
      if (typeof input.read_only !== "boolean") return refused("read_only must be true or false.", "invalid_input");

      const check = await db.rpc("check_custom_tool_body", { p_body: body });
      if (check.error) throw new Error(`check_custom_tool_body: ${check.error.message}`);
      if (check.data) return refused(`The body doesn't compile, so nothing was proposed: ${check.data}`, "compile_error");

      const last = await db.from("custom_tools").select("version").eq("name", name).order("version", { ascending: false }).limit(1);
      if (last.error) throw new Error(`custom_tools: ${last.error.message}`);
      const version = (last.data?.[0]?.version ?? 0) + 1;
      const { data, error } = await db.from("custom_tools")
        .insert({ name, version, title, description, input_schema: input.input_schema as never, read_only: input.read_only, body, why })
        .select("id").single();
      // Two proposals of one name at once: the second's version is taken. Asking again works.
      if (error?.code === "23505") return refused("Another version of this tool was proposed at the same moment. Try again.", "conflict");
      if (error || !data) throw new Error(`custom_tools insert: ${error?.message}`);
      return {
        status: "saved",
        receipt: {
          summary: `Proposed ${name}, version ${version}. It isn't live yet: the owner enables it in TALOS under Settings > Custom tools (${REVIEW_PAGE}).`,
          table: "custom_tools",
          row_id: data.id,
          logical_date: null,
          action_id: null,
          name,
          version,
        },
      };
    },
  };

  const list: ConnectorTool = {
    name: "list_custom_tools",
    title: "List custom TALOS tools",
    description:
      "The connector's custom tools (the ones propose_tool writes) and their versions: live, proposed (waiting for the owner), retired or rejected. " +
      "Without name: one line per tool. With name: every version of that tool, with its body, schema and the owner's words that asked for it, to start a new version from.",
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: { name: { type: "string", description: "A custom tool's name, for its versions in full." } },
    },

    async run(db, input): Promise<ToolOutcome> {
      const name = typeof input.name === "string" && input.name.trim() ? input.name.trim() : null;
      if (name) {
        const { data, error } = await db.from("custom_tools")
          .select("version, status, title, description, input_schema, read_only, body, why, created_at, decided_at")
          .eq("name", name).order("version", { ascending: false });
        if (error) throw new Error(`custom_tools: ${error.message}`);
        if (!data?.length) return refused(`No custom tool is named ${name}.`, "not_found");
        return { status: "ok", data: { name, versions: data } };
      }
      const { data, error } = await db.from("custom_tools").select("name, version, status, title").order("name").order("version", { ascending: false });
      if (error) throw new Error(`custom_tools: ${error.message}`);
      const tools = new Map<string, { name: string; title: string; live_version: number | null; latest_version: number; waiting: number[] }>();
      for (const r of data ?? []) {
        const t = tools.get(r.name) ?? { name: r.name, title: r.title, live_version: null, latest_version: r.version, waiting: [] };
        if (r.status === "live") t.live_version = r.version;
        if (r.status === "proposed") t.waiting.push(r.version);
        tools.set(r.name, t);
      }
      return { status: "ok", data: { tools: [...tools.values()] } };
    },
  };

  const schema: ConnectorTool = {
    name: "talos_schema",
    title: "TALOS database schema",
    description:
      "TALOS's public tables and views (columns with types) and public functions (arguments and return type), for writing a custom tool's body. " +
      "filter narrows both to names containing it (say 'weight' or 'spend'); without it the list is long.",
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: { filter: { type: "string", description: "Only tables and functions whose name contains this." } },
    },

    async run(db, input) {
      const filter = typeof input.filter === "string" && input.filter.trim() ? input.filter.trim() : null;
      const { data, error } = await db.rpc("talos_schema", { p_filter: filter });
      if (error || !isObj(data)) throw new Error(`talos_schema: ${error?.message}`);
      return { status: "ok", data };
    },
  };

  return [propose, list, schema];
}
