const MAX_DECODE_LAYERS = 8;

function asciiDecodePercentEscapes(value) {
  // Decode ASCII bytes even when a malformed or invalid UTF-8 escape makes
  // decodeURIComponent reject the whole path.
  return value.replace(/%([0-7][0-9a-f])/gi, (_match, hex) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
}

function decodePathLayers(pathname) {
  const candidates = [];
  const seen = new Set();
  let current = pathname;

  for (let depth = 0; depth < MAX_DECODE_LAYERS; depth += 1) {
    if (seen.has(current)) break;
    seen.add(current);
    candidates.push(current);

    let decoded;
    try {
      decoded = decodeURIComponent(current);
    } catch {
      decoded = asciiDecodePercentEscapes(current);
      if (decoded === current) {
        return { candidates, ambiguous: true };
      }
    }

    if (decoded === current) return { candidates, ambiguous: false };
    current = decoded;
  }

  if (seen.has(current)) return { candidates, ambiguous: false };
  candidates.push(current);

  // Remaining escapes after the documented decode bound are ambiguous.
  return {
    candidates,
    ambiguous: /%[0-9a-f]{2}/i.test(current),
  };
}

function cleanSegment(value) {
  return value
    .split(";", 1)[0]
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .toLowerCase();
}

function hasProtectedPrefixAtAnyStage(value) {
  // Backslashes and repeated separators are path separators for this
  // conservative classification, regardless of later router resolution.
  const slashPath = value.replaceAll("\\", "/");
  const stack = [];

  for (const rawSegment of slashPath.split("/")) {
    const segment = cleanSegment(rawSegment);
    if (segment === "" || segment === ".") continue;

    if (segment === "..") {
      stack.pop();
      continue;
    }

    stack.push(segment);

    // Check immediately after each segment is entered. A later ".." can
    // never erase the fact that the request entered a protected namespace.
    if (
      stack[0] === "admin" ||
      (stack[0] === "api" && stack[1] === "admin")
    ) {
      return true;
    }
  }

  return false;
}

function normalizePathCandidate(value) {
  const slashPath = value.replaceAll("\\", "/");
  const segments = [];

  for (const rawSegment of slashPath.split("/")) {
    const segment = cleanSegment(rawSegment);
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      segments.pop();
      continue;
    }
    segments.push(segment);
  }

  return `/${segments.join("/")}`;
}

export function canonicalPathCandidates(pathname) {
  if (typeof pathname !== "string" || !pathname.startsWith("/")) return [];
  const decoded = decodePathLayers(pathname);
  return [...new Set(decoded.candidates.map(normalizePathCandidate))];
}

export function isProtectedAdminPath(pathname) {
  if (typeof pathname !== "string" || !pathname.startsWith("/")) return false;

  const decoded = decodePathLayers(pathname);
  if (decoded.ambiguous) return true;

  return decoded.candidates.some(hasProtectedPrefixAtAnyStage);
}
