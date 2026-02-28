#!/usr/bin/env python3
"""
Spec Consistency Validator

Validates symmetrical relationships in SDD specs:
- children <-> parents
- depends_on <-> used_by

Usage:
    python validate_specs.py [--path SPECS_PATH]
"""

import argparse
import os
import re
import sys
from pathlib import Path
from typing import Any


def parse_yaml_frontmatter(content: str) -> dict[str, Any] | None:
    """Parse YAML frontmatter from markdown content."""
    match = re.match(r"^---\s*\n(.*?)\n---\s*\n", content, re.DOTALL)
    if not match:
        return None
    
    yaml_content = match.group(1)
    result: dict[str, Any] = {}
    current_key = ""
    current_list: list[str] | None = None
    
    for line in yaml_content.split("\n"):
        if not line.strip() or line.strip().startswith("#"):
            continue
        
        # Check for key: value pattern
        if ":" in line and not line.startswith(" ") and not line.startswith("\t"):
            key, _, value = line.partition(":")
            key = key.strip()
            value = value.strip()
            
            if value:
                # Simple key: value
                if value.startswith("[") and value.endswith("]"):
                    # Inline list
                    items = value[1:-1].split(",")
                    result[key] = [i.strip().strip("\"'") for i in items if i.strip()]
                else:
                    result[key] = value.strip("\"'")
                current_key = None
                current_list = None
            else:
                # Key starts a block
                current_key = key
                current_list = []
                result[current_key] = current_list
                indent_level = 0
        elif line.startswith("  ") or line.startswith("\t"):
            # List item
            stripped = line.lstrip()
            if stripped.startswith("- "):
                item = stripped[2:].strip().strip("\"'")
                if current_list is not None:
                    current_list.append(item)
    
    return result


def find_spec_files(base_path: Path) -> list[Path]:
    """Find all spec.md files recursively."""
    spec_files = []
    for root, _, files in os.walk(base_path):
        for file in files:
            if file == "spec.md" or file.endswith(".spec.md"):
                spec_files.append(Path(root) / file)
    return spec_files


def load_specs(base_path: Path) -> dict[str, dict[str, Any]]:
    """Load all specs and return dict mapping id -> spec data."""
    specs: dict[str, dict[str, Any]] = {}
    spec_files = find_spec_files(base_path)
    
    for spec_path in spec_files:
        try:
            content = spec_path.read_text(encoding="utf-8")
            frontmatter = parse_yaml_frontmatter(content)
            
            if frontmatter and "id" in frontmatter:
                spec_id = frontmatter["id"]
                specs[spec_id] = {
                    "path": str(spec_path),
                    "id": spec_id,
                    "title": frontmatter.get("title", spec_id),
                    "parents": frontmatter.get("parents", []) or [],
                    "children": frontmatter.get("children", []) or [],
                    "depends_on": frontmatter.get("depends_on", []) or [],
                    "used_by": frontmatter.get("used_by", []) or [],
                }
        except Exception as e:
            print(f"ERROR reading {spec_path}: {e}")
    
    return specs


def validate_consistency(specs: dict[str, dict[str, Any]]) -> list[str]:
    """Validate symmetrical relationships. Returns list of errors."""
    errors = []
    
    for spec_id, spec in specs.items():
        # Check children <-> parents
        for child_id in spec["children"]:
            if child_id not in specs:
                errors.append(
                    f"  {spec['path']}\n"
                    f"    children references '{child_id}' which does not exist"
                )
            elif spec_id not in specs[child_id]["parents"]:
                errors.append(
                    f"  {spec['path']}\n"
                    f"    children: [{child_id}] but {child_id} missing parents: [{spec_id}]"
                )
        
        # Check parents <-> children
        for parent_id in spec["parents"]:
            if parent_id not in specs:
                errors.append(
                    f"  {spec['path']}\n"
                    f"    parents references '{parent_id}' which does not exist"
                )
            elif spec_id not in specs[parent_id]["children"]:
                errors.append(
                    f"  {spec['path']}\n"
                    f"    parents: [{parent_id}] but {parent_id} missing children: [{spec_id}]"
                )
        
        # Check depends_on <-> used_by
        for dep_id in spec["depends_on"]:
            if dep_id not in specs:
                errors.append(
                    f"  {spec['path']}\n"
                    f"    depends_on references '{dep_id}' which does not exist"
                )
            elif spec_id not in specs[dep_id]["used_by"]:
                errors.append(
                    f"  {spec['path']}\n"
                    f"    depends_on: [{dep_id}] but {dep_id} missing used_by: [{spec_id}]"
                )
        
        # Check used_by <-> depends_on
        for user_id in spec["used_by"]:
            if user_id not in specs:
                errors.append(
                    f"  {spec['path']}\n"
                    f"    used_by references '{user_id}' which does not exist"
                )
            elif spec_id not in specs[user_id]["depends_on"]:
                errors.append(
                    f"  {spec['path']}\n"
                    f"    used_by: [{user_id}] but {user_id} missing depends_on: [{spec_id}]"
                )
    
    return errors


def main():
    parser = argparse.ArgumentParser(description="Validate SDD spec consistency")
    parser.add_argument(
        "--path",
        type=Path,
        default=Path("specs"),
        help="Path to specs directory (default: specs/)"
    )
    args = parser.parse_args()
    
    base_path = args.path
    
    if not base_path.exists():
        print(f"ERROR: Specs directory not found: {base_path}")
        sys.exit(1)
    
    print(f"Scanning {base_path} for specs...")
    specs = load_specs(base_path)
    
    if not specs:
        print("No specs found.")
        sys.exit(0)
    
    print(f"Found {len(specs)} spec(s):")
    for spec_id, spec in specs.items():
        print(f"  - {spec_id} ({spec['title']})")
    print()
    
    print("Validating consistency...")
    errors = validate_consistency(specs)
    
    if errors:
        print(f"\n{len(errors)} consistency error(s) found:\n")
        for error in errors:
            print(error)
            print()
        sys.exit(1)
    else:
        print("All relationships are consistent.")
        sys.exit(0)


if __name__ == "__main__":
    main()
