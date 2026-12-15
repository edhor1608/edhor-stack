### Worktree cleanup

Limit the inventory to the repository the user named. List linked checkouts with
`git worktree list --porcelain`. Keep the main checkout, locked worktrees and
anything with an unknown owner. Check T3 for active or unsettled sessions.

For each remaining checkout inspect uncommitted changes, untracked and ignored
files, and commits absent from remotes. A clean branch may still contain a
local database. Report the full path, owner and any evidence of use.

Ask for approval per path. Recheck ownership and local state immediately before
running `git worktree remove <path>`. Skip any path whose state changed or is
uncertain. Never force removal, delete branches or clean other resources.
Confirm the result with a fresh worktree listing.
