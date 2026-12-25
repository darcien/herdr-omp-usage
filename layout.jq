def usage: {id: "usage", type: "block", size: {px: 0}, content: {mod: "usage"}};

.cloned_from = {name: "main", version: $version}
| if $theme then .theme = $theme end
| (.. | objects | select(.id == "sidebar") | .children) |= map(
    if .id == "sidebar-footer" then usage, . end
  )
| if any(.. | objects; .id == "usage") then . else error("main has no sidebar-footer to sit above") end
