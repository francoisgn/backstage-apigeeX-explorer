#!/usr/bin/env python3
"""Genericity guard: fails on company-specific values in the repository (standard library only).

Enforces the operator decision `repo.genericity` (docs/DECISIONS.md) as ADR 0007 §9 specifies (LOT-036, issue #13).
Rules (each value is scoped to a context, so ordinary words are not taken for identifiers):
  sa-email            a Google service-account identity (`…gserviceaccount.com`) whose account or project is literal.
                      Formats: https://docs.cloud.google.com/iam/docs/service-account-types
  email               any other e-mail address outside the reserved example domains (RFC 2606 §2-3, RFC 6761 §6).
  url-host            a URL whose host is neither reserved (RFC 2606, RFC 6761; loopback; RFC 5737 / RFC 3849
                      documentation addresses) nor a placeholder, unless the allow-list names the host for that path.
  gcp-project-id      a literal project id after `--project`, `gcloud config set project`, `projects/`, or a
                      `CLOUDSDK_CORE_PROJECT`, `projectId` or `project_id` key. Only values with the documented shape
                      count: 6 to 30 characters, lowercase letters, digits and hyphens, starting with a letter, not
                      ending with a hyphen (https://docs.cloud.google.com/resource-manager/docs/creating-managing-projects).
                      Flag and keys: https://docs.cloud.google.com/sdk/gcloud/reference (`--project`),
                      https://docs.cloud.google.com/sdk/docs/properties (`CLOUDSDK_CORE_PROJECT`),
                      https://docs.cloud.google.com/resource-manager/docs/cloud-platform-resource-hierarchy (`projectId`),
                      https://github.com/google-github-actions/auth (`project_id` input).
  gcp-project-number  an all-digit value in the same contexts (the project number, same sources).
  org-name            a literal segment after `organizations/` or `--organization`: an Apigee organisation
                      (`organizations/{org}`, Apigee API) or a Google Cloud organisation ID (`organizations/<number>`,
                      resource-hierarchy page above).
  env-literal         in TypeScript under `plugins/*/src` (tests excluded), an environment name compared to a string
                      literal (ADR 0007 §3: environment names are opaque strings from configuration).
Placeholders that always pass: `<angle-bracket>` tokens, `${VAR}` / `$VAR` / `${{ expr }}`, `{uri-template}`, `*`,
`-`, ALL_CAPS tokens (the Google documentation's placeholder style, e.g. `--project=PROJECT_ID`) and the synthetic
names `my-org` (AGENTS.md) and `demo-org` (ADR 0007 §4).
`/projects/` and `/organizations/` inside a URL count only on a `*.googleapis.com` host (a GitHub project board is
not a Google Cloud project).
Allow-list (`scripts/genericity-allowlist.txt`): one line per exception, `rule-id  path-glob  exact-text  # reason`;
the glob uses fnmatch (`*` also matches `/`); exact-text is the matched text as printed (the host for url-host). An
entry without a reason, with an unknown rule or that matches nothing (stale) fails the check.
Not scanned (listed in the summary): the vendored harness `.harness/` and the files `.harness/lock` lists, drawings
and binaries, lockfiles, build output and dependencies, and the allow-list itself.
Secrets are out of scope (gitleaks): a URL finding prints its host only, never its credentials, path or query.
Usage: genericity-check.py [--root <dir>] [--allowlist <file>]
Exit: 0 OK; 1 FAILED (findings or allow-list errors); 2 INCOMPLETE (a file could not be read or decoded).
"""
import argparse
import fnmatch
import ipaddress
import pathlib
import re
import subprocess
import sys

HINTS = {
    "sa-email": "use <service-account-email>, or <service-account>@<gcp-project-id>.iam.gserviceaccount.com",
    "email": "use <email>, or an address at example.com / example.org (RFC 2606)",
    "url-host": "use example.com, *.example, *.test or *.invalid (RFC 2606) or a <host> placeholder; an official "
                "documentation host goes in the allow-list with a reason",
    "gcp-project-id": "use <gcp-project-id>, or a workflow input or variable (inputs.project_id, vars.GCP_PROJECT_ID)",
    "gcp-project-number": "use <gcp-project-number>",
    "org-name": "use <apigee-org> (an adopter value read from configuration)",
    "env-literal": "read environment names from configuration (apigeeExplorer.organizations[].environments, "
                   "ADR 0007 §3); never compare one to a literal",
}
RULES = tuple(HINTS)

SYNTHETIC = {"my-org", "demo-org"}
PROJECT_ID = re.compile(r"^[a-z][a-z0-9-]{4,28}[a-z0-9]$")
ALL_CAPS = re.compile(r"^[A-Z][A-Z0-9_]*$")
GH_EXPR = re.compile(r"\$\{\{.*?\}\}")
VALUE = r"""["']?(?P<v>[^\s"'`,;()\[\]/:?&#=|]+)"""
PROJECT_CONTEXTS = [
    re.compile(r"--project(?:=|\s+)" + VALUE),
    re.compile(r"\bgcloud\s+config\s+set\s+(?:core/)?project\s+" + VALUE),
    re.compile(r"(?<![\w.-])projects/" + VALUE),
    re.compile(r"""\b(?:CLOUDSDK_CORE_PROJECT|projectId|project_id)["']?\s*[:=]\s*""" + VALUE),
]
ORG_CONTEXTS = [
    re.compile(r"(?<![\w.-])organizations/" + VALUE),
    re.compile(r"--organization(?:=|\s+)" + VALUE),
]
HOST = re.compile(r"\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9._~-]+")
URL = re.compile(r"""\b(?:https?|wss?|ftp)://(?P<rest>[^\s"'`<>()\[\]]*)""", re.I)
EMAIL = re.compile(r"(?<![\w.%+\[\]-])(?P<local>[A-Za-z0-9._%+\[\]-]+)@"
                   r"(?P<domain>[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})\b")
SA = re.compile(r"(?P<local>[A-Za-z0-9._%+\-<>{}$\[\]]+)@(?P<domain>[A-Za-z0-9.\-<>{}$]*gserviceaccount\.com)\b")
# Google-owned service-account domains that carry no project (service-account-types page above).
SA_FIXED_DOMAIN = re.compile(r"^(?:appspot|developer|cloudservices|system|gcp-sa-[a-z0-9-]+\.iam)\.gserviceaccount\.com$")
RESERVED_SLD = ("example.com", "example.net", "example.org")          # RFC 2606 §3
RESERVED_TLD = ("test", "example", "invalid", "localhost")            # RFC 2606 §2, RFC 6761 §6
DOC_NETS = [ipaddress.ip_network(n) for n in
            ("192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24",   # RFC 5737
             "2001:db8::/32")]                                       # RFC 3849

ENV_SEGMENT = re.compile(r"^(?:env|environment|envName|environmentName|envId|environmentId)$"
                         r"|(?:Env|Environment|EnvName|EnvironmentName|_env|_environment)$")
IDENT = r"[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*"
LITERAL = r"""(?P<q>['"`])(?P<lit>[^'"`\\\n]*)(?P=q)"""
CMP = r"\s*(?:===|!==|==|!=)\s*"
ENV_LEFT = re.compile(r"(?P<id>" + IDENT + r")" + CMP + LITERAL)
ENV_RIGHT = re.compile(LITERAL + CMP + r"(?P<id>" + IDENT + r")")
PLUGIN_SRC = re.compile(r"^plugins/[^/]+/src/.+\.(?:ts|tsx|mts|cts)$")
TEST_FILE = re.compile(r"(?:\.(?:test|spec)\.[cm]?tsx?$|(?:^|/)__(?:tests|fixtures|mocks)__/|(?:^|/)setupTests\.)")

BINARY_EXT = (".svg", ".excalidraw", ".png", ".jpg", ".jpeg", ".gif", ".ico", ".webp", ".pdf", ".woff", ".woff2",
              ".ttf", ".otf", ".zip", ".gz", ".tgz", ".jar")
LOCKFILES = {"yarn.lock", "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml"}
BUILD_DIRS = {"dist", "dist-types", "node_modules", "coverage", "__pycache__"}


def is_placeholder(value):
    v = value.strip("\"'`")
    return (not v or v[0] in "<{*-$" or "<" in v or "${" in v or v in SYNTHETIC or bool(ALL_CAPS.match(v)))


def reserved_host(host):
    if host == "localhost" or host.rsplit(".", 1)[-1] in RESERVED_TLD:
        return True
    if any(host == d or host.endswith("." + d) for d in RESERVED_SLD):
        return True
    try:
        ip = ipaddress.ip_address(host.strip("[]"))
    except ValueError:
        return False
    return ip.is_loopback or any(ip in n for n in DOC_NETS)


def url_spans(line):
    """(start, end, host) of each URL on the line; host is None for a placeholder host."""
    spans = []
    for m in URL.finditer(line):
        authority = re.split(r"[/?#]", m.group("rest"), maxsplit=1)[0]
        hostport = authority.rsplit("@", 1)[-1]
        if not hostport or any(c in hostport for c in "<>{}$*%\\"):
            host = None
        else:
            name = HOST.match(hostport)
            host = name.group(0).rstrip(".").lower() if name else None
        spans.append((m.start(), m.end(), host))
    return spans


def scan_line(path, line):
    """Yields (rule, text) for each finding on one line."""
    line = GH_EXPR.sub("<expr>", line)
    spans = url_spans(line)

    def in_foreign_url(pos):
        return any(s <= pos < e and not (h or "").endswith("googleapis.com") for s, e, h in spans)

    for _, _, host in spans:
        if host and not reserved_host(host):
            yield "url-host", host

    sa_spans = []
    for m in SA.finditer(line):
        sa_spans.append((m.start(), m.end()))
        local, domain = m.group("local"), m.group("domain")
        project_ok = SA_FIXED_DOMAIN.match(domain) or is_placeholder(domain.split(".")[0])
        if not (is_placeholder(local) and project_ok):
            yield "sa-email", m.group(0)
    for m in EMAIL.finditer(line):
        if any(s <= m.start() < e for s, e in sa_spans) or m.group("domain").endswith("gserviceaccount.com"):
            continue
        if any(s <= m.start() < e for s, e, _ in spans):
            continue  # URL userinfo: the url-host rule reports the host only, never the credentials
        if not reserved_host(m.group("domain").lower()):
            yield "email", m.group(0)

    for pattern in PROJECT_CONTEXTS:
        for m in pattern.finditer(line):
            v = m.group("v")
            if is_placeholder(v) or in_foreign_url(m.start()):
                continue
            if v.isdigit():
                yield "gcp-project-number", v
            elif PROJECT_ID.match(v):
                yield "gcp-project-id", v
    for pattern in ORG_CONTEXTS:
        for m in pattern.finditer(line):
            v = m.group("v")
            if not is_placeholder(v) and not in_foreign_url(m.start()):
                yield "org-name", v

    if PLUGIN_SRC.match(path) and not TEST_FILE.search(path):
        for pattern in (ENV_LEFT, ENV_RIGHT):
            for m in pattern.finditer(line):
                if env_comparison(line, m):
                    yield "env-literal", m.group("lit")


def env_comparison(line, m):
    if not m.group("lit") or "${" in m.group("lit"):
        return False
    ident = m.group("id")
    if ident.startswith("process.") or re.search(r"\btypeof\s*$", line[:m.start("id")]):
        return False
    segments = re.split(r"\??\.", ident)
    if segments[-1] in ("name", "id") and len(segments) > 1:
        segments = segments[:-1]
    return bool(ENV_SEGMENT.search(segments[-1]))


def list_files(root):
    if (root / ".git").exists():
        proc = subprocess.run(["git", "-C", str(root), "ls-files", "-z", "--cached", "--others",
                               "--exclude-standard"], capture_output=True, check=False)
        if proc.returncode == 0:
            names = sorted({n for n in proc.stdout.decode("utf-8", "surrogateescape").split("\0") if n})
            return [n for n in names if (root / n).is_file()]
    return sorted(p.relative_to(root).as_posix() for p in root.rglob("*")
                  if p.is_file() and ".git" not in p.relative_to(root).parts)


def harness_managed(root):
    lock = root / ".harness" / "lock"
    if not lock.is_file():
        return set()
    paths = set()
    for row in lock.read_text(encoding="utf-8").splitlines():
        cols = row.split("\t")
        if len(cols) == 3 and cols[0] == "file":
            paths.add(cols[2])
    return paths


def skip_reason(path, managed, allowlist_rel):
    parts = path.split("/")
    if path.startswith(".harness/"):
        return ".harness/ (vendored Belayline harness)"
    if path in managed:
        return "files listed in .harness/lock (harness-managed copies)"
    if path == allowlist_rel:
        return "the allow-list itself"
    if path.lower().endswith(BINARY_EXT):
        return "drawings and binaries (*.svg, *.excalidraw, images, fonts, archives)"
    if parts[-1] in LOCKFILES:
        return "lockfiles (yarn.lock, package-lock.json, npm-shrinkwrap.json, pnpm-lock.yaml)"
    if any(p in BUILD_DIRS for p in parts[:-1]):
        return "build output, caches and dependencies (dist/, dist-types/, coverage/, __pycache__/, node_modules/)"
    return None


SKIP_ORDER = [
    ".harness/ (vendored Belayline harness)",
    "files listed in .harness/lock (harness-managed copies)",
    "drawings and binaries (*.svg, *.excalidraw, images, fonts, archives)",
    "lockfiles (yarn.lock, package-lock.json, npm-shrinkwrap.json, pnpm-lock.yaml)",
    "build output, caches and dependencies (dist/, dist-types/, coverage/, __pycache__/, node_modules/)",
    "the allow-list itself",
]

ENTRY = re.compile(r"^(?P<rule>\S+)\s+(?P<glob>\S+)\s+(?P<text>\S+)\s+#\s*(?P<reason>\S.*)$")


def read_allowlist(path):
    entries, errors = [], []
    if not path.is_file():
        return entries, errors
    for no, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        m = ENTRY.match(line)
        if not m:
            what = "missing reason (`# <why>`)" if len(line.split()) == 3 and "#" not in line else \
                "malformed (expected `rule-id  path-glob  exact-text  # reason`)"
            errors.append(f"{path.name}:{no}: {what}: {line}")
            continue
        if m.group("rule") not in RULES:
            errors.append(f"{path.name}:{no}: unknown rule {m.group('rule')} (rules: {', '.join(RULES)})")
            continue
        entries.append({"no": no, "rule": m.group("rule"), "glob": m.group("glob"), "text": m.group("text"),
                        "used": 0})
    return entries, errors


def allowed(entries, rule, path, text):
    hit = False
    for e in entries:
        if e["rule"] == rule and e["text"] == text and fnmatch.fnmatchcase(path, e["glob"]):
            e["used"] += 1
            hit = True
    return hit


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--root", default=None, help="repository to scan (default: git top level, else .)")
    parser.add_argument("--allowlist", default=None, help="default: <root>/scripts/genericity-allowlist.txt")
    args = parser.parse_args(argv)
    if args.root:
        root = pathlib.Path(args.root).resolve()
    else:
        top = subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True, check=False)
        root = pathlib.Path(top.stdout.strip() if top.returncode == 0 else ".").resolve()
    allow_path = pathlib.Path(args.allowlist).resolve() if args.allowlist else \
        root / "scripts" / "genericity-allowlist.txt"
    try:
        allowlist_rel = allow_path.relative_to(root).as_posix()
    except ValueError:
        allowlist_rel = None

    entries, errors = read_allowlist(allow_path)
    managed = harness_managed(root)
    skipped = {label: 0 for label in SKIP_ORDER}
    findings, unreadable, scanned = [], [], 0
    for path in list_files(root):
        reason = skip_reason(path, managed, allowlist_rel)
        if reason:
            skipped[reason] += 1
            continue
        try:
            text = (root / path).read_bytes().decode("utf-8")
        except (OSError, UnicodeDecodeError) as exc:
            unreadable.append(f"{path}: {exc.__class__.__name__}")
            continue
        scanned += 1
        for no, line in enumerate(text.splitlines(), 1):
            for rule, found in scan_line(path, line):
                if not allowed(entries, rule, path, found):
                    findings.append(f"{path}:{no}: [{rule}] {found} -> {HINTS[rule]}")

    if not unreadable:
        errors += [f"{allow_path.name}:{e['no']}: stale entry (matches nothing): {e['rule']}  {e['glob']}  {e['text']}"
                   for e in entries if not e["used"]]

    for f in findings:
        print(f)
    for e in errors:
        print(e)
    for u in unreadable:
        print(f"cannot read or decode: {u}")
    print(f"\n== genericity-check summary ==\n  scanned: {scanned} files; allow-list: {len(entries)} entries")
    print("  not scanned:")
    for label in SKIP_ORDER:
        print(f"    {skipped[label]:4d}  {label}")
    if findings or errors:
        print(f"Result: FAILED ({len(findings)} findings, {len(errors)} allow-list errors)")
        return 1
    if unreadable:
        print(f"Result: INCOMPLETE ({len(unreadable)} files could not be read; not reported as clean)")
        return 2
    print("Result: OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
