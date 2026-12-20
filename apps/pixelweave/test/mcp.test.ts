import { describe, it, expect } from "vitest";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function session() {
  const dir = mkdtempSync(join(tmpdir(), "pw-"));
  const p = spawn("node", ["mcp/server.mjs"], { env: { ...process.env, PIXELWEAVE_PROJECTS: dir } });
  let buf = ""; const waiting = new Map<number, (m: any) => void>(); let n = 0;
  p.stdout.on("data", d => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); } });
  const call = (method: string, params?: any) => new Promise<any>(r => { const id = ++n; waiting.set(id, r); p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); });
  const tool = async (name: string, args: any = {}) => (await call("tools/call", { name, arguments: args })).result;
  return { dir, call, tool, close: () => p.kill() };
}
const text = (r: any) => JSON.parse(r.content[0].text);

describe("MCP server", () => {
  it("creates, draws, renders and exports", async () => {
    const s = session();
    try {
      expect((await s.call("tools/list")).result.tools.length).toBeGreaterThan(8);
      const made = text(await s.tool("pixelweave_create_project", { name: "t", width: 8, height: 8 }));
      expect(made.id).toBe(1);
      await s.tool("pixelweave_fill_rect", { project: 1, x: 0, y: 0, w: 4, h: 4, color: "#ff0000" });
      const r = await s.tool("pixelweave_set_pixels", { project: 1, pixels: [{ x: 7, y: 7, color: "#00ff00" }] });
      expect(text(r).palette).toContain("#ff0000");
      const bad = await s.tool("pixelweave_set_pixels", { project: 1, pixels: [{ x: 9, y: 0, color: "#00ff00" }] });
      expect(bad.isError).toBe(true);
      const img = await s.tool("pixelweave_render", { project: 1, zoom: 4 });
      expect(img.content[0].type).toBe("image");
      expect(Buffer.from(img.content[0].data, "base64").subarray(1, 4).toString()).toBe("PNG");
      const out = join(s.dir, "o.gif");
      await s.tool("pixelweave_add_frame", { project: 1, copy_of: 0 });
      await s.tool("pixelweave_export", { project: 1, format: "gif", path: out });
      expect(readFileSync(out).subarray(0, 6).toString()).toBe("GIF89a");
      const again = await s.tool("pixelweave_export", { project: 1, format: "gif", path: out });
      expect(again.isError).toBe(true);
      expect(existsSync(join(s.dir, "1.pixelweave"))).toBe(true);
    } finally { s.close(); }
  }, 30000);
});

describe("atlas export via MCP and CLI", () => {
  it("packs two projects for Godot through the MCP tool and the CLI", async () => {
    const s = session();
    try {
      for (const n of ["a", "b"]) {
        const m = text(await s.tool("pixelweave_create_project", { name: n, width: 8, height: 8 }));
        await s.tool("pixelweave_fill_rect", { project: m.id, x: 1, y: 1, w: 4, h: 4, color: "#ff0000" });
        await s.tool("pixelweave_add_frame", { project: m.id, copy_of: 0 });
        await s.tool("pixelweave_add_tag", { project: m.id, name: "go", from: 0, to: 1 });
      }
      const out = join(s.dir, "out");
      const r = text(await s.tool("pixelweave_export_atlas", { projects: [1, 2], format: "godot", out_dir: out, name: "pack" }));
      expect(r).toMatchObject({ frames: 4, uniqueFrames: 1, animations: 2 });
      const tres = readFileSync(join(out, "pack.tres"), "utf8");
      expect(tres).toContain('"name": &"a_go"');
      expect(tres).toContain('"name": &"b_go"');
      expect(readFileSync(join(out, "pack.png")).subarray(1, 4).toString()).toBe("PNG");
      expect((await s.tool("pixelweave_export_atlas", { projects: [1], format: "godot", out_dir: out, name: "pack" })).isError).toBe(true);
      expect((await s.tool("pixelweave_export_atlas", { projects: [1], format: "nope", out_dir: out })).isError).toBe(true);
      expect((await s.tool("pixelweave_export_atlas", { projects: [1], format: "pixi", out_dir: "relative" })).isError).toBe(true);

      const cli = spawnSync("node", ["mcp/cli.mjs", "pack", "libgdx", join(s.dir, "cli"), join(s.dir, "1.pixelweave"), join(s.dir, "2.pixelweave"), "--name", "sheet", "--pot"], { encoding: "utf8" });
      expect(cli.status, cli.stderr).toBe(0);
      expect(cli.stdout).toMatch(/atlas, 4 frames/);
      expect(readFileSync(join(s.dir, "cli", "sheet.atlas"), "utf8")).toContain("format: RGBA8888");
      expect(spawnSync("node", ["mcp/cli.mjs", "pack", "godot", join(s.dir, "cli"), "missing.pixelweave"], { encoding: "utf8" }).status).toBe(1);
      expect(spawnSync("node", ["mcp/cli.mjs", "formats"], { encoding: "utf8" }).stdout).toContain("godot");
    } finally { s.close(); }
  }, 30000);
});
