"""Fetch an Azure DevOps PR's changed files (base + head versions) via `az devops invoke`.
Usage: python3 -I ado_fetch.py <org> <project> <repo> <pr> <outdir>
Writes <outdir>/base/<path>, <outdir>/head/<path>, <outdir>/pr.diff, <outdir>/meta.json
"""
import json, os, subprocess, sys, difflib, re

org, project, repo, pr, out = sys.argv[1:6]
ORG = f"https://dev.azure.com/{org}"
ENV = dict(os.environ, PATH="/opt/homebrew/bin:" + os.environ.get("PATH", ""))


def invoke(resource, route, query=None, raw=False):
    cmd = ["az", "devops", "invoke", "--org", ORG, "--area", "git", "--resource", resource,
           "--route-parameters", f"project={project}", f"repositoryId={repo}", *route, "-o", "json"]
    if query:
        cmd += ["--query-parameters", *query]
    r = subprocess.run(cmd, capture_output=True, text=True, env=ENV)
    if r.returncode != 0:
        raise SystemExit(f"az failed for {resource}: {r.stderr.strip()[:300]}")
    txt = r.stdout.lstrip("﻿")
    start = txt.find("{")
    return json.loads(txt[start:])


its = invoke("pullRequestIterations", [f"pullRequestId={pr}"])["value"]
last = its[-1]
head, base = last["sourceRefCommit"]["commitId"], last["commonRefCommit"]["commitId"]
changes = invoke("pullRequestIterationChanges", [f"pullRequestId={pr}", f"iterationId={last['id']}"],
                 ["$compareTo=0"])["changeEntries"]


def content(path, commit):
    try:
        d = invoke("items", [], [f"path={path}", f"versionDescriptor.version={commit}",
                                 "versionDescriptor.versionType=commit", "includeContent=true"])
        return d.get("content") or ""
    except SystemExit:
        return ""


diff_parts, files = [], []
for c in changes:
    item = c.get("item", {})
    path = item.get("path")
    if not path or item.get("isFolder") or item.get("gitObjectType") == "tree":
        continue
    ct = c.get("changeType", "")
    old = "" if "add" in ct else content(c.get("originalPath") or path, base)
    new = "" if "delete" in ct else content(path, head)
    for side, txt in (("base", old), ("head", new)):
        p = os.path.join(out, side, path.lstrip("/"))
        os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, "w").write(txt)
    files.append({"path": path, "changeType": ct})
    diff_parts.append("".join(difflib.unified_diff(old.splitlines(True), new.splitlines(True),
                                                   f"a{path}", f"b{path}", n=3)))

os.makedirs(out, exist_ok=True)
open(os.path.join(out, "pr.diff"), "w").write("\n".join(diff_parts))
json.dump({"head": head, "base": base, "iteration": last["id"], "files": files},
          open(os.path.join(out, "meta.json"), "w"), indent=2)
print(json.dumps({"head": head, "base": base, "files": files}, indent=2))
