/**
 * What docs/MODULE_MAP.md names (#297), for the commit check. Only table rows count. A row names a file by its path, by a
 * brace group or a `*` pattern (which stays in its folder), by a folder (`dir/*`), by the end of a path (`matter/Currents.ts`)
 * or by its bare file name.
 */
const ROOTS = /^(src|scripts|assets-src|public|docs|tests|deploy|\.githooks|\.agents)\//;
/** What makes a word a file name and not `Class.member`. */
const FILE = /\.(ts|tsx|mjs|js|json|py|css|html|md|sh|glb|vrm|bin|webp|png|jpg|svg|ogg|txt|yml)$/;

const braces = (name) => {
  const group = /\{([^{}]*)\}/.exec(name);
  if (!group) return [name];
  return group[1].split(',').flatMap((part) => braces(name.slice(0, group.index) + part + name.slice(group.index + group[0].length)));
};

const regex = (pattern) => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`);

export function readMap(text) {
  /** Exact paths from the repository root. */
  const paths = new Set();
  /** Bare file names and ends of paths. */
  const ends = new Set();
  /** Folders and groups. */
  const patterns = [];
  for (const line of text.split('\n')) {
    if (!line.startsWith('|')) continue;
    let folder = '';
    for (const [, span] of line.matchAll(/`([^`]+)`/g)) {
      if (/\s/.test(span)) continue;
      for (const written of braces(span)) {
        const name = written.endsWith('/') ? `${written}*` : written;
        if (ROOTS.test(name)) {
          folder = name.slice(0, name.lastIndexOf('/') + 1);
          if (name.includes('*')) patterns.push(regex(name));
          else paths.add(name);
        } else if (name.includes('*')) {
          if (folder && !name.includes('/')) patterns.push(regex(folder + name));
        } else if (FILE.test(name)) {
          ends.add(name);
          if (folder && !name.includes('/')) paths.add(folder + name);
        }
      }
    }
  }
  const endsWith = (file) => [...ends].filter((end) => file === end || file.endsWith(`/${end}`));
  return {
    paths,
    /** A new file is covered: some row names it, its folder or its group. */
    covers: (file) => paths.has(file) || endsWith(file).length > 0 || patterns.some((p) => p.test(file)),
    /**
     * A file that is gone is still named. A folder or group does not name it. A bare name counts only when no file that
     * stays answers to it.
     */
    stillNames: (file, staying) => paths.has(file) || endsWith(file).some((end) => !staying.some((f) => f === end || f.endsWith(`/${end}`))),
  };
}
