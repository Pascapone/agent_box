#!/usr/bin/env python3
import argparse
import base64
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from textual import on
from textual.app import App, ComposeResult
from textual.containers import Horizontal, Vertical
from textual.screen import Screen
from textual.widgets import Button, DataTable, Footer, Header, Static


CONFIG_PATH = Path.home() / ".aib-github" / "config.json"
BINDINGS_PATH = Path.home() / ".aib-github" / "bindings.json"

GITHUB_API_BASE = "https://api.github.com"
GITHUB_OAUTH_BASE = "https://github.com"


@dataclass
class RepoEntry:
    installation_id: int
    owner: str
    repo: str
    selected: bool = False
    mode: str = "read"

    @property
    def full_name(self) -> str:
        return f"{self.owner}/{self.repo}"


class RepoSelectScreen(Screen):
    BINDINGS = [
        ("space", "toggle_selected", "Select"),
        ("m", "toggle_mode", "Toggle Mode"),
        ("s", "save", "Save"),
        ("q", "quit", "Quit"),
    ]

    def __init__(self, repos: List[RepoEntry], output_path: Path):
        super().__init__()
        self.repos = repos
        self.output_path = output_path
        self.table = DataTable(cursor_type="row")

    def compose(self) -> ComposeResult:
        yield Header(show_clock=False)
        with Vertical():
            yield Static("Repo Selection (SPACE=select, M=mode read/write, S=save)")
            yield self.table
            with Horizontal():
                yield Button("Save", id="save")
                yield Button("Quit", id="quit")
        yield Footer()

    def on_mount(self) -> None:
        self.table.add_columns("Selected", "Repository", "Installation", "Mode")
        for repo in self.repos:
            self.table.add_row(
                "[x]" if repo.selected else "[ ]",
                repo.full_name,
                str(repo.installation_id),
                repo.mode,
            )
        if self.repos:
            self.table.move_cursor(row=0)

    def _row_index(self) -> int:
        if self.table.cursor_row is None:
            return 0
        return int(self.table.cursor_row)

    def _refresh_row(self, idx: int) -> None:
        repo = self.repos[idx]
        self.table.update_cell_at((idx, 0), "[x]" if repo.selected else "[ ]")
        self.table.update_cell_at((idx, 3), repo.mode)

    def action_toggle_selected(self) -> None:
        idx = self._row_index()
        if idx < 0 or idx >= len(self.repos):
            return
        self.repos[idx].selected = not self.repos[idx].selected
        self._refresh_row(idx)

    def action_toggle_mode(self) -> None:
        idx = self._row_index()
        if idx < 0 or idx >= len(self.repos):
            return
        current = self.repos[idx].mode
        self.repos[idx].mode = "write" if current == "read" else "read"
        self._refresh_row(idx)

    def action_save(self) -> None:
        selected = [
            {
                "installationId": repo.installation_id,
                "owner": repo.owner,
                "repo": repo.repo,
                "accessMode": repo.mode,
            }
            for repo in self.repos
            if repo.selected
        ]
        self.output_path.parent.mkdir(parents=True, exist_ok=True)
        self.output_path.write_text(json.dumps(selected, indent=2), encoding="utf-8")
        self.app.exit(message=f"saved:{self.output_path}")

    @on(Button.Pressed, "#save")
    def on_save_pressed(self) -> None:
        self.action_save()

    @on(Button.Pressed, "#quit")
    def on_quit_pressed(self) -> None:
        self.app.exit(message="quit")


class RepoSelectorApp(App[str]):
    CSS = "DataTable { height: 1fr; }"

    def __init__(self, repos: List[RepoEntry], output_path: Path):
        super().__init__()
        self.repos = repos
        self.output_path = output_path

    def on_mount(self) -> None:
        self.push_screen(RepoSelectScreen(self.repos, self.output_path))


def load_json(path: Path, default: object) -> object:
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def save_json(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")


def load_config() -> Dict[str, object]:
    raw = load_json(CONFIG_PATH, {})
    if not isinstance(raw, dict):
        return {}
    return raw


def save_config(config: Dict[str, object]) -> None:
    save_json(CONFIG_PATH, config)


def load_bindings() -> List[Dict[str, object]]:
    raw = load_json(BINDINGS_PATH, [])
    if not isinstance(raw, list):
        return []
    out: List[Dict[str, object]] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        installation_id_raw = item.get("installationId")
        installation_id = None
        if isinstance(installation_id_raw, int):
            installation_id = installation_id_raw
        owner = str(item.get("owner", "")).strip()
        repo = str(item.get("repo", "")).strip()
        mode = str(item.get("accessMode", "read")).strip()
        if not owner or not repo:
            continue
        if mode not in ("read", "write"):
            mode = "read"
        out.append(
            {
                "installationId": installation_id,
                "owner": owner,
                "repo": repo,
                "accessMode": mode,
            }
        )
    return out


def tokenized_env(token: str) -> Dict[str, str]:
    env = os.environ.copy()
    env["GIT_TERMINAL_PROMPT"] = "0"
    env["GIT_HTTP_USER_AGENT"] = "aib-github-cli"
    env["GIT_ASKPASS"] = "/bin/echo"
    env["AIB_GITHUB_TOKEN"] = token
    env["GIT_CONFIG_COUNT"] = "2"
    env["GIT_CONFIG_KEY_0"] = "http.https://github.com/.extraheader"
    basic = base64.b64encode(f"x-access-token:{token}".encode("utf-8")).decode("ascii")
    env["GIT_CONFIG_VALUE_0"] = f"Authorization: Basic {basic}"
    env["GIT_CONFIG_KEY_1"] = "credential.helper"
    env["GIT_CONFIG_VALUE_1"] = ""
    return env


def base64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def create_app_jwt() -> str:
    app_id = os.getenv("AIB_GITHUB_APP_ID", "").strip()
    private_key = os.getenv("AIB_GITHUB_APP_PRIVATE_KEY_PEM", "").strip()
    if not app_id or not private_key:
        raise RuntimeError("Missing GitHub App credentials for installation token issuance.")

    now = int(time.time())
    header = {"alg": "RS256", "typ": "JWT"}
    payload = {"iat": now - 60, "exp": now + 540, "iss": app_id}
    signing_input = f"{base64url(json.dumps(header, separators=(',', ':')).encode('utf-8'))}.{base64url(json.dumps(payload, separators=(',', ':')).encode('utf-8'))}"

    pem = private_key.replace("\\n", "\n")
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", delete=False) as key_file:
        key_file.write(pem)
        key_path = key_file.name
    try:
        proc = subprocess.run(
            ["openssl", "dgst", "-sha256", "-sign", key_path, "-binary"],
            input=signing_input.encode("utf-8"),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=False,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"OpenSSL signing failed: {proc.stderr.decode('utf-8')[:200]}")
        signature = base64url(proc.stdout)
        return f"{signing_input}.{signature}"
    finally:
        try:
            os.remove(key_path)
        except OSError:
            pass


def issue_installation_token(binding: Dict[str, object]) -> str:
    installation_id = binding.get("installationId")
    if not isinstance(installation_id, int) or installation_id <= 0:
        return require_access_token()

    app_id = os.getenv("AIB_GITHUB_APP_ID", "").strip()
    private_key = os.getenv("AIB_GITHUB_APP_PRIVATE_KEY_PEM", "").strip()
    if not app_id or not private_key:
        return require_access_token()

    owner = str(binding["owner"])
    repo = str(binding["repo"])
    access_mode = str(binding.get("accessMode", "read"))
    app_jwt = create_app_jwt()
    response, _ = github_request(
        "POST",
        f"/app/installations/{installation_id}/access_tokens",
        app_jwt,
        {
            "repositories": [repo],
            "permissions": {
                "contents": "write" if access_mode == "write" else "read",
            },
        },
    )
    token = str(response.get("token", "")).strip()
    if not token:
        raise RuntimeError(
            f"Installation token could not be created for {owner}/{repo} (installation {installation_id})."
        )
    return token


def oauth_post(path: str, payload: Dict[str, str]) -> Dict[str, object]:
    url = f"{GITHUB_OAUTH_BASE}{path}"
    body = urllib.parse.urlencode(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Accept": "application/json",
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "aib-github-cli",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = resp.read().decode("utf-8")
            parsed = json.loads(data) if data else {}
            return parsed if isinstance(parsed, dict) else {}
    except urllib.error.HTTPError as err:
        detail = err.read().decode("utf-8")
        raise RuntimeError(f"GitHub OAuth {err.code} at {path}: {detail[:400]}")


def github_request(
    method: str,
    path: str,
    token: str,
    payload: Optional[Dict[str, object]] = None,
) -> Tuple[Dict[str, object], Dict[str, str]]:
    url = f"{GITHUB_API_BASE.rstrip('/')}{path}"
    body: Optional[bytes] = None
    headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "User-Agent": "aib-github-cli",
    }
    if payload is not None:
        headers["Content-Type"] = "application/json"
        body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = resp.read().decode("utf-8")
            parsed = json.loads(data) if data else {}
            if isinstance(parsed, dict):
                result = parsed
            else:
                result = {"items": parsed}
            return result, dict(resp.headers.items())
    except urllib.error.HTTPError as err:
        detail = err.read().decode("utf-8")
        raise RuntimeError(f"GitHub API {err.code} at {path}: {detail[:400]}")


def require_oauth_client_id(args: argparse.Namespace) -> str:
    value = (args.client_id or os.getenv("AIB_GITHUB_OAUTH_CLIENT_ID", "")).strip()
    if not value:
        raise RuntimeError(
            "Missing OAuth client id. Set --client-id or AIB_GITHUB_OAUTH_CLIENT_ID."
        )
    return value


def require_access_token() -> str:
    config = load_config()
    token = str(config.get("accessToken", "")).strip()
    if not token:
        raise RuntimeError("Not connected. Run `aib-github login` first.")
    return token


def list_repos_with_token(token: str) -> List[Dict[str, object]]:
    repos: List[Dict[str, object]] = []
    page = 1
    while True:
        data, response_headers = github_request(
            "GET",
            f"/user/repos?affiliation=owner,collaborator,organization_member&per_page=100&page={page}",
            token,
        )
        items = data.get("items", data)
        if isinstance(items, list):
            repos.extend([repo for repo in items if isinstance(repo, dict)])
        link = response_headers.get("Link", "")
        if 'rel="next"' not in link:
            break
        page += 1
    return repos


def list_installation_repos_with_token(token: str) -> List[Dict[str, object]]:
    repos: List[Dict[str, object]] = []
    installations_data, _ = github_request("GET", "/user/installations", token)
    installations = installations_data.get("installations", [])
    if not isinstance(installations, list):
        return repos

    for installation in installations:
        if not isinstance(installation, dict):
            continue
        installation_id = installation.get("id")
        if not isinstance(installation_id, int):
            continue

        page = 1
        while True:
            data, response_headers = github_request(
                "GET",
                f"/user/installations/{installation_id}/repositories?per_page=100&page={page}",
                token,
            )
            items = data.get("repositories", [])
            if isinstance(items, list):
                for repo in items:
                    if isinstance(repo, dict):
                        enriched = dict(repo)
                        enriched["installationId"] = installation_id
                        repos.append(enriched)

            link = response_headers.get("Link", "")
            if 'rel="next"' not in link:
                break
            page += 1

    return repos


def cmd_login(args: argparse.Namespace) -> int:
    client_id = require_oauth_client_id(args)
    scope = (args.scope or os.getenv("AIB_GITHUB_OAUTH_SCOPE", "repo read:user")).strip()
    start = oauth_post("/login/device/code", {"client_id": client_id, "scope": scope})
    device_code = str(start.get("device_code", "")).strip()
    user_code = str(start.get("user_code", "")).strip()
    verification_uri = str(start.get("verification_uri", "")).strip()
    expires_in = int(start.get("expires_in", 900))
    interval = int(start.get("interval", 5))
    if not device_code or not user_code or not verification_uri:
        raise RuntimeError("GitHub device flow did not return complete data.")

    print(f"Open: {verification_uri}")
    print(f"Code: {user_code}")
    print("Waiting for authorization...")

    started_at = time.time()
    current_interval = max(1, interval)
    while time.time() - started_at < expires_in:
        time.sleep(current_interval)
        payload: Dict[str, str] = {
            "client_id": client_id,
            "device_code": device_code,
            "grant_type": "urn:ietf:params:oauth:grant-type:device_code",
        }
        client_secret = os.getenv("AIB_GITHUB_OAUTH_CLIENT_SECRET", "").strip()
        if client_secret:
            payload["client_secret"] = client_secret

        poll = oauth_post("/login/oauth/access_token", payload)
        error = str(poll.get("error", "")).strip()
        if error == "authorization_pending":
            continue
        if error == "slow_down":
            current_interval += 5
            continue
        if error == "expired_token":
            print("Login expired. Please run `aib-github login` again.", file=sys.stderr)
            return 1
        if error == "access_denied":
            print("Login denied by user.", file=sys.stderr)
            return 1
        if error:
            description = str(poll.get("error_description", "")).strip()
            raise RuntimeError(description or error)

        access_token = str(poll.get("access_token", "")).strip()
        token_type = str(poll.get("token_type", "bearer")).strip()
        granted_scope = str(poll.get("scope", scope)).strip()
        if not access_token:
            raise RuntimeError("OAuth poll returned no access_token.")

        user, _ = github_request("GET", "/user", access_token)
        login = str(user.get("login", "")).strip()
        save_config(
            {
                "oauthClientId": client_id,
                "accessToken": access_token,
                "tokenType": token_type,
                "scope": granted_scope,
                "login": login,
                "apiBaseUrl": GITHUB_API_BASE,
                "connectedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            }
        )
        if login:
            print(f"Connected as {login}")
        else:
            print("Connected")
        return 0

    print("Login timed out. Please run `aib-github login` again.", file=sys.stderr)
    return 1


def parse_repo_items(raw: object, existing: List[Dict[str, object]]) -> List[RepoEntry]:
    if not isinstance(raw, list):
        raise ValueError("Repositories payload must be a JSON array.")
    existing_map = {
        f"{item.get('installationId')}/{item['owner']}/{item['repo']}": str(item["accessMode"])
        for item in existing
    }
    repos: List[RepoEntry] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        installation_id = item.get("installationId")
        if not isinstance(installation_id, int):
            continue
        owner = str(item.get("owner", "")).strip()
        repo = str(item.get("repo", item.get("name", ""))).strip()
        if not owner or not repo:
            full_name = str(item.get("fullName", "")).strip()
            if "/" in full_name:
                owner, repo = full_name.split("/", 1)
        if owner and repo:
            key = f"{installation_id}/{owner}/{repo}"
            selected = key in existing_map
            mode = existing_map.get(key, "read")
            repos.append(
                RepoEntry(
                    installation_id=installation_id,
                    owner=owner,
                    repo=repo,
                    selected=selected,
                    mode=mode,
                )
            )
    return repos


def cmd_select(_args: argparse.Namespace) -> int:
    try:
        token = require_access_token()
    except RuntimeError as exc:
        print(str(exc), file=sys.stderr)
        return 1

    try:
        raw = list_installation_repos_with_token(token)
    except RuntimeError:
        raw = list_repos_with_token(token)
    existing = load_bindings()
    repos = parse_repo_items(
        [
            {
                "installationId": repo.get("installationId", 0),
                "owner": ((repo.get("owner") or {}).get("login") if isinstance(repo.get("owner"), dict) else ""),
                "repo": str(repo.get("name", "")),
                "fullName": str(repo.get("full_name", "")),
            }
            for repo in raw
        ],
        existing,
    )
    if not repos:
        print("No repositories available for this account.", file=sys.stderr)
        return 1

    app = RepoSelectorApp(repos, BINDINGS_PATH)
    result = app.run()
    if result and result.startswith("saved:"):
        print(result)
        print("Bindings saved. Use `aib-github bindings` to inspect.")
        return 0
    return 1


def cmd_status(_args: argparse.Namespace) -> int:
    config = load_config()
    token = str(config.get("accessToken", "")).strip()
    if not token:
        print("disconnected")
        return 0
    print("connected")
    print(
        json.dumps(
            {
                "login": config.get("login"),
                "scope": config.get("scope"),
                "tokenType": config.get("tokenType"),
                "apiBaseUrl": config.get("apiBaseUrl", GITHUB_API_BASE),
            },
            indent=2,
        )
    )
    return 0


def cmd_repos(_args: argparse.Namespace) -> int:
    try:
        token = require_access_token()
    except RuntimeError as exc:
        print(str(exc), file=sys.stderr)
        return 1

    try:
        repos = list_installation_repos_with_token(token)
    except RuntimeError:
        repos = list_repos_with_token(token)
    minimal = []
    for repo in repos:
        owner = ((repo.get("owner") or {}).get("login") if isinstance(repo.get("owner"), dict) else "") or ""
        name = str(repo.get("name", ""))
        full_name = str(repo.get("full_name", f"{owner}/{name}"))
        minimal.append(
            {
                "installationId": repo.get("installationId", 0),
                "owner": owner,
                "repo": name,
                "fullName": full_name,
                "private": bool(repo.get("private", False)),
            }
        )
    print(json.dumps(minimal, indent=2))
    return 0


def cmd_bindings(_args: argparse.Namespace) -> int:
    bindings = load_bindings()
    print(json.dumps(bindings, indent=2))
    return 0


def find_binding(owner_repo: str) -> Dict[str, object]:
    if "/" not in owner_repo:
        raise RuntimeError("Repo must be in owner/repo form.")
    owner, repo = owner_repo.split("/", 1)
    for binding in load_bindings():
        if binding["owner"].lower() == owner.lower() and binding["repo"].lower() == repo.lower():
            return binding
    raise RuntimeError(f"Repo {owner_repo} not found in bindings. Run `aib-github select` first.")


def git_url(owner: str, repo: str) -> str:
    return f"https://github.com/{owner}/{repo}.git"


def run_git(args: List[str], env: Dict[str, str], cwd: Optional[str] = None) -> int:
    proc = subprocess.run(["git", *args], cwd=cwd, env=env, check=False)
    return int(proc.returncode)


def cmd_clone(args: argparse.Namespace) -> int:
    try:
        binding = find_binding(args.repo)
        token = issue_installation_token(binding)
    except RuntimeError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    env = tokenized_env(token)
    owner = binding["owner"]
    repo = binding["repo"]
    destination = args.dest or repo
    return run_git(["clone", git_url(owner, repo), destination], env)


def cmd_pull(args: argparse.Namespace) -> int:
    try:
        binding = find_binding(args.repo)
        token = issue_installation_token(binding)
    except RuntimeError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    env = tokenized_env(token)
    cwd = args.cwd or "."
    return run_git(["pull"], env, cwd=cwd)


def cmd_push(args: argparse.Namespace) -> int:
    try:
        binding = find_binding(args.repo)
        token = issue_installation_token(binding)
    except RuntimeError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    if binding["accessMode"] != "write":
        print(f"Push blocked: {args.repo} is bound as read.", file=sys.stderr)
        return 2
    env = tokenized_env(token)
    cwd = args.cwd or "."
    remote = args.remote or "origin"
    branch = args.branch or "HEAD"
    return run_git(["push", remote, branch], env, cwd=cwd)


def cmd_connect_legacy(_args: argparse.Namespace) -> int:
    print("Legacy command removed. Use `aib-github login`.", file=sys.stderr)
    return 1


def cmd_installations_legacy(_args: argparse.Namespace) -> int:
    print("Legacy command removed. Use `aib-github repos`.", file=sys.stderr)
    return 1


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="aib-github")
    sub = parser.add_subparsers(dest="command", required=True)

    login = sub.add_parser("login", help="Connect via GitHub OAuth device flow.")
    login.add_argument("--client-id")
    login.add_argument("--scope")
    login.set_defaults(func=cmd_login)

    status = sub.add_parser("status", help="Show login status.")
    status.set_defaults(func=cmd_status)

    repos = sub.add_parser("repos", help="List accessible repositories.")
    repos.set_defaults(func=cmd_repos)

    select = sub.add_parser("select", help="Interactive multi-select + read/write mode per repo.")
    select.set_defaults(func=cmd_select)

    bindings = sub.add_parser("bindings", help="Show selected repo bindings.")
    bindings.set_defaults(func=cmd_bindings)

    clone = sub.add_parser("clone", help="Clone a selected repo.")
    clone.add_argument("--repo", required=True, help="owner/repo")
    clone.add_argument("--dest")
    clone.set_defaults(func=cmd_clone)

    pull = sub.add_parser("pull", help="Pull in an existing repo directory.")
    pull.add_argument("--repo", required=True, help="owner/repo")
    pull.add_argument("--cwd")
    pull.set_defaults(func=cmd_pull)

    push = sub.add_parser("push", help="Push in an existing repo directory (requires write binding).")
    push.add_argument("--repo", required=True, help="owner/repo")
    push.add_argument("--cwd")
    push.add_argument("--remote")
    push.add_argument("--branch")
    push.set_defaults(func=cmd_push)

    connect = sub.add_parser("connect", help="Legacy alias (removed).")
    connect.set_defaults(func=cmd_connect_legacy)

    installations = sub.add_parser("installations", help="Legacy alias (removed).")
    installations.set_defaults(func=cmd_installations_legacy)

    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    try:
        return int(args.func(args))
    except RuntimeError as exc:
        print(str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
