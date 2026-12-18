# Let the user choose the files

Skip this step when the arguments already named files, or only one file changed.

Otherwise ask which files to tour before reading them in depth:

- **Up to 4 files**: use AskUserQuestion with `multiSelect: true`, one option per file. The label is the path relative to the repository root; the description is the change size (`+42 −3`). The user can pick several, or type paths under Other.
- **More than 4 files**: list them in a numbered table (path, `+added −removed`), grouped by directory, and ask the user to reply with numbers, paths, a directory, or "all". Wait for the answer.

Tour only the files they chose. The tour is grouped by what the code does (section 4), not by the order the files were picked.
