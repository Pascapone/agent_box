# Specs Index

| id | title | status | scope | parents | children | depends_on |
|---|---|---|---|---|---|---|
| core-product-spec | Agent in a Box Core Product Specification | active | core | - | tray-first, window-layout-management, github-cli-repo-access | - |
| github-cli-repo-access | GitHub CLI Repo Access (Install-First, Fine-Grained, Overlord Collaboration) | draft | feature | core-product-spec | - | core-product-spec |
| tray-first | Tray-First Window and Workspace Quick Actions | active | feature | core-product-spec | - | core-product-spec |
| window-layout-management | Window Layout Manager (Preset-based, Multi-Layout) | draft | feature | core-product-spec | - | core-product-spec |

## Hierarchie

```
core-product-spec (Core Product Specification)
|- github-cli-repo-access (GitHub CLI Repo Access (Install-First, Fine-Grained, Overlord Collaboration))
|- tray-first (Tray-First Window and Workspace Quick Actions)
`- window-layout-management (Window Layout Manager (Preset-based, Multi-Layout))
```

## Dependencies

**core-product-spec** (Agent in a Box Core Product Specification)
- depends on: -
- used by: tray-first, window-layout-management, github-cli-repo-access

**github-cli-repo-access** (GitHub CLI Repo Access (Install-First, Fine-Grained, Overlord Collaboration))
- depends on: core-product-spec
- used by: -

**tray-first** (Tray-First Window and Workspace Quick Actions)
- depends on: core-product-spec
- used by: -

**window-layout-management** (Window Layout Manager (Preset-based, Multi-Layout))
- depends on: core-product-spec
- used by: -

