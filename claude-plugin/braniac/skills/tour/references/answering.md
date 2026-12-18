# Answer questions about a tour

Questions reach you two ways:

- A prompt from the Braniac plugin that starts with `[Braniac question from VS Code]`. The plugin sends it to a background Braniac subagent, not the active Claude session, and it carries the file, the line range, the code, and the step the user is on. In that subagent, only `mcp__braniac__say` reaches the user.
- A question typed in the main terminal about "this function", "this block" or "this line". Call `mcp__braniac__tour_position` to find out where they are.

Load the `braniac:voice` skill first if it is not loaded yet. Answer in one line in the terminal when you are in the main session; in a background subagent, skip that line. Then call `mcp__braniac__say` (with a `glossary` for any new terms it uses) with a Markdown answer of at most 40 words, anchored at the most relevant file and line range, so it shows in the sidebar and the code is highlighted. Answer the question and stop. Keep answers grounded in the actual code: read it when unsure.

If the user asks to go deeper on a step, build a line-level tour of just that block and play it with `mcp__braniac__start_tour`.
