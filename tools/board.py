"""Scrum board helper: mirrors Plans.md into GitHub issues (Epic > Story > Task) and moves cards.

Why a script: the specialist agents move their own cards (Todo -> In Progress -> Done) and must do it the
same way every time; the issue/item ids live in tools/board-map.json so nobody has to look them up.

Usage:
  python tools/board.py create            # idempotent: creates whatever is missing
  python tools/board.py move 1.2 "In Progress"
  python tools/board.py move 1.2 Done      # also closes the issue; Story/Epic follow automatically
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLANS = ROOT / "Plans.md"
MAP = ROOT / "tools" / "board-map.json"
REPO = "carlosbandelli/technical-test-full-stack-developer-ai-first"
OWNER = "carlosbandelli"
PROJECT_NUMBER = 6
PROJECT_ID = "PVT_kwHOBMLW6c4BvYG8"
STATUS_FIELD = "PVTSSF_lAHOBMLW6c4BvYG8zhtYjVs"
STATUS = {"Todo": "f75ad846", "In Progress": "47fc9ee4", "Done": "98236657"}

EPICS = {
    "E1": ("Foundation", "Planning, monorepo, quality baseline and Firebase emulators."),
    "E2": ("Backend core", "Tenancy, identity, suggestion domain and the Gemini adapter."),
    "E3": ("Resilience & infrastructure", "cockatiel policies, Redis, history, Docker, Traefik, replicas, backend tests."),
    "E4": ("Frontend & feedback", "Next.js BFF and UI, E2E, accessibility, thumbs up/down feedback."),
    "E5": ("Delivery", "CI, final review, diagrams, README and PR."),
}


def sh(*args: str) -> str:
    return subprocess.run(args, check=True, capture_output=True, text=True, encoding="utf-8").stdout.strip()


def gql(query: str, **variables: str) -> dict:
    cmd = ["gh", "api", "graphql", "-f", f"query={query}"]
    for key, value in variables.items():
        cmd += ["-f", f"{key}={value}"]
    return json.loads(sh(*cmd))


def parse_plans() -> list[dict]:
    """Stories are '## S<n> — title (Epic E<k>) · owner' headings; tasks are table rows below them."""
    stories, current = [], None
    for line in PLANS.read_text(encoding="utf-8").splitlines():
        head = re.match(r"^## (S\d+) — (.+?) \(Epic (E\d)[^)]*\) · (.+)$", line)
        if head:
            current = {"id": head[1], "title": head[2], "epic": head[3], "owner": head[4], "tasks": []}
            stories.append(current)
            continue
        if current and line.startswith("| ") and not line.startswith("| Task") and not line.startswith("|---"):
            # Split on unescaped pipes only: cells may contain "\|" (e.g. "llm \| cache").
            cells = [c.strip().replace("\\|", "|") for c in re.split(r"(?<!\\)\|", line.strip().strip("|"))]
            if len(cells) == 5 and re.match(r"^\d+\.\d+$", cells[0]):
                task_id, content, dod, depends, status = cells
                current["tasks"].append(
                    {"id": task_id, "content": content, "dod": dod, "depends": depends, "status": status}
                )
        if line.startswith("## ") and not head:
            current = None
    return stories


def load_map() -> dict:
    return json.loads(MAP.read_text(encoding="utf-8")) if MAP.exists() else {}


def save_map(data: dict) -> None:
    MAP.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def create_issue(title: str, body: str, label: str) -> dict:
    url = sh("gh", "issue", "create", "--repo", REPO, "--title", title, "--body", body, "--label", label)
    number = url.rsplit("/", 1)[1]
    node_id = sh("gh", "issue", "view", number, "--repo", REPO, "--json", "id", "-q", ".id")
    item_id = gql(
        "mutation($p:ID!,$c:ID!){addProjectV2ItemById(input:{projectId:$p,contentId:$c}){item{id}}}",
        p=PROJECT_ID, c=node_id,
    )["data"]["addProjectV2ItemById"]["item"]["id"]
    return {"number": int(number), "node": node_id, "item": item_id}


def link(parent: dict, child: dict) -> None:
    gql(
        "mutation($p:ID!,$c:ID!){addSubIssue(input:{issueId:$p,subIssueId:$c}){issue{id}}}",
        p=parent["node"], c=child["node"],
    )


def set_status(entry: dict, status: str) -> None:
    gql(
        "mutation($p:ID!,$i:ID!,$f:ID!,$o:String!){updateProjectV2ItemFieldValue(input:{projectId:$p,itemId:$i,"
        "fieldId:$f,value:{singleSelectOptionId:$o}}){projectV2Item{id}}}",
        p=PROJECT_ID, i=entry["item"], f=STATUS_FIELD, o=STATUS[status],
    )
    entry["status"] = status


def task_issue_text(story: dict, task: dict) -> tuple[str, str]:
    title = re.sub(r"\[[a-z0-9]+:[a-z0-9]+\]\s*", "", task["content"]).replace("`", "")
    title = title if len(title) <= 90 else title[:87] + "..."
    body = (
        f"Story: {story['id']} — {story['title']}\nOwner: {story['owner']}\n\n"
        f"**Content**\n{task['content']}\n\n**Definition of Done**\n{task['dod']}\n"
        f"+ the common DoD in `Plans.md` (TDD, gates, 3 reviewers, commit, push).\n\n"
        f"**Depends on**: {task['depends']}"
    )
    return f"[{task['id']}] {title}", body


def sync() -> None:
    """Plans.md changed after the issues were created: create what is missing, rewrite existing task issues."""
    create()
    data = load_map()
    for story in parse_plans():
        for task in story["tasks"]:
            title, body = task_issue_text(story, task)
            number = str(data["tasks"][task["id"]]["number"])
            sh("gh", "issue", "edit", number, "--repo", REPO, "--title", title, "--body", body)
        story_body = (
            f"Epic: {story['epic']}\nOwner: {story['owner']}\n\n"
            f"Tasks: " + ", ".join(t["id"] for t in story["tasks"]) + "\n\nSee `Plans.md`."
        )
        sh("gh", "issue", "edit", str(data["stories"][story["id"]]["number"]), "--repo", REPO, "--body", story_body)
    print("issues synced with Plans.md")


def create() -> None:
    data = load_map()
    data.setdefault("epics", {}), data.setdefault("stories", {}), data.setdefault("tasks", {})
    stories = parse_plans()
    for epic_id, (title, desc) in EPICS.items():
        if epic_id not in data["epics"]:
            body = f"{desc}\n\nStories: " + ", ".join(s["id"] for s in stories if s["epic"] == epic_id)
            data["epics"][epic_id] = create_issue(f"[{epic_id}] Epic: {title}", body, "epic")
            set_status(data["epics"][epic_id], "Todo")
            save_map(data)
    for story in stories:
        if story["id"] not in data["stories"]:
            body = (
                f"Epic: {story['epic']}\nOwner: {story['owner']}\n\n"
                f"Tasks: " + ", ".join(t["id"] for t in story["tasks"]) + "\n\nSee `Plans.md`."
            )
            entry = create_issue(f"[{story['id']}] {story['title']}", body, "story")
            entry["epic"] = story["epic"]
            link(data["epics"][story["epic"]], entry)
            set_status(entry, "Todo")
            data["stories"][story["id"]] = entry
            save_map(data)
        for task in story["tasks"]:
            if task["id"] in data["tasks"]:
                continue
            title, body = task_issue_text(story, task)
            entry = create_issue(title, body, "task")
            entry["story"] = story["id"]
            link(data["stories"][story["id"]], entry)
            set_status(entry, "Todo")
            data["tasks"][task["id"]] = entry
            save_map(data)
            target = {"cc:WIP": "In Progress", "cc:done": "Done"}.get(task["status"])
            if target:
                move(task["id"], target, data)
    save_map(data)


def follow_parents(data: dict, story_id: str) -> None:
    """Story/Epic go In Progress with their first task and Done with their last one."""
    story = data["stories"][story_id]
    tasks = [t for t in data["tasks"].values() if t.get("story") == story_id]
    statuses = {t.get("status", "Todo") for t in tasks}
    target = "Done" if statuses == {"Done"} else ("Todo" if statuses == {"Todo"} else "In Progress")
    if story.get("status") != target:
        set_status(story, target)
        if target == "Done":
            close_issue(story["number"])
    epic_id = story["epic"]
    epic = data["epics"][epic_id]
    s_status = {s.get("status", "Todo") for s in data["stories"].values() if s["epic"] == epic_id}
    e_target = "Done" if s_status == {"Done"} else ("Todo" if s_status == {"Todo"} else "In Progress")
    if epic.get("status") != e_target:
        set_status(epic, e_target)
        if e_target == "Done":
            close_issue(epic["number"])


def close_issue(number: int) -> None:
    # The Project's own workflow may already have closed the issue when its status became Done;
    # closing twice is not an error worth aborting the board update for.
    state = sh("gh", "issue", "view", str(number), "--repo", REPO, "--json", "state", "--jq", ".state")
    if state != "CLOSED":
        sh("gh", "issue", "close", str(number), "--repo", REPO)


def move(task_id: str, status: str, data: dict | None = None) -> None:
    own = data is None
    data = data or load_map()
    if status not in STATUS:
        sys.exit(f"status must be one of {list(STATUS)}")
    entry = data["tasks"][task_id]
    set_status(entry, status)
    if status == "Done":
        close_issue(entry["number"])
    follow_parents(data, entry["story"])
    if own:
        save_map(data)
    print(f"{task_id} (#{entry['number']}) -> {status}")


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "create":
        create()
    elif len(sys.argv) >= 2 and sys.argv[1] == "sync":
        sync()
    elif len(sys.argv) == 4 and sys.argv[1] == "move":
        move(sys.argv[2], sys.argv[3])
    else:
        sys.exit(__doc__)
