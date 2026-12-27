/**
 * The public surface of the package as a sorted list of `<name> <value|type>`, read from the
 * entry's source. `bun run api:surface` writes it to `docs/api-surface.txt`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type SurfaceKind = "value" | "type";

export const SURFACE_FILE = "docs/api-surface.txt";
export const ENTRY_FILE = "src/index.ts";

const STAR = /^export( type)? \* from "(\.[^"]+)\.js"$/;
const LIST = /^export( type)? \{([^{}]*)\} from "[^"]+"$/;
const ITEM = /^(type )?([A-Za-z_$][\w$]*)$/;

/**
 * Every name `entry` exports. It reads only explicit export lists and `export * from` a relative
 * file; anything else is an error, so no export can go unlisted.
 */
export function readSurface(
  entry: string,
  readFile: (path: string) => string = (path) => readFileSync(path, "utf8"),
): Map<string, SurfaceKind> {
  const surface = new Map<string, SurfaceKind>();

  const add = (name: string, kind: SurfaceKind, file: string): void => {
    // `export *` silently drops a name that two files both export.
    if (surface.has(name)) throw new Error(`${file}: "${name}" is exported twice`);
    surface.set(name, kind);
  };

  const readFileExports = (file: string, typeOnly: boolean): void => {
    // One pass for both comment forms: a `/*` inside a line comment opens nothing.
    const code = readFile(file).replaceAll(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
    for (const raw of code.split(";")) {
      const statement = raw.trim().replaceAll(/\s+/g, " ");
      if (statement === "") continue;
      const star = STAR.exec(statement);
      if (star !== null) {
        const target = join(dirname(file), `${star[2] ?? ""}.ts`);
        readFileExports(target, typeOnly || star[1] !== undefined);
        continue;
      }
      const list = LIST.exec(statement);
      if (list === null) throw new Error(`${file}: unknown export form: ${statement}`);
      for (const part of (list[2] ?? "").split(",")) {
        if (part.trim() === "") continue;
        const item = ITEM.exec(part.trim());
        if (item === null) throw new Error(`${file}: unknown export item: ${part.trim()}`);
        const isType = typeOnly || list[1] !== undefined || item[1] !== undefined;
        add(item[2] ?? "", isType ? "type" : "value", file);
      }
    }
  };

  readFileExports(entry, false);
  return surface;
}

export function formatSurface(surface: ReadonlyMap<string, SurfaceKind>): string {
  return [...surface]
    .map(([name, kind]) => `${name} ${kind}`)
    .sort()
    .map((line) => `${line}\n`)
    .join("");
}

/** Rewrites the list under `root` from its source; returns how many names it holds. */
export function writeSurface(root: string): number {
  const surface = readSurface(join(root, ENTRY_FILE));
  writeFileSync(join(root, SURFACE_FILE), formatSurface(surface));
  return surface.size;
}

if (import.meta.main) {
  const count = writeSurface(join(import.meta.dir, ".."));
  console.log(`${SURFACE_FILE}: ${String(count)} names`);
}
